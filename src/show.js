const timecodes = new Map();
let silenced = false,
  clock = null,
  tickId = 0,
  steps = [],
  step = 0,
  trail = [],
  auto = false,
  repeat = false,
  autoId,
  waitingVideos = [],
  hintId,
  jumpCode = "",
  jumpId,
  inkMode = "",
  drawing = false,
  retainInk = false,
  penColor = "#ff453a";
const videoNodes = () =>
  [...nodes.values()].filter((n) => n.tagName === "VIDEO");
function stopMedia() {
  stopMusic();
  videoNodes().forEach((v) => v.pause());
  clearTimeout(tickId);
  clearTimeout(autoId);
  clock = null;
  playingFrame = "";
}
function playVideo(e) {
  const n = nodes.get(e.id);
  if (!n || n.tagName !== "VIDEO" || !media.has(e.asset))
    return toast("无法加载视频");
  if (
    n.ended ||
    n.currentTime >= n.duration ||
    n.currentTime < (e.start || 0) ||
    (e.end && n.currentTime >= e.end)
  )
    n.currentTime = e.start || 0;
  n.play().catch((err) => {
    if (err.name === "AbortError" || nodes.get(e.id) !== n) return;
    if (err.name === "NotAllowedError")
      toast("浏览器阻止了播放，请点一下视频开始播放", 5000);
    else toast("视频加载失败，请检查文件或换用其他浏览器重试", 5000);
  });
}
function videoEnd(e, n) {
  if (playingFrame === e.id && !present) {
    playingFrame = "";
    paint();
    inspector();
  }
  if (!present || nodes.get(e.id) !== n || e.loop) return;
  if (e.endMode === "reset") n.currentTime = e.start || 0;
  if (e.endMode === "next") nextPage();
  else if (auto) planAuto(450);
}
function enterVideo(e) {
  const n = nodes.get(e.id);
  n.currentTime =
    e.resume && timecodes.has(e.id) ? timecodes.get(e.id) : e.start || 0;
  if (e.startMode === "auto") playVideo(e);
  else if (e.startMode === "step")
    waitingVideos.includes(e) || waitingVideos.push(e);
}
function visibility(e) {
  return (
    nodes.get(e.id)?.style.visibility !== "hidden" &&
    nodes.get(e.id)?.style.display !== "none"
  );
}
const defaultTimerColors = {
  clockBg: "#0869dc",
  clockText: "#ffffff",
  clockIcon: "#ffffff",
  clockAlpha: 100,
  resetBg: "#ffffff",
  resetText: "#283444",
  resetIcon: "#283444",
  resetAlpha: 0,
  plateBg: "#fafbfe",
  plateAlpha: 94,
};
// Both old projects and imported color settings go through the same defaults.
function timerColors(source) {
  const colors = {};
  for (const [key, fallback] of Object.entries(defaultTimerColors)) {
    const v = source?.[key];
    if (typeof fallback === "number") {
      colors[key] =
        Number.isFinite(v) || (typeof v === "string" && /^\d{1,3}$/.test(v))
          ? clamp(Math.round(+v), 0, 100)
          : fallback;
    } else {
      colors[key] =
        typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
    }
  }
  return colors;
}
function styleTimerButtons(bar, source) {
  const colors = timerColors(source);
  const bg = (part) =>
    colors[part + "Bg"] +
    Math.round((colors[part + "Alpha"] * 255) / 100)
      .toString(16)
      .padStart(2, "0");
  bar.style.backgroundColor = bg("plate");
  bar.style.setProperty("--plate-opacity", colors.plateAlpha / 100);
  bar.classList.toggle("bare", colors.plateAlpha === 0);
  for (const part of ["clock", "reset"]) {
    const button = $(`[data-do=${part}]`, bar);
    button.style.backgroundColor = bg(part);
    button.style.color = colors[part + "Text"];
    // The play/pause SVG is replaced on every state change.
    button.style.setProperty("--timer-icon", colors[part + "Icon"]);
  }
}
function timerButtons() {
  return `<div class="timer-controls" role="group" aria-label="计时控制">${btn("clock", "开始", "play", "开始计时")}${btn("reset", "重置", "rotate", "重置计时器")}</div>`;
}
function setTimerState(n, state) {
  if (n.dataset.timerState === state) return;
  n.dataset.timerState = state;
  syncGroupButton();
  const button = $(".timer-controls [data-do=clock]", n);
  if (!button) return;
  const running = state === "running";
  const label = running ? "暂停" : state === "paused" ? "继续" : "开始";
  button.title = label + "计时";
  button.setAttribute("aria-label", button.title);
  button.innerHTML = icon(running ? "pause" : "play") + `<span>${label}</span>`;
}
// Keep the controls upright and at a fixed screen size, even when the timer
// is rotated or the presentation is stretched to a different aspect ratio.
function placeTimerControls(n, e) {
  let control = $(".timer-controls, .timer-reset", n);
  if (!control) {
    if (e.showControls) {
      n.insertAdjacentHTML("beforeend", timerButtons());
      styleTimerButtons(n.lastElementChild, e.controlColors);
    } else {
      n.insertAdjacentHTML(
        "beforeend",
        btn("reset", "", "rotate", "复位计时器", "timer-reset"),
      );
      n.lastElementChild.title = "复位计时器 (R)";
    }
    control = n.lastElementChild;
  }
  const sx = parseFloat(shell.surface.style.width) / D.w;
  const sy = parseFloat(shell.surface.style.height) / D.h;
  if (!sx || !sy) return;
  const angle = ((e.rot || 0) * Math.PI) / 180;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  let dx, dy;
  if (e.showControls) {
    // Prefer below the rotated digits, then above, then the roomier edge.
    const mx = (control.offsetWidth / 2 + 8) / sx;
    const my = (control.offsetHeight / 2 + 8) / sy;
    const offset = (Math.abs(e.w * s) + Math.abs(e.h * c)) / 2 + my;
    const above =
      e.y + offset > D.h - my && (e.y - offset >= my || e.y > D.h / 2);
    const y = clamp(e.y + (above ? -offset : offset), my, D.h - my);
    // Leave the bottom-right show menu accessible on edge-aligned timers.
    const right = (D.h - y - my) * sy < 52 ? 52 / sx : 0;
    dx = clamp(e.x, mx, D.w - mx - right) - e.x;
    dy = y - e.y;
  } else {
    const side = e.w / 2 + 14 / Math.max(sx, sy);
    const mx = 22 / sx,
      my = 22 / sy;
    const fits = (x, y) => x >= mx && x <= D.w - mx && y >= my && y <= D.h - my;
    const sign =
      !fits(e.x + c * side, e.y + s * side) &&
      fits(e.x - c * side, e.y - s * side)
        ? -1
        : 1;
    dx = clamp(e.x + sign * c * side, mx, D.w - mx) - e.x;
    dy = clamp(e.y + sign * s * side, my, D.h - my) - e.y;
  }
  Object.assign(control.style, {
    left: e.w / 2 + dx * c + dy * s + "px",
    top: e.h / 2 + dy * c - dx * s + "px",
    transform: `translate(-50%, -50%) rotate(${-angle}rad) scale(${1 / sx}, ${1 / sy})`,
  });
}
function timerHere() {
  return pg().items.find((e) => e.type === "timer" && visibility(e));
}
document.addEventListener("visibilitychange", () => {
  if (
    !document.hidden &&
    present &&
    clock?.state === "running" &&
    timerHere()
  ) {
    clearTimeout(tickId);
    paintClock(timerHere());
  }
});
function newClock(e) {
  clearTimeout(tickId);
  clock = { id: e.id, value: 0, state: "ready", start: 0 };
  paintClock(e);
}
function elapsed() {
  return (
    clock.value +
    (clock.state === "running" ? performance.now() - clock.start : 0)
  );
}
function paintClock(e) {
  if (!clock || clock.id !== e.id) return;
  const n = nodes.get(e.id);
  if (!n) return;
  const time = elapsed(),
    left = Math.max(0, e.seconds * 1000 - time),
    s = e.up ? Math.floor(time / 1000) : Math.ceil(left / 1000),
    txt = clockText(s);
  setDigits(n.firstElementChild, txt);
  if (e.up)
    n.firstElementChild.style.fontSize =
      s >= 3600 ? Math.min(e.size, D.w / 4.7) + "px" : "";
  setTimerState(n, clock.state);
  n.classList.toggle("warn", !!e.warn && !e.up && s <= 10 && s > 0);
  n.classList.toggle(
    "pulse-clock",
    !!e.warn && !e.up && s <= 3 && s > 0 && clock.state === "running",
  );
  if (clock.state === "running") {
    if (!e.up && left <= 0) {
      clock.state = "done";
      clock.value = e.seconds * 1000;
      setTimerState(n, "done");
      if (syncMusic(mainTrack())) {
        resetPlaylist(mainTrack(), true);
        playbar();
      }
      if (auto) planAuto(650);
      return;
    }
    const delay = e.up ? 1000 - (time % 1000) : left % 1000 || 1000;
    tickId = setTimeout(() => paintClock(e), clamp(delay + 4, 16, 1005));
  }
}
function toggleClock(reset = false) {
  const e = timerHere();
  if (!e) return;
  if (
    !reset &&
    (!clock || clock.id !== e.id || ["done", "recorded"].includes(clock.state))
  )
    newClock(e);
  const t = mainTrack();
  clearTimeout(tickId);
  if (reset) {
    newClock(e);
    if (syncMusic(t)) resetPlaylist(t);
    playbar();
    return;
  }
  if (clock.state === "running") {
    clock.value = elapsed();
    clock.state = "paused";
    if (syncMusic(t)) {
      sounds.get(t.page)?.el.pause();
      playbar();
    }
  } else {
    const policy = groupPlayback(t);
    if (clock.state === "ready" && (policy === "rotate" || policy === "sync")) {
      // Choose by saved result count: retries, resets and undo do not
      // accidentally skip a song. Resuming keeps the exact audio position.
      resetPlaylist(t);
      if (policy === "rotate")
        songPositions.set(t.page, groupTimes(e).length % songsOf(t).length);
    }
    clock.start = performance.now();
    clock.state = "running";
    if (syncMusic(t) && !finishedMusic.has(t.page)) playSound(t);
  }
  paintClock(e);
}
act.clock = () => toggleClock();
act.reset = () => toggleClock(true);
const moves = {
  fade: [{ opacity: 0 }, {}],
  rise: [{ opacity: 0, translate: "0 32px" }, {}],
  pop: [{ opacity: 0, scale: ".88" }, {}],
  left: [{ translate: "-15% 0", opacity: 0 }, {}],
  right: [{ translate: "15% 0", opacity: 0 }, {}],
  pulse: [{}, { scale: "1.07" }, {}],
  out: [{}, { opacity: 0 }],
};
function animate(el, k, duration = 0.45, delay = 0) {
  if (!Object.hasOwn(moves, k)) return;
  return el.animate(moves[k], {
    duration: duration * 1000,
    delay: delay * 1000,
    easing: "ease-out",
    fill: "backwards",
  });
}
function reveal(dir) {
  step += dir;
  const target = steps[step];
  for (const e of pg().items) {
    if (e.hidden) continue;
    const n = nodes.get(e.id);
    n.getAnimations()
      .filter((a) => a instanceof Animation && !(a instanceof CSSAnimation))
      .forEach((a) => a.cancel());
    const shown = !e.order || e.order <= target,
      out = e.anim === "out",
      enter = dir >= 0 && (e.order === target || (!dir && !e.order));
    const vis = out ? !shown || enter : shown;
    const old = n.style.visibility;
    n.style.visibility = vis ? "visible" : "hidden";
    if (e.type === "web") mountWeb(n);
    if (enter) {
      const a = animate(n, e.anim, e.duration, e.delay);
      if (a && out)
        a.onfinish = () => {
          n.style.visibility = "hidden";
          if (e.type === "video") n.pause();
          if (e.type === "web") n.replaceChildren();
          if (e.type === "timer") refreshGroupBoard();
        };
    }
    if (e.type === "video") {
      if (!vis) n.pause();
      else if (!dir || old === "hidden") enterVideo(e);
    }
  }
  refreshGroupBoard();
}
function locate(i, dir) {
  for (let k = i; k >= 0 && k < D.pages.length; k += dir)
    if (!D.pages[k].skip) return k;
  return -1;
}
function nextPage() {
  const next = locate(idx + 1, 1);
  if (next >= 0) return goShow(next);
  if (repeat && auto) return goShow(locate(0, 1), false);
  if (auto) act.autoPlay();
  toast("已到最后一页");
}
function planAuto(ms) {
  clearTimeout(autoId);
  if (!present || !auto) return;
  autoId = setTimeout(
    () => {
      if (shell.modal.open || waitingForSong()) return planAuto(500);
      if (timerHere()?.up && clock?.state === "running") return nextPage();
      if (
        videoNodes().some((v) => !v.paused && !v.loop) ||
        (clock?.state === "running" && !timerHere()?.up)
      )
        return planAuto(500);
      advance(true);
      if (auto) planAuto();
    },
    ms ?? (pg().secs || 8) * 1000,
  );
}
function goShow(k, remember = true, starting = false) {
  if (k < 0 || k >= D.pages.length) return;
  setShowTools(false);
  if (remember && idx !== k) {
    trail.push(idx);
    if (trail.length > 200) trail.shift();
  }
  const old = pg();
  for (const e of old.items) {
    const n = nodes.get(e.id);
    if (!n) continue;
    if (e.type === "video") {
      if (!starting && e.resume) timecodes.set(e.id, n.currentTime);
      n.pause();
    }
    // Going straight from editing to presenting this slide should keep the
    // live page (including any search results), not reload the original URL.
    if (e.type === "web" && k === idx && !starting) n.replaceChildren();
    if (e.type === "html") {
      if (e.keep) n.dataset.keep = "true";
      else if (k === idx) {
        n.remove();
        nodes.delete(e.id);
      }
    }
  }
  if (!retainInk) clearInk();
  if (clock && syncMusic(mainTrack())) stopSound(pg().id);
  clearTimeout(tickId);
  clock = null;
  idx = k;
  sel = [];
  waitingVideos = [];
  step = 0;
  render();
  const p = pg();
  steps = [
    ...new Set(
      p.items.filter((e) => !e.hidden && e.order > 0).map((e) => e.order),
    ),
  ].sort((a, b) => a - b);
  if (!steps.length) steps = [0];
  const slide = fronts.get(p.id);
  slide.getAnimations().forEach((a) => a.cancel());
  animate(slide, p.transition);
  reveal(0);
  const timer = timerHere();
  if (timer) newClock(timer);
  enterAudio();
  if (auto && timer) toggleClock();
  playbar();
  planAuto();
}
function advance(automatic = false, down = false) {
  if (!present) return navigate(idx + 1);
  const grouped = groupKeys();
  if (!automatic && !grouped && advanceMusic(down)) return;
  if (step < steps.length - 1) {
    reveal(1);
    const timer = timerHere();
    if (timer && !clock) newClock(timer);
    playbar();
    return;
  }
  if (waitingVideos.some(visibility)) {
    const e = waitingVideos.find(visibility);
    waitingVideos = waitingVideos.filter((v) => v !== e);
    playVideo(e);
    return;
  }
  if (
    (!grouped || automatic) &&
    timerHere() &&
    (!clock || clock.state === "ready" || clock.state === "running")
  ) {
    toggleClock();
    return;
  }
  nextPage();
}
function backStep() {
  if (!present) return navigate(idx - 1);
  if (step > 0) {
    reveal(-1);
    if (!timerHere() && clock) {
      clearTimeout(tickId);
      clock = null;
      if (syncMusic(mainTrack())) resetPlaylist(mainTrack());
    }
    playbar();
    return;
  }
  goShow(locate(idx - 1, -1));
}
act.prev = backStep;
act.next = () => advance();
function perform(e) {
  const item = find(e.target);
  switch (e.action) {
    case "jump":
      return goShow(indexOfPage(e.target));
    case "back":
      return trail.length ? goShow(trail.pop(), false) : backStep();
    case "toggle": {
      if (!item) return;
      const n = nodes.get(item.id);
      if (!n) return;
      const visible =
        n.style.display !== "none" && n.style.visibility !== "hidden";
      n.style.visibility = visible ? "hidden" : "visible";
      n.style.display = "";
      if (visible && item.type === "video") n.pause();
      if (item.type === "web") mountWeb(n);
      if (item.type === "timer") {
        if (visible) {
          clearTimeout(tickId);
          clock = null;
          if (syncMusic(mainTrack())) resetPlaylist(mainTrack());
        } else {
          placeTimerControls(n, item);
          newClock(item);
        }
        refreshGroupBoard();
        playbar();
      }
      return;
    }
    case "video":
      if (item?.type !== "video") return;
      return nodes.get(item.id).paused
        ? playVideo(item)
        : nodes.get(item.id).pause();
    case "music": {
      const t = D.tracks.find((t) => t.page === e.target);
      if (t) toggleMusic(t);
      return;
    }
    case "timer":
      return toggleClock();
    case "reset":
      return toggleClock(true);
    case "link":
      if (/^https?:\/\//i.test(e.link))
        window.open(e.link, "_blank", "noopener,noreferrer");
      return;
  }
}
shell.stage.addEventListener("click", (ev) => {
  if (!present || inkMode === "pen") return;
  // The normal button dispatcher handles the action. Never also run the
  // timer's own click action or advance the slide when pressing a control.
  if (ev.target.closest(".timer-controls, .timer-reset, #group-board")) {
    if (ev.detail) ev.target.closest("button")?.blur();
    return;
  }
  const e = find(ev.target.closest(".item")?.dataset.assetId);
  if (e?.type === "web") return;
  if (e?.action && e.action !== "none") return perform(e);
  if (e?.type === "timer") return toggleClock();
  if (e?.type === "video" && !e.background) {
    const v = nodes.get(e.id);
    if (v.controls) return;
    if (e.fill && !v.paused && e.startMode === "auto") return advance();
    return v.paused ? playVideo(e) : v.pause();
  }
  advance();
  planAuto();
});
function startShow(at = idx, loop = false) {
  endEdit();
  stopMedia();
  closeMenu();
  shell.toast.hidden = true;
  const start = locate(at, 1);
  if (start < 0 && locate(0, 1) < 0) return toast("请先取消至少一页的隐藏");
  sel = [];
  present = true;
  syncWebFocus();
  auto = repeat = loop;
  trail = [];
  timecodes.clear();
  document.body.classList.add("present");
  document.body.classList.remove("waiting");
  shell.stage.scrollTo(0, 0);
  document.documentElement
    .requestFullscreen?.()
    .catch(() => toast("当前为窗口放映，按 Esc 返回"));
  goShow(start < 0 ? locate(0, 1) : start, false, true);
}
function exitShow() {
  if (!present) return;
  stopMedia();
  silenced = false;
  auto = repeat = present = false;
  groupViews = new WeakMap();
  refreshGroupBoard();
  setShowTools(false);
  setInk("");
  clearInk();
  clearTimeout(jumpId);
  jumpCode = "";
  $("#jump").textContent = "";
  $("#shade").style.display = "none";
  document.body.classList.remove("present");
  fronts
    .get(pg().id)
    ?.getAnimations()
    .forEach((a) => a.cancel());
  for (const f of $$(".html-frame[data-keep]")) {
    f.remove();
    nodes.delete(f.dataset.assetId);
  }
  for (const n of nodes.values()) {
    n.style.visibility = "";
    n.getAnimations().forEach((a) => a.cancel());
    if (n.model.type === "html") {
      n.remove();
      nodes.delete(n.dataset.assetId);
    }
  }
  document.body.classList.toggle("waiting", viewer);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  render();
}
act.play = () => startShow(viewer ? 0 : idx);
act.playFirst = () => startShow(0);
act.loop = () => startShow(0, true);
act.exit = exitShow;
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && present) exitShow();
  else requestAnimationFrame(layout);
});
act.autoPlay = () => {
  auto = !auto;
  repeat = auto;
  if (auto) enterAudio(false);
  playbar();
  planAuto();
};
act.mute = () => {
  silenced = !silenced;
  for (const e of pg().items.filter((e) => e.type === "video"))
    nodes.get(e.id).muted = !!e.muted || silenced;
  for (const o of [...sounds.values(), ...fading]) o.el.muted = silenced;
  duck();
  playbar();
};
function blank(c) {
  setShowTools(false);
  const s = $("#shade");
  s.style.display =
    s.style.display === "block" && s.style.background === c ? "none" : "block";
  s.style.background = c;
}
act.black = () => blank("black");
act.white = () => blank("white");
$("#shade").onclick = () => ($("#shade").style.display = "none");
const showTools = $("#show-tools"),
  showToggle = $("#show-toggle");
showToggle.innerHTML = icon("more", 19);
function setShowTools(open) {
  clearTimeout(hintId);
  showToggle.classList.remove("hinted");
  showToggle.setAttribute("aria-expanded", String(open));
  showTools.hidden = !open;
  if (open) playbar();
}
showToggle.onclick = (ev) => {
  if (ev.detail) showToggle.blur();
  setShowTools(showTools.hidden);
};
// The transparent outside target also protects the slide from an accidental
// advance, drawing stroke or iframe click when dismissing the controls.
showTools.onclick = (ev) => {
  if (ev.target === showTools) setShowTools(false);
};
function playbar() {
  if (showTools.hidden) return;
  const k = timerHere();
  $("#playbar").innerHTML =
    `<div class="show-nav">${ib("prev", "left", "上一步")}${btn("overview", `${idx + 1} / ${D.pages.length}`, "grid", "目录")}${ib("next", "right", "下一步")}</div>` +
    showMusicControls() +
    (k
      ? btn("clock", "开始 / 暂停", "timer", "开始或暂停计时") +
        btn("reset", "重置计时", "rotate", "重置计时器") +
        btn("recordGroup", "记一组 G", "check", "记录本组并复位 (G)") +
        btn(
          "toggleGroups",
          groupBoard.hidden
            ? k.showGroups
              ? "分组记录"
              : "临时分组计时"
            : k.showGroups
              ? "收起记录"
              : "结束临时分组",
          "pages",
        )
      : "") +
    btn(
      "laser",
      "激光笔",
      "laser",
      "激光笔 L",
      inkMode === "laser" ? "on" : "",
    ) +
    btn("pen", "画笔", "pen", "画笔 P", inkMode === "pen" ? "on" : "") +
    (inkMode === "pen"
      ? `<div class="show-pen"><input aria-label="画笔颜色" type="color" id="pen-color" value="${penColor}">` +
        ib("erase", "delete", "清除批注") +
        btn("retain", retainInk ? "保留批注" : "翻页清除") +
        "</div>"
      : "") +
    btn(
      "mute",
      silenced ? "取消静音" : "静音",
      "mute",
      "切换静音 M",
      silenced ? "on" : "",
    ) +
    btn(
      "autoPlay",
      auto ? "停止轮播" : "轮播",
      "rotate",
      "切换轮播",
      auto ? "on" : "",
    ) +
    webControls() +
    btn("black", "黑屏", "blank", "黑屏 B") +
    btn("exit", "结束放映", "close");
  const c = $("#pen-color");
  if (c) c.oninput = () => (penColor = c.value);
}
act.refreshWeb = () => {
  for (const n of nodes.values()) {
    if (
      n.model.type === "html" ||
      (n.model.type === "web" && visibility(n.model))
    )
      reloadFrame(n);
  }
  setShowTools(false);
};
document.addEventListener("pointermove", (e) => {
  if (!present) return;
  if (showTools.hidden && !drawing && e.pointerType !== "touch") {
    showToggle.classList.add("hinted");
    clearTimeout(hintId);
    hintId = setTimeout(() => showToggle.classList.remove("hinted"), 1600);
  }
  if (inkMode === "laser")
    Object.assign($("#laser").style, {
      left: e.clientX + "px",
      top: e.clientY + "px",
    });
});
const ink = $("#ink"),
  ctx = ink.getContext("2d");
function resizeInk() {
  if (ink.width === innerWidth && ink.height === innerHeight) return;
  ink.width = innerWidth;
  ink.height = innerHeight;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
}
function clearInk() {
  ctx.clearRect(0, 0, ink.width, ink.height);
}
function setInk(m) {
  inkMode = m;
  drawing = false;
  ink.style.pointerEvents = m === "pen" ? "auto" : "none";
  $("#laser").style.display = m === "laser" ? "block" : "none";
  if (present) playbar();
}
act.pen = () => setInk(inkMode === "pen" ? "" : "pen");
act.laser = () => setInk(inkMode === "laser" ? "" : "laser");
act.erase = clearInk;
act.retain = () => {
  retainInk = !retainInk;
  playbar();
};
ink.onpointerdown = (ev) => {
  drawing = true;
  ink.setPointerCapture(ev.pointerId);
  ctx.beginPath();
  ctx.strokeStyle = penColor;
  ctx.moveTo(ev.clientX, ev.clientY);
};
ink.onpointermove = (ev) => {
  if (drawing) {
    ctx.lineTo(ev.clientX, ev.clientY);
    ctx.stroke();
  }
};
ink.onlostpointercapture = () => (drawing = false);
function showKeys(ev) {
  const k = ev.key.toLowerCase();
  if (
    ev.target.matches("#playbar input[type=range]") &&
    /^(arrow|home|end|page)/.test(k)
  )
    return false;
  if (
    (k === "enter" || k === " ") &&
    ev.target.closest(
      "#show-toggle, #playbar, .timer-controls, .timer-reset, #group-board button",
    )
  )
    return false;
  // A new or reset timer goes straight to the previous slide, not an
  // animation step. A running stopwatch may still read 00:00.
  if (k === "arrowup") {
    const timer = timerHere();
    if (timer) {
      if (ev.repeat) return true;
      setShowTools(false);
      if (auto) act.autoPlay();
      if (clock?.id === timer.id && clock.state !== "ready") act.reset();
      else goShow(locate(idx - 1, -1));
      return true;
    }
  }
  // A group timer explicitly reserves ↓, even on slides with playlists,
  // animations or a web page. → and the show menu still advance normally.
  if (k === "arrowdown" || k === "pagedown") {
    const timer = timerHere();
    // Closing a temporary results board must not hand a recorded ↓ to music.
    if (timer && (groupKeys(timer) || clock?.state === "recorded")) {
      if (!ev.repeat) stepGroup(timer);
      return true;
    }
  }
  if ((k === "arrowup" || k === "arrowdown") && activeWeb().length) {
    if (!ev.repeat) {
      if (k === "arrowup") goShow(locate(idx - 1, -1));
      else nextPage();
    }
    return true;
  }
  if (/^\d$/.test(k)) {
    jumpCode = (jumpCode + k).slice(-5);
    $("#jump").textContent = "跳至 " + jumpCode + " 页";
    clearTimeout(jumpId);
    jumpId = setTimeout(() => {
      jumpCode = "";
      $("#jump").textContent = "";
    }, 3000);
    return true;
  }
  if (k === "enter" && jumpCode) {
    goShow(+jumpCode - 1);
    jumpCode = "";
    $("#jump").textContent = "";
    return true;
  }
  if (k === "escape") {
    if (!showTools.hidden) setShowTools(false);
    else if (inkMode) setInk("");
    else exitShow();
    return true;
  }
  const name = {
    arrowright: "next",
    arrowdown: "next",
    pagedown: "next",
    " ": "next",
    enter: "next",
    arrowleft: "prev",
    arrowup: "prev",
    pageup: "prev",
    backspace: "prev",
    b: "black",
    w: "white",
    m: "mute",
    r: "reset",
    g: "recordGroup",
    l: "laser",
    p: "pen",
    e: "erase",
    home: "first",
    end: "last",
  }[k];
  if (name) {
    if (!ev.repeat) {
      if (name === "next")
        advance(false, k === "arrowdown" || k === "pagedown");
      else execute(name);
      planAuto();
    }
    return true;
  }
}
act.first = () => goShow(locate(0, 1));
act.last = () => goShow(locate(D.pages.length - 1, -1));
