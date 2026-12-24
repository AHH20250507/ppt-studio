// Keep the first song on the original track so older single-song projects
// and music actions (which target the page) need no migration.
function songsOf(t) {
  return [t, ...(t.more || [])];
}
function trackLabel(t) {
  return (
    (t.more?.length ? `${t.more.length + 1} 首 · ` : "") +
    (t.label || "本页音乐")
  );
}
function setAudio(asset, label) {
  stopMedia();
  const old = mainTrack();
  if (old) {
    (old.more ??= []).push({ asset, label, offset: 0 });
  } else
    D.tracks.push({
      asset,
      label,
      page: pg().id,
      scope: "page",
      volume: 85,
      loop: true,
      duck: true,
      fade: 0,
      offset: 0,
    });
}
// Scope, trigger and end behavior are independent. Read old projects without
// changing their saved settings; a missing sync flag used to follow a timer.
const musicModes = {
  auto: "进入页面自动播放",
  steps: "点击播放 → 停止 → 翻页",
  click: "点击播放 → 继续演示",
  timer: "跟随本页计时器",
  manual: "仅手动播放",
};
const hasTimer = (p) => p.items.some((e) => e.type === "timer" && !e.hidden);
function musicMode(t, p = pg()) {
  if (t.mode === "manual") return "manual";
  if (t.scope !== "page" || t.stopOnDown) return "auto";
  if (Object.hasOwn(musicModes, t.mode)) return t.mode;
  return (t.sync ?? hasTimer(p)) ? "timer" : "auto";
}

// A song's action follows it when reordered. Unset actions inherit the
// page's click-to-stop policy and the last song defaults to a safe stop.
function stopAfter(song, mode, last) {
  return song.stopAfter ?? (mode === "steps" || !!song.stopOnDown || last);
}
// Only the live show owns these objects. A stopped or completed track is not
// the same as one that is still waiting for its first click.
const sounds = new Map(),
  fading = new Set(),
  finishedMusic = new Set(),
  songPositions = new Map(),
  showVolumes = new Map();
const trackVolume = (t) =>
  clamp(showVolumes.get(t.page) ?? t.volume ?? 100, 0, 100);
function syncMusic(t) {
  const policy = groupPlayback(t);
  return policy
    ? policy !== "independent"
    : t && musicMode(t) === "timer" && hasTimer(pg());
}
const clickMusic = (t) => t && ["click", "steps"].includes(musicMode(t));
function musicHere() {
  return D.tracks.filter(
    (t) =>
      t.scope === "global" ||
      t.page === pg().id ||
      (t.scope === "range" &&
        idx >= indexOfPage(t.page) &&
        idx <= indexOfPage(t.to)),
  );
}
function volume(o) {
  const t = o.track;
  const video =
    t.duck && videoNodes().some((v) => !v.paused && !v.muted && v.volume > 0);
  const local = sounds.get(pg().id);
  const underSong =
    t.scope !== "page" &&
    t.duckMusic &&
    local?.track.scope === "page" &&
    trackVolume(local.track) > 0 &&
    !local.el.paused;
  return (trackVolume(t) / 100) * (video || underSong ? 0.2 : 1);
}
function duck() {
  for (const o of sounds.values()) if (!o.fader) o.el.volume = volume(o);
}
function fadeSound(o, out = false) {
  clearInterval(o.fader);
  o.fader = 0;
  const start = performance.now(),
    from = o.el.volume;
  const ms = (o.track.fade || 0) * 1000;
  function advance() {
    const t = ms ? Math.min(1, (performance.now() - start) / ms) : 1;
    o.el.volume = clamp(from + ((out ? 0 : volume(o)) - from) * t, 0, 1);
    if (t >= 1) {
      clearInterval(o.fader);
      o.fader = 0;
      if (out) {
        o.el.pause();
        fading.delete(o);
      }
    }
  }
  if (out) fading.add(o);
  if (ms) o.fader = setInterval(advance, 40);
  advance();
}
function silenceSound(o) {
  clearInterval(o.fader);
  o.el.pause();
  fading.delete(o);
}
function stopSound(key, gradual = false) {
  const o = sounds.get(key);
  if (!o) return;
  sounds.delete(key);
  if (gradual && !o.el.paused) fadeSound(o, true);
  else silenceSound(o);
  duck();
}
function stopMusic() {
  for (const o of [...sounds.values(), ...fading]) silenceSound(o);
  sounds.clear();
  finishedMusic.clear();
  songPositions.clear();
  showVolumes.clear();
}
function resetPlaylist(t, gradual = false) {
  stopSound(t.page, gradual);
  if (!gradual)
    for (const old of fading) if (old.track.page === t.page) silenceSound(old);
  songPositions.delete(t.page);
  finishedMusic.delete(t.page);
}
function songIndex(t) {
  return songPositions.get(t.page) ?? 0;
}
function switchSong(t, i) {
  if (i < 0 || i > (t.more?.length || 0)) return;
  // Switching is a hard cut even when slide transitions have a fade.
  stopSound(t.page);
  songPositions.set(t.page, i);
  playSound(t);
}
function finishMusic(t) {
  finishedMusic.add(t.page);
  stopSound(t.page);
  playbar();
}
function pagesOnEnd(t) {
  return (
    t?.scope === "page" &&
    !groupPlayback(t) &&
    t.nextOnEnd &&
    !t.loop &&
    ["auto", "click"].includes(musicMode(t))
  );
}
function waitingForSong() {
  return pagesOnEnd(mainTrack()) && sounds.has(pg().id);
}
function playSound(t) {
  const fail = () => {
    finishMusic(t);
    toast("音乐未能播放，请在右下角「···」中重试");
  };
  const i = songIndex(t),
    song = songsOf(t)[i];
  if (!media.has(song.asset)) return fail();
  finishedMusic.delete(t.page);
  let o = sounds.get(t.page);
  if (!o) {
    for (const old of fading) if (old.track.page === t.page) silenceSound(old);
    const el = new Audio(url(song.asset));
    o = { el, track: t };
    sounds.set(t.page, o);
    el.muted = silenced;
    el.volume = t.fade ? 0 : volume(o);
    const sequence =
      groupPlayback(t) !== "rotate" &&
      t.more?.length &&
      (t.sequence || t.nextOnEnd);
    el.loop = !!t.loop && !sequence && !song.offset;
    if (song.offset > 0) {
      el.currentTime = song.offset;
      // Replacing a song with a shorter file can invalidate the saved offset.
      el.onloadedmetadata = () => {
        if (song.offset >= el.duration) el.currentTime = 0;
      };
    }
    el.onplay = el.onpause = duck;
    el.onended = () => {
      if (!present || sounds.get(t.page) !== o) return;
      if (sequence && (i < t.more.length || t.loop))
        return switchSong(t, i < t.more.length ? i + 1 : 0);
      if (t.loop && el.duration > 0) {
        el.currentTime = song.offset < el.duration ? song.offset : 0;
        return playSound(t);
      }
      finishMusic(t);
      if (t.page === pg().id && pagesOnEnd(t)) nextPage();
    };
  }
  o.el.play().catch((err) => {
    if (err.name !== "AbortError" && sounds.get(t.page) === o) fail();
  });
  fadeSound(o);
  duck();
  playbar();
}
function toggleMusic(t) {
  const audio = sounds.get(t.page)?.el;
  if (audio && !audio.paused) {
    audio.pause();
    duck();
    playbar();
  } else playSound(t);
}
function enterAudio(newPage = true) {
  const list = musicHere();
  const keep = new Set(
    list.filter((t) => !newPage || t.scope !== "page").map((t) => t.page),
  );
  for (const k of sounds.keys()) if (!keep.has(k)) stopSound(k, true);
  for (const k of finishedMusic) if (!keep.has(k)) finishedMusic.delete(k);
  for (const k of songPositions.keys())
    if (!keep.has(k)) songPositions.delete(k);
  for (const t of list) {
    if (sounds.has(t.page) || finishedMusic.has(t.page)) continue;
    const policy = groupPlayback(t);
    if (policy) {
      if (policy === "independent" && !(t.groupManual ?? t.mode === "manual"))
        playSound(t);
      continue;
    }
    if (!syncMusic(t) && musicMode(t) !== "manual" && (!clickMusic(t) || auto))
      playSound(t);
  }
  duck();
}
// Only a local list can consume ↓. Background music must never capture
// navigation on another slide. Ordinary clicks follow the list in steps mode.
function advanceMusic(down = false) {
  const t = mainTrack();
  if (!t || t.scope !== "page") return false;
  const mode = musicMode(t),
    started = sounds.has(t.page);
  if (!started && !finishedMusic.has(t.page)) {
    if (!clickMusic(t)) return false;
    playSound(t);
    return true;
  }
  const multi = !!t.more?.length;
  if (
    mode !== "steps" &&
    !(down && (multi || (t.stopOnDown && mode === "auto" && started)))
  )
    return false;
  if (syncMusic(t) && clock?.state !== "running") return false;
  const i = songIndex(t),
    last = !multi || i === t.more.length;
  if (started && (!multi || stopAfter(songsOf(t)[i], mode, last))) {
    finishMusic(t);
    if (auto) act.autoPlay();
  } else if (!last) {
    switchSong(t, i + 1);
  } else {
    if (started) finishMusic(t);
    nextPage();
  }
  return true;
}
function showMusicControls() {
  return musicHere()
    .map((t) => {
      const a = sounds.get(t.page)?.el;
      const playing = a && !a.paused;
      const attr = `data-track="${esc(t.page)}"`;
      const scope =
        { global: "全局", range: "跨页", page: "本页" }[t.scope] || "音乐";
      const level = Math.round(trackVolume(t));
      const i = songIndex(t),
        songs = songsOf(t),
        multi = songs.length > 1;
      const title = `${scope}${multi ? ` ${i + 1}/${songs.length}` : ""} · ${songs[i].label}`;
      return `<div class="show-music${multi ? " has-list" : ""}">
        <span title="${esc(title)}">${esc(title)}</span>
        ${multi ? ib("prevSong", "skipBack", "上一首", attr + (i ? "" : " disabled")) : ""}
        ${ib("toggleMusic", playing ? "pause" : "play", playing ? "暂停音乐" : a ? "继续音乐" : "播放音乐", attr)}
        ${multi ? ib("nextSong", "skipNext", "下一首", attr + (i < songs.length - 1 ? "" : " disabled")) : ""}
        ${ib("stopMusic", "stop", "停止音乐", attr + (a ? "" : " disabled"))}
        <label><input type="range" ${attr} min="0" max="100" value="${level}" aria-label="${scope}音乐音量" title="仅调整本次放映的音量"><output>${level}%</output></label>
      </div>`;
    })
    .join("");
}
act.prevSong = act.nextSong = (el) => {
  const t = musicHere().find((t) => t.page === el.dataset.track);
  if (t) switchSong(t, songIndex(t) + (el.dataset.do === "prevSong" ? -1 : 1));
};
act.toggleMusic = (el) => {
  const t = musicHere().find((t) => t.page === el.dataset.track);
  if (t) toggleMusic(t);
};
act.stopMusic = (el) => {
  const t = musicHere().find((t) => t.page === el.dataset.track);
  if (t) finishMusic(t);
};
$("#playbar").addEventListener("input", (ev) => {
  const input = ev.target;
  if (!input.matches("input[data-track]")) return;
  showVolumes.set(input.dataset.track, +input.value);
  input.nextElementSibling.textContent = input.value + "%";
  duck();
});
