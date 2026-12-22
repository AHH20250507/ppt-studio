function setAudio(asset, label) {
  stopMedia();
  const old = mainTrack();
  if (old) Object.assign(old, { asset, label });
  else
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
function musicDialog(t) {
  const fields = [
    ["音量 %", "volume", 100],
    ["起播 / 秒", "offset", 86400],
    ["淡入淡出 / 秒", "fade", 15],
  ];
  const switches = [
    ["stopOnDown", "按 ↓ 停止音乐，停在本页"],
    ["duck", "视频有声时降低音乐音量"],
    ["duckMusic", "本页音乐响起时降低背景音量"],
  ];
  return `<div class="music-preview">
    <div class="line">${icon("note")}<span title="${esc(t.label)}">${esc(t.label)}</span>${btn("replaceAudio", "替换")}${ib("deleteAudio", "delete", "移除音乐")}</div>
    <div class="line"><button type="button" id="audition" class="square" aria-label="试听">${icon("play")}</button><input type="range" aria-label="试听进度" id="seek-audio" min="0" max="0" step="0.1" value="0"><small id="music-time"></small></div>
  </div>
  <label>播放范围<select name="scope">${opts({ page: "仅当前页", range: "从当前页持续到…", global: "全局背景音乐" }, t.scope)}</select></label>
  <label>结束页<select name="to">${opts(Object.fromEntries(D.pages.slice(idx).map((p, i) => [p.id, pageTitle(p, i + idx)])), t.to || D.pages.at(-1).id)}</select></label>
  <div class="music-mode"><label>播放方式<select name="mode" aria-describedby="music-hint">${opts(musicModes, musicMode(t))}</select></label><small id="music-hint" aria-live="polite"></small></div>
  <label>播完后<select name="ending">${opts({ loop: "循环播放", stay: "停在本页", next: "自动翻页" }, t.loop ? "loop" : t.nextOnEnd ? "next" : "stay")}</select></label>
  <div class="music-levels">${fields.map(([l, k, max]) => `<label>${l}<input name="${k}" type="number" min="0" max="${max}" step="0.1" required value="${+t[k] || 0}"></label>`).join("")}</div>
  ${switches.map(([k, l]) => `<label class="switch">${l}<input type="checkbox" name="${k}" ${(t[k] ?? (k === "duckMusic" && t.scope === "page")) ? "checked" : ""}></label>`).join("")}`;
}
act.music = () => {
  const t = mainTrack();
  if (!t) return act.audio();
  const mode = musicMode(t);
  dialog("音乐设置", musicDialog(t), "保存", (d) => {
    const local = d.scope === "page";
    Object.assign(t, {
      scope: d.scope,
      to: d.scope === "range" ? d.to : undefined,
      mode: d.mode,
      stopOnDown: local && d.mode === "auto" && !!d.stopOnDown,
      sync: d.mode === "timer",
      nextOnEnd: d.ending === "next",
      loop: d.ending === "loop",
      duck: !!d.duck,
      duckMusic: !!d.duckMusic,
      volume: +d.volume,
      fade: +d.fade,
      offset: +d.offset,
    });
    commit();
  });
  const fields = $("form", shell.modal).elements;
  const { scope, to, stopOnDown, duckMusic, ending } = fields;
  let localMode = t.scope === "page" ? mode : "auto";
  let sharedMode = t.scope !== "page" ? mode : "auto";
  function updateOptions() {
    const local = scope.value === "page";
    const trigger = fields.mode.value;
    to.closest("label").hidden = scope.value !== "range";
    stopOnDown.closest("label").hidden = !local || trigger !== "auto";
    duckMusic.closest("label").hidden = local;
    const allowNext = local && ["auto", "click"].includes(trigger);
    if (!allowNext && ending.value === "next") ending.value = "stay";
    const nextOption = ending.querySelector("[value=next]");
    nextOption.hidden = nextOption.disabled = !allowNext;
    ending.querySelector("[value=stay]").textContent = local
      ? "停在本页"
      : "停止播放";
    const hints = {
      auto: !local
        ? scope.value === "global"
          ? "从任意页开始放映都会播放，翻页不中断。"
          : "进入指定范围即播放，离开范围停止。"
        : stopOnDown.checked
          ? "进入本页即播放。第一次按 ↓ 停止音乐，再按 ↓ 继续演示。"
          : "进入本页即播放，离开本页时停止。",
      steps: "点一下播放，再点停止并留在本页，第三次翻页。已播完时直接翻页。",
      click: "第一次点击播放音乐，之后的点击照常推进动画、计时或翻页。",
      timer: hasTimer(pg())
        ? "随计时开始、暂停和继续，计时结束或重置时停止。"
        : "本页还没有计时器，添加前将按进页自动播放。",
      manual: "通过放映时右下角的「···」或设置了音乐动作的对象控制。",
    };
    $("#music-hint").textContent = hints[trigger];
  }
  function setScope() {
    const local = scope.value === "page";
    fields.mode.innerHTML = opts(
      local ? musicModes : { auto: "自动播放", manual: musicModes.manual },
      local ? localMode : sharedMode,
    );
    updateOptions();
  }
  fields.mode.onchange = () => {
    if (scope.value === "page") localMode = fields.mode.value;
    else sharedMode = fields.mode.value;
    updateOptions();
  };
  scope.onchange = setScope;
  stopOnDown.onchange = updateOptions;
  setScope();
  setupAudition(t, fields);
};
function setupAudition(t, { offset, volume }) {
  // The preview is isolated from the live soundtrack and ignores slide actions.
  const audio = document.createElement("audio"),
    seek = $("#seek-audio"),
    time = $("#music-time"),
    play = $("#audition");
  const update = () => {
    seek.value = audio.currentTime;
    time.textContent =
      clockText(audio.currentTime) + " / " + clockText(audio.duration || 0);
  };
  const setOffset = () => {
    offset.setCustomValidity(
      +offset.value >= audio.duration ? "起播时间必须小于音乐时长" : "",
    );
    if (offset.validity.valid) audio.currentTime = +offset.value;
    update();
  };
  audio.preload = "metadata";
  audio.onloadedmetadata = () => {
    seek.max = audio.duration;
    setOffset();
  };
  audio.ontimeupdate = update;
  audio.onplay = audio.onpause = () => {
    play.innerHTML = icon(audio.paused ? "play" : "pause");
    play.setAttribute("aria-label", audio.paused ? "试听" : "暂停试听");
  };
  volume.oninput = () => (audio.volume = clamp(+volume.value / 100, 0, 1));
  volume.oninput();
  offset.oninput = setOffset;
  seek.oninput = () => {
    audio.currentTime = +seek.value;
    update();
  };
  play.onclick = () => {
    if (!audio.paused) return audio.pause();
    if (!offset.reportValidity()) return;
    if (audio.ended) setOffset();
    audio.play().catch((err) => {
      if (err.name !== "AbortError") time.textContent = "请检查格式";
    });
  };
  audio.onerror = () => {
    time.textContent = "无法读取音乐";
    play.disabled = true;
  };
  audio.src = url(t.asset) || "";
  shell.modal.addEventListener(
    "close",
    () => {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    },
    { once: true },
  );
}
act.replaceAudio = () => {
  shell.modal.close();
  act.audio();
};
act.deleteAudio = () => {
  stopMedia();
  D.tracks = D.tracks.filter((t) => t.page !== pg().id);
  shell.modal.close();
  commit();
};

// Only the live show owns these objects. A stopped or completed track is not
// the same as one that is still waiting for its first click.
const sounds = new Map(),
  fading = new Set(),
  finishedMusic = new Set(),
  showVolumes = new Map();
const trackVolume = (t) =>
  clamp(showVolumes.get(t.page) ?? t.volume ?? 100, 0, 100);
const syncMusic = (t) => t && musicMode(t) === "timer" && hasTimer(pg());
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
  showVolumes.clear();
}
function finishMusic(t) {
  finishedMusic.add(t.page);
  stopSound(t.page);
  playbar();
}
function pagesOnEnd(t) {
  return (
    t?.scope === "page" &&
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
  if (!media.has(t.asset)) return fail();
  finishedMusic.delete(t.page);
  let o = sounds.get(t.page);
  if (!o) {
    for (const old of fading) if (old.track.page === t.page) silenceSound(old);
    const el = new Audio(url(t.asset));
    o = { el, track: t };
    sounds.set(t.page, o);
    el.muted = silenced;
    el.volume = t.fade ? 0 : volume(o);
    el.loop = !!t.loop && !t.offset;
    if (t.offset > 0) {
      el.currentTime = t.offset;
      // Replacing a song with a shorter file can invalidate the saved offset.
      el.onloadedmetadata = () => {
        if (t.offset >= el.duration) el.currentTime = 0;
      };
    }
    el.onplay = el.onpause = duck;
    el.onended = () => {
      if (!present || sounds.get(t.page) !== o) return;
      if (t.loop && el.duration > 0) {
        el.currentTime = t.offset < el.duration ? t.offset : 0;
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
  for (const t of list) {
    if (
      sounds.has(t.page) ||
      finishedMusic.has(t.page) ||
      syncMusic(t) ||
      musicMode(t) === "manual"
    )
      continue;
    if (!clickMusic(t) || auto) playSound(t);
  }
  duck();
}
function advanceMusic() {
  const t = mainTrack();
  if (!clickMusic(t)) return false;
  const started = sounds.has(t.page);
  if (!started && !finishedMusic.has(t.page)) {
    playSound(t);
    return true;
  }
  if (musicMode(t) !== "steps") return false;
  if (started) {
    finishMusic(t);
    if (auto) act.autoPlay();
  } else nextPage();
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
      return `<div class="show-music">
        <span title="${esc(t.label)}">${scope} · ${esc(t.label)}</span>
        ${ib("toggleMusic", playing ? "pause" : "play", playing ? "暂停音乐" : a ? "继续音乐" : "播放音乐", attr)}
        ${ib("stopMusic", "stop", "停止音乐", attr + (a ? "" : " disabled"))}
        <label><input type="range" ${attr} min="0" max="100" value="${level}" aria-label="${scope}音乐音量" title="仅调整本次放映的音量"><output>${level}%</output></label>
      </div>`;
    })
    .join("");
}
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
