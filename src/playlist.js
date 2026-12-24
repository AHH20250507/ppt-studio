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
      <small id="song-help"></small>
      <div class="music-preview">
        <div class="line">${icon("note")}<span id="song-name"></span>${btn("replaceAudio", "替换")}</div>
        <div class="line"><button type="button" id="audition" class="square" aria-label="试听">${icon("play")}</button><input type="range" aria-label="试听进度" id="seek-audio" min="0" max="0" step="0.1" value="0"><small id="music-time"></small></div>
      </div>
      <label>起播 / 秒<input name="offset" type="number" min="0" max="86400" step="0.1" required></label>
    </div>
    <div class="music-options">
      <h3>播放设置</h3>
      <label>播放范围<select name="scope">${opts({ page: "仅当前页", range: "从当前页持续到…", global: "全局背景音乐" }, t.scope)}</select></label>
      <label>结束页<select name="to">${opts(Object.fromEntries(D.pages.slice(idx).map((p, i) => [p.id, pageTitle(p, i + idx)])), t.to || D.pages.at(-1).id)}</select></label>
      <div class="music-mode"><label>播放方式<select name="mode" aria-describedby="music-hint"></select></label><small id="music-hint" aria-live="polite"></small></div>
      ${groupTimer() ? `<label class="switch" hidden>仅手动开始音乐<input type="checkbox" name="groupManual" ${(t.groupManual ?? t.mode === "manual") ? "checked" : ""}></label>` : ""}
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
  const timer = groupTimer();
  let selected = 0,
    dispose;
  dialog("音乐设置", musicDialog(t), "保存", (d) => {
    songs[selected].offset = +d.offset;
    const multi = songs.length > 1;
    const grouped = timer && d.scope === "page";
    if (grouped) {
      timer.groupMusic = d.mode;
      t.groupManual = !!d.groupManual;
    }
    // Keep the ordinary slide trigger and its shortcuts when editing
    // a round-based list. They become active again if groups are disabled.
    const trigger = grouped
      ? t.scope === "page"
        ? musicMode(t)
        : "auto"
      : d.mode;
    Object.assign(t, songs[0], {
      more: multi ? songs.slice(1) : undefined,
      stopAfter: multi ? songs[0].stopAfter : undefined,
      scope: d.scope,
      to: d.scope === "range" ? d.to : undefined,
      mode: trigger,
      stopOnDown:
        !multi && d.scope === "page" && trigger === "auto" && !!d.stopOnDown,
      sync: trigger === "timer",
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
  const { scope, to, stopOnDown, duckMusic, ending, mode, offset } = fields;
  const list = $("#songs", form);
  let localMode = timer
    ? groupMusicMode(timer, t)
    : t.scope === "page"
      ? musicMode(t)
      : "auto";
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
  function setCue(button, i) {
    const end = i === songs.length - 1;
    const stop = stopAfter(songs[i], mode.value, end);
    const direct = end ? "翻页" : "直切";
    const cue = stop ? "先停" : direct;
    const action = end ? "翻页" : "播放下一首";
    button.textContent = cue;
    button.classList.toggle("stop-first", stop);
    button.title = `按 ↓ ${stop ? "先停止，再按一次" : "直接"}${action}，点击改为「${stop ? direct : "先停"}」`;
    button.setAttribute(
      "aria-label",
      `${songs[i].label}：${cue}。${button.title}`,
    );
  }
  function renderSongs() {
    const multi = songs.length > 1;
    const cues = multi && scope.value === "page" && !timer;
    $("#song-count", form).textContent = songs.length + " 首";
    const help = $("#song-help", form);
    help.hidden = !multi;
    help.textContent = cues
      ? "拖动排序，点曲目旁的按钮切换 ↓ 键动作。"
      : "拖动曲目调整播放顺序。";
    list.innerHTML = songs
      .map((song, i) => {
        const label = esc(song.label);
        return `<div class="song-row ${i === selected ? "current" : ""}" data-index="${i}">
        <button type="button" data-do="selectSong" aria-pressed="${i === selected}" title="${label}${multi ? " · 拖动排序或按 Alt + ↑ / ↓" : ""}">
          ${multi ? `<i class="song-grip">${icon("grip", 16)}</i>` : ""}<small>${String(i + 1).padStart(2, "0")}</small><span>${label}</span>
        </button>
        ${cues ? '<button type="button" data-do="toggleSongCue"></button>' : ""}
        ${ib("deleteAudio", "delete", `删除 ${song.label}`)}
      </div>`;
      })
      .join("");
    $$("[data-do=toggleSongCue]", list).forEach(setCue);
  }
  function moveSong(from, to) {
    if (from === to || to < 0 || to >= songs.length) return;
    const active = songs[selected];
    // Preserve the displayed action when a song enters or leaves the final slot.
    const last = songs.length - 1;
    if (scope.value === "page" && (from === last || to === last)) {
      const nextLast = to === last ? from : last - 1;
      songs[last].stopAfter ??= true;
      songs[nextLast].stopAfter ??= stopAfter(
        songs[nextLast],
        mode.value,
        false,
      );
    }
    songs.splice(to, 0, ...songs.splice(from, 1));
    selected = songs.indexOf(active);
    renderSongs();
    const target = $("[data-do=selectSong]", list.children[to]);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }
  function updateOptions() {
    const local = scope.value === "page";
    const multi = songs.length > 1;
    const trigger = mode.value;
    const grouped = local && timer;
    if (timer)
      fields.groupManual.closest("label").hidden =
        !grouped || trigger !== "independent";
    to.closest("label").hidden = scope.value !== "range";
    stopOnDown.closest("label").hidden = multi || !local || trigger !== "auto";
    duckMusic.closest("label").hidden = local;
    const allowNext = local && ["auto", "click"].includes(trigger);
    const endings = {
      loop: multi ? "单曲循环" : "循环播放",
      stay: grouped
        ? "停止音乐，计时不变"
        : multi && local
          ? "等待下一次 ↓"
          : local
            ? "停在本页"
            : "停止播放",
      ...(multi && trigger !== "rotate"
        ? { sequence: "顺序播放，末首后停止", repeat: "列表循环" }
        : {}),
      next: multi ? "顺序播放，末首后翻页" : "自动翻页",
    };
    let end = ending.value || initialEnd;
    if ((!multi || trigger === "rotate") && end === "repeat") end = "loop";
    if (!Object.hasOwn(endings, end)) end = "stay";
    if (!allowNext && end === "next")
      end = multi && trigger !== "rotate" ? "sequence" : "stay";
    ending.innerHTML = opts(endings, end);
    const nextOption = ending.querySelector("[value=next]");
    nextOption.hidden = nextOption.disabled = !allowNext;
    const hints = {
      independent:
        "分组计时：默认进页即播，↓ 只控制计时。可改为从「···」手动播放。",
      sync: "分组计时：按 ↓ 同时开始，再按停表、记录并停歌。每组从第一首开始。",
      rotate: multi
        ? "分组计时：每组按顺序播放一首，末首后从头轮换。重置不跳歌。"
        : "每组随计时播放。添加更多音乐后，按组轮换曲目。",
      auto: !local
        ? scope.value === "global"
          ? "从任意页开始放映都会播放，翻页不中断。"
          : "进入指定范围即播放，离开范围停止。"
        : multi
          ? "进页播放第一首。「先停」需再按一次 ↓ 才继续。"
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
      (!local && timer
        ? "背景音乐不跟随分组计时。"
        : multi && !local
          ? "用「···」切歌，↓ 照常推进演示。"
          : "");
    renderSongs();
  }
  function setScope() {
    const local = scope.value === "page";
    mode.innerHTML = opts(
      local
        ? timer
          ? groupMusicModes
          : musicModes
        : { auto: "自动播放", manual: musicModes.manual },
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
    const i = Number(el.closest(".song-row")?.dataset.index);
    if (cmd === "toggleSongCue") {
      songs[i].stopAfter = !stopAfter(
        songs[i],
        mode.value,
        i === songs.length - 1,
      );
      return setCue(el, i);
    }
    if (cmd === "deleteAudio") {
      const active = songs[selected];
      songs.splice(i, 1);
      if (!songs.length) {
        stopMedia();
        D.tracks = D.tracks.filter((track) => track !== t);
        shell.modal.close();
        commit();
        return;
      }
      if (songs.length === 1) {
        // Keep the remaining song's action from its previous position.
        stopOnDown.checked = stopAfter(songs[0], mode.value, i === 0);
      }
      if (i === selected) return selectSong(Math.min(i, songs.length - 1));
      selected = songs.indexOf(active);
      return updateOptions();
    }
    if (cmd === "replaceAudio") return chooseFiles(true);
    if (!offset.reportValidity()) return;
    songs[selected].offset = +offset.value;
    if (cmd === "addSongs") return chooseFiles(false);
    if (cmd === "selectSong" && i !== selected) {
      selectSong(i);
      $(".current [data-do=selectSong]", list).focus({ preventScroll: true });
    }
  };
  const cancelDrag = songSorting(list, moveSong);
  shell.modal.addEventListener(
    "close",
    () => {
      cancelDrag();
      dispose?.();
      if (!mediaJobs && !shell.modal.open) prune();
    },
    { once: true },
  );
  setScope();
  selectSong(0);
};
function songSorting(list, moveSong) {
  const queue = list.closest(".music-queue");
  let drag;
  const scroller = dragScroller(list, mark);
  function mark(y) {
    const row = y == null ? null : listRowAt(list, y);
    if (row === drag.target) return;
    drag.target?.classList.remove("before", "after");
    drag.target = row;
    if (row && row !== drag.source)
      row.classList.add(+row.dataset.index < drag.from ? "before" : "after");
  }
  function follow(ev) {
    const { left, right, top, bottom } = list.getBoundingClientRect();
    const { clientX: x, clientY: y } = ev;
    if (x < left || x > right || y < top || y > bottom) {
      scroller.stop();
      delete queue.dataset.dragLabel;
      return mark(null);
    }
    // Keep the title visible even after its original row has scrolled away.
    queue.dataset.dragLabel ??= $("span", drag.source).textContent;
    queue.style.setProperty(
      "--drag-y",
      `${y - queue.getBoundingClientRect().top}px`,
    );
    mark(y);
    scroller.follow(y);
  }
  function cancel() {
    if (!drag) return;
    scroller.stop();
    window.removeEventListener("blur", cancel);
    mark(null);
    delete queue.dataset.dragLabel;
    queue.style.removeProperty("--drag-y");
    drag.source.classList.remove("dragging");
    list.classList.remove("sorting");
    drag = null;
  }
  list.onpointerdown = (ev) => {
    const song = ev.target.closest("[data-do=selectSong]");
    if (
      drag ||
      !song ||
      !ev.isPrimary ||
      ev.button !== 0 ||
      list.children.length < 2
    )
      return;
    // Leave swipes on a song title free to scroll the list on touchscreens.
    if (ev.pointerType === "touch" && !ev.target.closest(".song-grip")) return;
    // Suppress native text selection and its competing drag inside a modal.
    ev.preventDefault();
    song.focus({ preventScroll: true });
    const source = song.closest(".song-row");
    drag = {
      source,
      from: +source.dataset.index,
      id: ev.pointerId,
      x: ev.clientX,
      y: ev.clientY,
    };
    song.setPointerCapture(ev.pointerId);
    window.addEventListener("blur", cancel);
  };
  list.onpointermove = (ev) => {
    if (drag?.id !== ev.pointerId) return;
    if (!drag.started) {
      if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 5) return;
      drag.started = true;
      // Capture on the list, not a button: releasing a drag must not click a song.
      list.setPointerCapture(ev.pointerId);
      list.classList.add("sorting");
      drag.source.classList.add("dragging");
    }
    follow(ev);
  };
  list.onpointerup = (ev) => {
    if (drag?.id !== ev.pointerId) return;
    if (drag.started) follow(ev);
    const { from, target } = drag;
    cancel();
    if (target) moveSong(from, +target.dataset.index);
  };
  list.onpointercancel = list.onlostpointercapture = (ev) => {
    if (drag?.id !== ev.pointerId) return;
    // Moving capture from the original button to the list is not cancellation.
    if (
      ev.type === "lostpointercapture" &&
      list.hasPointerCapture(ev.pointerId)
    )
      return;
    cancel();
  };
  list.closest("form").onkeydown = (ev) => {
    if (ev.key === "Escape" && drag) {
      ev.preventDefault();
      cancel();
      return;
    }
    const row = ev.target.closest(".song-row");
    if (
      row &&
      !drag &&
      ev.altKey &&
      ["ArrowUp", "ArrowDown"].includes(ev.key)
    ) {
      ev.preventDefault();
      const i = +row.dataset.index;
      moveSong(i, i + (ev.key === "ArrowUp" ? -1 : 1));
    }
  };
  return cancel;
}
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
