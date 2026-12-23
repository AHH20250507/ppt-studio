function musicDialog(t) {
  const switches = [
    ["stopOnDown", "按 ↓ 停止音乐，停在本页"],
    ["duck", "视频有声时降低音乐音量"],
    ["duckMusic", "本页音乐响起时降低背景音量"],
  ];
  return `<div class="music-editor">
    <div class="music-queue">
      <div class="line"><h3>播放列表</h3><span id="song-count"></span>${btn("addSongs", "添加音乐", "plus")}</div>
      <div id="songs" role="group" aria-label="播放列表"></div>
      <div class="music-preview">
        <div class="line">${icon("note")}<span id="song-name"></span>${btn("replaceAudio", "替换")}${ib("deleteAudio", "delete", "移除选中曲目")}</div>
        <div class="line"><button type="button" id="audition" class="square" aria-label="试听">${icon("play")}</button><input type="range" aria-label="试听进度" id="seek-audio" min="0" max="0" step="0.1" value="0"><small id="music-time"></small></div>
      </div>
      <label>起播 / 秒<input name="offset" type="number" min="0" max="86400" step="0.1" required></label>
      <label>播放时按 ↓<select name="down"></select></label>
    </div>
    <div class="music-options">
      <h3>播放设置</h3>
      <label>播放范围<select name="scope">${opts({ page: "仅当前页", range: "从当前页持续到…", global: "全局背景音乐" }, t.scope)}</select></label>
      <label>结束页<select name="to">${opts(Object.fromEntries(D.pages.slice(idx).map((p, i) => [p.id, pageTitle(p, i + idx)])), t.to || D.pages.at(-1).id)}</select></label>
      <div class="music-mode"><label>播放方式<select name="mode" aria-describedby="music-hint"></select></label><small id="music-hint" aria-live="polite"></small></div>
      <label>自然播完后<select name="ending"></select></label>
      <div class="music-levels"><label>音量 %<input name="volume" type="number" min="0" max="100" step="0.1" required value="${+t.volume || 0}"></label><label>淡入淡出 / 秒<input name="fade" type="number" min="0" max="15" step="0.1" required value="${+t.fade || 0}"></label></div>
      ${switches.map(([k, l]) => `<label class="switch">${l}<input type="checkbox" name="${k}" ${(t[k] ?? (k === "duckMusic" && t.scope === "page")) ? "checked" : ""}></label>`).join("")}
    </div>
  </div>`;
}
act.music = () => {
  const t = mainTrack();
  if (!t) return act.audio();
  // Draft only the per-song fields: never nest a whole track into its own list.
  const songs = songsOf(t).map(
    ({ asset, label, offset, stopAfter, stopOnDown }) => ({
      asset,
      label,
      offset: offset || 0,
      stopAfter: stopAfter ?? (stopOnDown ? true : undefined),
    }),
  );
  let selected = 0,
    dispose;
  dialog("音乐设置", musicDialog(t), "保存", (d) => {
    songs[selected].offset = +d.offset;
    const multi = songs.length > 1;
    Object.assign(t, songs[0], {
      more: multi ? songs.slice(1) : undefined,
      stopAfter: multi ? songs[0].stopAfter : undefined,
      scope: d.scope,
      to: d.scope === "range" ? d.to : undefined,
      mode: d.mode,
      stopOnDown:
        !multi && d.scope === "page" && d.mode === "auto" && !!d.stopOnDown,
      sync: d.mode === "timer",
      nextOnEnd: d.ending === "next",
      sequence: multi && ["sequence", "repeat", "next"].includes(d.ending),
      loop: ["loop", "repeat"].includes(d.ending),
      duck: !!d.duck,
      duckMusic: !!d.duckMusic,
      volume: +d.volume,
      fade: +d.fade,
    });
    commit();
  });
  const form = $("form", shell.modal);
  const fields = form.elements;
  const { scope, to, stopOnDown, duckMusic, ending, mode, down, offset } =
    fields;
  const list = $("#songs", form);
  let localMode = t.scope === "page" ? musicMode(t) : "auto";
  let sharedMode = t.scope !== "page" ? musicMode(t) : "auto";
  const initialEnd = t.nextOnEnd
    ? "next"
    : t.sequence
      ? t.loop
        ? "repeat"
        : "sequence"
      : t.loop
        ? "loop"
        : "stay";
  function renderSongs() {
    const multi = songs.length > 1;
    const local = scope.value === "page";
    const last = selected === songs.length - 1;
    $("#song-count", form).textContent = songs.length + " 首";
    list.innerHTML = songs
      .map((song, i) => {
        const end = i === songs.length - 1;
        const cue = stopAfter(song, mode.value, end)
          ? "先停"
          : end
            ? "翻页"
            : "直切";
        const attr = `data-index="${i}"`;
        return `<div class="song-row ${i === selected ? "current" : ""}">
        <button type="button" data-do="selectSong" ${attr} aria-pressed="${i === selected}" title="${esc(song.label)}"><small>${String(i + 1).padStart(2, "0")}</small><span>${esc(song.label)}</span>${multi && local ? `<small>${cue}</small>` : ""}</button>
        ${multi ? ib("songUp", "up", "上移曲目", attr + (i ? "" : " disabled")) + ib("songDown", "down", "下移曲目", attr + (end ? " disabled" : "")) : ""}
      </div>`;
      })
      .join("");
    down.closest("label").hidden = !local || !multi;
    down.innerHTML = opts(
      {
        next: last ? "直接翻页" : "直接播放下一首",
        stop: last ? "先停止，再按 ↓ 翻页" : "先停止，再按 ↓ 播下一首",
      },
      stopAfter(songs[selected], mode.value, last) ? "stop" : "next",
    );
  }
  function updateOptions() {
    const local = scope.value === "page";
    const multi = songs.length > 1;
    const trigger = mode.value;
    to.closest("label").hidden = scope.value !== "range";
    stopOnDown.closest("label").hidden = multi || !local || trigger !== "auto";
    duckMusic.closest("label").hidden = local;
    const allowNext = local && ["auto", "click"].includes(trigger);
    const endings = {
      loop: multi ? "单曲循环" : "循环播放",
      stay: multi && local ? "等待下一次 ↓" : local ? "停在本页" : "停止播放",
      ...(multi
        ? { sequence: "顺序播放，末首后停止", repeat: "列表循环" }
        : {}),
      next: multi ? "顺序播放，末首后翻页" : "自动翻页",
    };
    let end = ending.value || initialEnd;
    if (!multi && end === "repeat") end = "loop";
    if (!Object.hasOwn(endings, end)) end = "stay";
    if (!allowNext && end === "next") end = multi ? "sequence" : "stay";
    ending.innerHTML = opts(endings, end);
    const nextOption = ending.querySelector("[value=next]");
    nextOption.hidden = nextOption.disabled = !allowNext;
    const hints = {
      auto: !local
        ? scope.value === "global"
          ? "从任意页开始放映都会播放，翻页不中断。"
          : "进入指定范围即播放，离开范围停止。"
        : multi
          ? "进页播放第一首。选中曲目，可分别设置按 ↓ 时的动作。"
          : stopOnDown.checked
            ? "进入本页即播放。第一次按 ↓ 停止音乐，再按 ↓ 继续演示。"
            : "进入本页即播放，离开本页时停止。",
      steps: multi
        ? "第一次点击播放。之后点画面、按空格或 ↓ 都按每首歌的设置执行。"
        : "点一下播放，再点停止并留在本页，第三次翻页。已播完时直接翻页。",
      click: multi
        ? "点一下播放。按 ↓ 控制曲目，普通点击继续演示。"
        : "第一次点击播放音乐，之后的点击照常推进动画、计时或翻页。",
      timer: hasTimer(pg())
        ? "随计时开始、暂停和继续。计时复位时停止，下次从头播放。"
        : "本页还没有计时器，添加前将按进页自动播放。",
      manual: "通过放映时右下角的「···」或设置了音乐动作的对象开始播放。",
    };
    $("#music-hint", form).textContent =
      hints[trigger] +
      (multi && !local ? "用「···」切歌，↓ 照常推进演示。" : "");
    renderSongs();
  }
  function setScope() {
    const local = scope.value === "page";
    mode.innerHTML = opts(
      local ? musicModes : { auto: "自动播放", manual: musicModes.manual },
      local ? localMode : sharedMode,
    );
    updateOptions();
  }
  mode.onchange = () => {
    if (scope.value === "page") localMode = mode.value;
    else sharedMode = mode.value;
    updateOptions();
  };
  scope.onchange = setScope;
  stopOnDown.onchange = () => {
    songs[0].stopAfter = stopOnDown.checked;
    updateOptions();
  };
  down.onchange = () => {
    songs[selected].stopAfter = down.value === "stop";
    renderSongs();
  };
  function selectSong(i) {
    dispose?.();
    selected = i;
    const song = songs[i];
    const name = $("#song-name", form);
    name.textContent = name.title = song.label;
    dispose = setupAudition(song, fields);
    updateOptions();
    const row = $(".current", list);
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (
      row.offsetTop + row.offsetHeight >
      list.scrollTop + list.clientHeight
    )
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }
  function chooseFiles(replace) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept.audio;
    input.multiple = !replace;
    input.onchange = () => {
      const files = [...input.files];
      if (!files.length || !form.isConnected || !shell.modal.open) return;
      if (files.some((f) => !f.size || kindOf(f) !== "audio")) {
        $("#music-time", form).textContent = "请选择音频文件";
        return;
      }
      const items = files.map((f) => ({
        asset: register(f),
        label: f.name,
        offset: 0,
      }));
      if (replace) {
        Object.assign(songs[selected], items[0]);
        selectSong(selected);
      } else {
        const start = songs.length;
        songs.push(...items);
        selectSong(start);
      }
    };
    input.click();
  }
  form.onclick = (ev) => {
    const el = ev.target.closest("[data-do]");
    if (!el || el.dataset.do === "close" || el.disabled) return;
    ev.stopPropagation();
    const cmd = el.dataset.do;
    if (cmd === "deleteAudio") {
      songs.splice(selected, 1);
      if (!songs.length) {
        stopMedia();
        D.tracks = D.tracks.filter((track) => track !== t);
        shell.modal.close();
        commit();
        return;
      }
      if (songs.length === 1) stopOnDown.checked = !!songs[0].stopAfter;
      return selectSong(Math.min(selected, songs.length - 1));
    }
    if (cmd === "replaceAudio") return chooseFiles(true);
    if (!offset.reportValidity()) return;
    songs[selected].offset = +offset.value;
    if (cmd === "addSongs") return chooseFiles(false);
    const i = +el.dataset.index;
    if (cmd === "selectSong") return selectSong(i);
    if (cmd !== "songUp" && cmd !== "songDown") return;
    const moveTo = i + (cmd === "songUp" ? -1 : 1);
    songs.splice(moveTo, 0, ...songs.splice(i, 1));
    selectSong(moveTo);
  };
  shell.modal.addEventListener(
    "close",
    () => {
      dispose?.();
      if (!mediaJobs && !shell.modal.open) prune();
    },
    { once: true },
  );
  setScope();
  selectSong(0);
};
function setupAudition(t, { offset, volume }) {
  // The preview is isolated from the live soundtrack and ignores slide actions.
  const audio = document.createElement("audio"),
    seek = $("#seek-audio"),
    time = $("#music-time"),
    play = $("#audition");
  offset.setCustomValidity("");
  offset.value = t.offset || 0;
  seek.value = seek.max = 0;
  time.textContent = "– / –";
  play.innerHTML = icon("play");
  play.disabled = false;
  play.setAttribute("aria-label", "试听");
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
      if (audio.hasAttribute("src") && err.name !== "AbortError")
        time.textContent = "请检查格式";
    });
  };
  audio.onerror = () => {
    time.textContent = "无法读取音乐";
    play.disabled = true;
  };
  audio.src = url(t.asset) || "";
  return () => {
    audio.onplay =
      audio.onpause =
      audio.onerror =
      audio.onloadedmetadata =
      audio.ontimeupdate =
        null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  };
}
