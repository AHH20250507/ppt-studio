const $ = (q, r = document) => r.querySelector(q),
  $$ = (q, r = document) => Array.from(r.querySelectorAll(q));
const uid = () =>
  crypto.randomUUID?.() ||
  Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
const clone = (o) => structuredClone(o),
  clamp = (v, min, max) => Math.max(min, Math.min(max, v)),
  round = (v) => Math.round(v * 100) / 100;
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const plain = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const fmtDate = (d) => new Date(d).toLocaleString("zh-CN", { hour12: false });
const MB = (b) => (b / 1048576).toFixed(1) + " MB";
const icons = {
  alignl: "M4 3v18M8 6h12v4H8zM8 14h7v4H8z",
  alignr: "M20 3v18M4 6h12v4H4zM9 14h7v4H9z",
  aligncx: "M12 2v3m0 5v4m0 5v3M3 5h18v5H3zM7 14h10v5H7z",
  alignt: "M3 4h18M6 8h4v12H6zM14 8h4v7h-4z",
  alignb: "M3 20h18M6 4h4v12H6zM14 9h4v7h-4z",
  aligncy: "M2 12h3m5 0h4m5 0h3M5 3h5v18H5zM14 7h5v10h-5z",
  aligndx: "M3 3v18M21 3v18M7 6h3v12H7zM14 6h3v12h-3z",
  aligndy: "M3 3h18M3 21h18M6 7h12v3H6zM6 14h12v3H6z",
  pages: "M3 4h18v16H3z M9 4v16",
  panel: "M3 4h18v16H3z M15 4v16",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  undo: "M9 4 3 10l6 6 M3 10h11q7 0 7 9",
  redo: "M15 4l6 6-6 6 M21 10H10q-7 0-7 9",
  photo: "M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M15 8h.1",
  text: "M4 7V4h16v3 M12 4v16m-4 0h8",
  shape: "M3 4h12v11H3z M21 15a6 6 0 1 1-12 0 6 6 0 0 1 12 0",
  video: "M3 5h12v14H3z M15 10l6-4v12l-6-4",
  timer:
    "M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M9 2h6m-3 0v4m6 2 2-2m-8 4v4l3 2",
  note: "M9 17V5l11-2v13M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  web: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2c-5 5-5 15 0 20 5-5 5-15 0-20",
  external:
    "M14 4h6v6M20 4l-10 10M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5",
  html: "M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16",
  more: "M5 12h.1m6.9 0h.1m6.9 0h.1",
  play: "M6 4v16l14-8z",
  pause: "M7 5v14M17 5v14",
  stop: "M5 5h14v14H5z",
  skipBack: "M19 5v14L8 12zM5 5v14",
  skipNext: "M5 5v14l11-7zM19 5v14",
  grip: "M8 5h.1M16 5h.1M8 12h.1M16 12h.1M8 19h.1M16 19h.1",
  down: "M6 9l6 6 6-6",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  plus: "M12 4v16M4 12h16",
  minus: "M4 12h16",
  close: "M5 5l14 14M5 19 19 5",
  copy: "M8 8h12v13H8zM4 16H3V3h12v1",
  export: "M4 15v5h16v-5 M12 3v12 M7 10l5 5 5-5",
  folder: "M2 6h8l2 2h10v12H2z M2 6V4h7l2 2",
  delete: "M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7",
  layers: "M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5",
  lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3M12 14v3",
  unlock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0M12 14v3",
  eye: "M2 12q10-15 20 0-10 15-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  hide: "M3 3l18 18M9 6q7-3 13 6l-3 4M5 8l-3 4q6 9 14 6",
  laser: "M4 20l9-9m2-3 1-5m2 7 4-1m-4 4 3 3M12 6 9 3",
  mute: "M12 4L6 9H3v6h3l6 5z M16 10l5 5m0-5-5 5",
  blank: "M3 5h18v14H3z M8 12h8",
  rotate: "M4 10a8 8 0 1 1 1 7 M4 4v6h6",
  check: "M3 12l6 6L21 5",
  fit: "M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6",
  save: "M3 3h14l4 4v14H3z M8 3v6h8V3 M8 21v-7h8v7",
  tool: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4M9 16v4",
  pen: "M3 21l1-5L17 3l4 4L8 20zM14 6l4 4",
  pdf: "M5 2h9l5 5v5M14 2v6h5M5 12V2M3 21v-6h2a1.5 1.5 0 0 1 0 3H3M10 21v-6h1a3 3 0 0 1 0 6zM18 21v-6h3m-3 3h2",
  file: "M5 2h9l5 5v15H5zM14 2v6h5M9 13h6M9 17h6",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2M12 17h.1",
};
function icon(name, size = 17) {
  return icons[name]
    ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="${name === "play" ? "currentColor" : "none"}" stroke="currentColor" stroke-width="${name === "more" || name === "grip" ? 3.2 : 1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`
    : "";
}
const act = {};
function btn(cmd, label, ico = "", title = label, cls = "", attr = "") {
  return `<button type="button" data-do="${cmd}" title="${esc(title)}" aria-label="${esc(title)}" class="${cls}" ${attr}>${icon(ico)}${label ? `<span>${esc(label)}</span>` : ""}</button>`;
}
const ib = (cmd, ico, title, attr = "") =>
  btn(cmd, "", ico, title, "square", attr);
const sep = '<i class="sep"></i>',
  chev = icon("down", 13);
const shell = {
  top: $("#top"),
  rail: $("#page-rail"),
  stage: $("#stage"),
  surface: $("#surface"),
  container: $("#presentation-container"),
  handles: $("#handles"),
  panel: $("#inspector"),
  menu: $("#menu"),
  modal: $("#modal"),
  toast: $("#toast"),
};
const TYPES = {
  text: "文字",
  image: "图片",
  video: "视频",
  html: "HTML",
  web: "在线网页",
  timer: "计时器",
  shape: "形状",
};
const typeIcon = {
  image: "photo",
  text: "text",
  shape: "shape",
  timer: "timer",
  html: "html",
  web: "web",
  video: "video",
};
const page = () => ({ id: uid(), name: "", items: [], bg: "#ffffff", secs: 8 });
const UNTITLED = "未命名演示";
const WIDE = { w: 1600, h: 900 };
const project = (name = UNTITLED) => ({
  id: uid(),
  name,
  format: 2,
  ...WIDE,
  pages: [page()],
  tracks: [],
  transition: "none",
  delay: 8,
});
let D = project(),
  idx = 0,
  sel = [],
  present = false,
  viewer = false,
  standalone = false,
  zoom = 1,
  ratio = 1,
  editing = "",
  playingFrame = "",
  brush = null,
  clipboard = null,
  drag = null;
const pg = () => D.pages[idx],
  selected = () => pg().items.filter((e) => sel.includes(e.id)),
  current = () => selected().at(-1),
  find = (id) => pg().items.find((x) => x.id === id),
  indexOfPage = (id) => D.pages.findIndex((s) => s.id === id);
const pageTitle = (p, i = D.pages.indexOf(p)) => p.name || `第 ${i + 1} 页`;
const titleOf = (e) =>
  e.label ||
  (e.type === "timer"
    ? e.up
      ? "正计时"
      : "倒计时"
    : e.type === "text"
      ? e.text?.trim().slice(0, 40)
      : "") ||
  TYPES[e.type];
const newItem = (type, props = {}) => ({
  id: uid(),
  type,
  x: D.w / 2,
  y: D.h / 2,
  w: 400,
  h: 240,
  rot: 0,
  alpha: 100,
  ...props,
});
const frameBox = (e, doc = D) =>
  e.fill ? { x: doc.w / 2, y: doc.h / 2, w: doc.w, h: doc.h } : e;
const mainTrack = () => D.tracks.find((t) => t.page === pg().id);
let toastId;
function toast(message, ms = 2700) {
  const t = shell.toast;
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toastId);
  toastId = setTimeout(() => (t.hidden = true), ms);
}
function status(s, k = "") {
  if (document.body.classList.contains("boot")) $("#loading").textContent = s;
  const t = $("#project-status");
  t.textContent = s;
  t.className = k;
  t.title = k === "error" ? "点击导出项目副本" : s;
  t.onclick = k === "error" ? () => execute("saveAs") : null;
}
function report(err) {
  if (err?.name === "AbortError") return;
  console.error(err);
  const msg = err?.message || "操作失败，请重试";
  if (shell.modal.open) {
    let note = $(".warning", shell.modal);
    if (!note) {
      note = document.createElement("p");
      note.className = "warning";
      $(".content", shell.modal).append(note);
    }
    note.textContent = msg;
    note.scrollIntoView({ block: "nearest" });
  } else toast(msg, 6000);
}
function execute(a, el, ev) {
  try {
    Promise.resolve(act[a]?.(el, ev)).catch(report);
  } catch (err) {
    report(err);
  }
}
function pop(anchor, rows, xy) {
  const m = shell.menu;
  m.innerHTML = rows
    .filter(Boolean)
    .map((row) =>
      row === "-"
        ? "<hr>"
        : btn(row[0], row[1], row[2], row[1], row[3] || "", row[4] || ""),
    )
    .join("");
  m.hidden = false;
  const r = anchor?.getBoundingClientRect();
  m.style.left =
    clamp(xy?.x ?? r.left, 6, innerWidth - m.offsetWidth - 6) + "px";
  m.style.top =
    clamp(xy?.y ?? r.bottom + 6, 6, innerHeight - m.offsetHeight - 6) + "px";
}
const closeMenu = () => (shell.menu.hidden = true);
function dialog(title, body, ok = "", done = null, wide = false) {
  closeMenu();
  const m = shell.modal;
  m.className = wide ? "wide" : "";
  m.innerHTML = `<form><div class="dialoghead"><h2>${esc(title)}</h2>${ib("close", "close", "关闭")}</div><div class="content">${body}</div>${ok ? `<div class="actions">${btn("close", "取消")}<button class="primary" type="submit">${esc(ok)}</button></div>` : ""}</form>`;
  m.querySelector("form").onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    if (!ok || !f.reportValidity()) return;
    const b = $("button[type=submit]", f);
    b.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(f));
      if ((await done(data, f)) !== false && f.isConnected) m.close();
    } catch (e) {
      report(e);
    } finally {
      b.disabled = false;
    }
  };
  if (!m.open) m.showModal();
  const first = $("[autofocus]", m);
  if (first) {
    first.focus();
    first.select?.();
  }
}
act.close = () => shell.modal.close();
function ask(title, value, fn, label = "确定") {
  dialog(
    title,
    `<input required autofocus name="val" maxlength="96" value="${esc(value)}">`,
    label,
    (d) => (d.val.trim() ? fn(d.val.trim()) : false),
  );
}
function confirmAction(title, body, fn, ok = "确定") {
  dialog(title, `<p>${esc(body)}</p>`, ok, fn);
}
function opts(entries, value) {
  return Object.entries(entries)
    .map(
      ([k, v]) =>
        `<option value="${esc(k)}" ${String(value) === k ? "selected" : ""}>${esc(v)}</option>`,
    )
    .join("");
}
const pair = (...xs) => `<div class="pair">${xs.join("")}</div>`;
const folded = new Set(["web-layout", "web-animation"]);
function section(name, content, key = name) {
  if (!name) return `<section>${content}</section>`;
  return `<section class="${folded.has(key) ? "folded" : ""}"><button type="button" data-do="fold" data-section="${esc(key)}" class="section-title" aria-expanded="${!folded.has(key)}">${esc(name)}${chev}</button>${content}</section>`;
}
act.fold = (el) => {
  const off = el.parentNode.classList.toggle("folded");
  if (off) folded.add(el.dataset.section);
  else folded.delete(el.dataset.section);
  el.setAttribute("aria-expanded", !off);
};
function routeClick(ev) {
  const el = ev.target.closest("[data-do]");
  if (!el || el.disabled) return;
  ev.preventDefault();
  if (el.closest("#menu")) closeMenu();
  execute(el.dataset.do, el, ev);
}
document.addEventListener("click", routeClick);
document.addEventListener(
  "pointerdown",
  (e) => {
    if (!shell.menu.contains(e.target)) closeMenu();
  },
  true,
);
