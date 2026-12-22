const sounds = new Map(),
  fading = new Set(),
  timecodes = new Map();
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
  barId,
  jumpCode = "",
  jumpId,
  inkMode = "",
  drawing = false,
  retainInk = false,
  penColor = "#ff453a";
const videoNodes = () =>
  [...nodes.values()].filter((n) => n.tagName === "VIDEO");
function volume(o) {
  return silenced
    ? 0
    : (o.track.volume / 100) *
        (o.track.duck && videoNodes().some((v) => !v.paused && !v.muted)
          ? 0.2
          : 1);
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
function stopSound(key, gradual = false) {
  const o = sounds.get(key);
  if (!o) return;
  sounds.delete(key);
  if (gradual) fadeSound(o, true);
  else {
    clearInterval(o.fader);
    o.el.pause();
  }
}
function playSound(t) {
  if (!t || !media.has(t.asset)) return;
  let o = sounds.get(t.page);
  if (!o) {
    const el = new Audio(url(t.asset));
    el.volume = t.fade ? 0 : clamp(t.volume / 100, 0, 1);
    el.loop = t.loop;
    el.currentTime = t.offset || 0;
    o = { el, track: t };
    sounds.set(t.page, o);
  }
  o.el.play().catch((e) => {
    if (e.name !== "AbortError") toast("音乐未能播放，请点击音乐控制重试");
  });
  fadeSound(o);
}
const syncMusic = (t) =>
  t &&
  (t.sync ??
    (t.scope === "page" &&
      pg().items.some((e) => e.type === "timer" && !e.hidden)));
function enterAudio() {
  const list = D.tracks.filter(
    (t) =>
      t.scope === "global" ||
      t.page === pg().id ||
      (t.scope === "range" &&
        idx >= indexOfPage(t.page) &&
        idx <= indexOfPage(t.to)),
  );
  for (const k of sounds.keys())
    if (!list.some((t) => t.page === k)) stopSound(k, true);
  for (const t of list)
    if (!sounds.has(t.page) && !(t.page === pg().id && syncMusic(t)))
      playSound(t);
}
function stopMedia() {
  for (const key of sounds.keys()) stopSound(key);
  for (const o of fading) {
    clearInterval(o.fader);
    o.el.pause();
  }
  fading.clear();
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
    n.currentTime < (e.start || 0) ||
    (e.end && n.currentTime >= e.end)
  )
    n.currentTime = e.start || 0;
  n.play().catch((err) => {
    if (err.name !== "AbortError") toast("请检查视频格式，或点击视频再次播放");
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
  n.dataset.timerState = clock.state;
  n.classList.toggle("warn", !!e.warn && !e.up && s <= 10 && s > 0);
  n.classList.toggle(
    "pulse-clock",
    !!e.warn && !e.up && s <= 3 && s > 0 && clock.state === "running",
  );
  if (clock.state === "running") {
    if (!e.up && left <= 0) {
      clock.state = "done";
      clock.value = e.seconds * 1000;
      n.dataset.timerState = "done";
      if (syncMusic(mainTrack())) stopSound(pg().id, true);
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
  if (!clock || clock.id !== e.id || clock.state === "done") newClock(e);
  const t = mainTrack();
  clearTimeout(tickId);
  if (reset) {
    newClock(e);
    if (syncMusic(t)) stopSound(t.page);
    return;
  }
  if (clock.state === "running") {
    clock.value = elapsed();
    clock.state = "paused";
    if (syncMusic(t)) sounds.get(t.page)?.el.pause();
  } else {
    clock.start = performance.now();
    clock.state = "running";
    if (syncMusic(t)) playSound(t);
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
    if (enter) {
      const a = animate(n, e.anim, e.duration, e.delay);
      if (a && out)
        a.onfinish = () => {
          n.style.visibility = "hidden";
          if (e.type === "video") n.pause();
        };
    }
    if (e.type === "video") {
      if (!vis) n.pause();
      else if (!dir || old === "hidden") enterVideo(e);
    }
  }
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
      if (shell.modal.open) return planAuto(500);
      if (timerHere()?.up && clock?.state === "running") return nextPage();
      if (
        videoNodes().some((v) => !v.paused && !v.loop) ||
        (clock?.state === "running" && !timerHere()?.up)
      )
        return planAuto(500);
      advance();
      if (auto) planAuto();
    },
    ms ?? (pg().secs || 8) * 1000,
  );
}
function goShow(k, remember = true) {
  if (k < 0 || k >= D.pages.length) return;
  if (remember && idx !== k) {
    trail.push(idx);
    if (trail.length > 200) trail.shift();
  }
  const old = pg();
  for (const e of old.items) {
    const n = nodes.get(e.id);
    if (!n) continue;
    if (e.type === "video") {
      if (e.resume) timecodes.set(e.id, n.currentTime);
      n.pause();
    }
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
function advance() {
  if (!present) return navigate(idx + 1);
  if (step < steps.length - 1) {
    reveal(1);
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
      if (syncMusic(mainTrack())) stopSound(pg().id);
    }
    playbar();
    return;
  }
  goShow(locate(idx - 1, -1));
}
act.prev = backStep;
act.next = advance;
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
      if (item.type === "timer") {
        if (visible) {
          clearTimeout(tickId);
          clock = null;
          if (syncMusic(mainTrack())) stopSound(pg().id);
        } else newClock(item);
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
      if (!t) return;
      const a = sounds.get(t.page)?.el;
      return a && !a.paused ? a.pause() : playSound(t);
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
  const e = find(ev.target.closest(".item")?.dataset.assetId);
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
  auto = repeat = loop;
  trail = [];
  timecodes.clear();
  document.body.classList.add("present");
  document.body.classList.remove("waiting");
  shell.stage.scrollTo(0, 0);
  document.documentElement
    .requestFullscreen?.()
    .catch(() => toast("当前为窗口放映，按 Esc 返回"));
  goShow(start < 0 ? locate(0, 1) : start, false);
  showBar(1400);
}
function exitShow() {
  if (!present) return;
  stopMedia();
  silenced = false;
  auto = repeat = present = false;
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
  for (const f of $$("iframe[data-keep]")) {
    f.remove();
    nodes.delete(f.dataset.assetId);
  }
  for (const n of nodes.values()) {
    n.style.visibility = "";
    n.getAnimations().forEach((a) => a.cancel());
    if (n.tagName === "IFRAME") n.remove();
  }
  nodes.forEach((n, id) => {
    if (n.tagName === "IFRAME") nodes.delete(id);
  });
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
  const s = $("#shade");
  s.style.display =
    s.style.display === "block" && s.style.background === c ? "none" : "block";
  s.style.background = c;
}
act.black = () => blank("black");
act.white = () => blank("white");
$("#shade").onclick = () => ($("#shade").style.display = "none");
function playbar() {
  const k = timerHere();
  $("#playbar").innerHTML =
    ib("prev", "left", "上一步") +
    btn("overview", `${idx + 1} / ${D.pages.length}`, "grid", "目录") +
    ib("next", "right", "下一步") +
    sep +
    (k
      ? ib("clock", "timer", "开始或暂停计时") +
        ib("reset", "rotate", "重置计时器")
      : "") +
    btn("laser", "激光笔", "", "激光笔 L", inkMode === "laser" ? "on" : "") +
    btn("pen", "画笔", "pen", "画笔 P", inkMode === "pen" ? "on" : "") +
    (inkMode === "pen"
      ? `<input aria-label="画笔颜色" type="color" id="pen-color" value="${penColor}">` +
        ib("erase", "delete", "清除批注") +
        btn("retain", retainInk ? "保留批注" : "翻页清除")
      : "") +
    btn("mute", silenced ? "取消静音" : "静音") +
    (pg().items.some((e) => e.type === "html")
      ? ib("refreshWeb", "rotate", "重新加载互动网页")
      : "") +
    btn("black", "黑屏") +
    btn("autoPlay", auto ? "停止轮播" : "轮播") +
    ib("exit", "close", "结束放映");
  const c = $("#pen-color");
  if (c) c.oninput = () => (penColor = c.value);
}
act.refreshWeb = () => {
  for (const n of nodes.values())
    if (n.tagName === "IFRAME") n.srcdoc = n.srcdoc;
};
$("#bar-edge").onpointerdown = () => showBar();
function showBar(ms = 2100) {
  if (!present) return;
  $("#playbar").classList.add("visible");
  clearTimeout(barId);
  barId = setTimeout(() => $("#playbar").classList.remove("visible"), ms);
}
document.addEventListener("mousemove", (e) => {
  if (!present) return;
  if (e.clientY > innerHeight - 90) showBar();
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
    if (inkMode) setInk("");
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
    l: "laser",
    p: "pen",
    e: "erase",
    home: "first",
    end: "last",
  }[k];
  if (name) {
    if (!ev.repeat) {
      execute(name);
      planAuto();
    }
    return true;
  }
}
act.first = () => goShow(locate(0, 1));
act.last = () => goShow(locate(D.pages.length - 1, -1));
