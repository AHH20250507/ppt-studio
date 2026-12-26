const nodes = new Map(),
  fronts = new Map(),
  vids = new Map();
let listMode = false,
  thumbClock = 0,
  activePage = "";
const legacyBg =
  "radial-gradient(circle at 8% 9%,#56aeff29,transparent 30%),radial-gradient(circle at 92% 88%,#b478ff1f,transparent 28%),linear-gradient(135deg,#fbfcff,#eef3fa)";
const hex = (c) => {
  const x = document.createElement("canvas").getContext("2d");
  x.fillStyle = "#18213a";
  if (c) x.fillStyle = c;
  return x.fillStyle;
};
const textCtx = document.createElement("canvas").getContext("2d");
function font(e) {
  return `${e.italic ? "italic " : ""}${e.weight || 400} ${e.size}px ${e.family || "system-ui"}`;
}
function fitText(e) {
  textCtx.font = font(e);
  textCtx.letterSpacing = (e.spacing || 0) + "px";
  const lines = (e.text || " ").split("\n");
  if (e.auto)
    e.w = Math.max(
      36,
      ...lines.map((t) => Math.ceil(textCtx.measureText(t).width) + 22),
    );
  let count = 0;
  for (const line of lines) {
    let width = 0;
    count++;
    if (e.auto) continue;
    for (const c of line) {
      const w = textCtx.measureText(c).width;
      if (width + w > e.w - 18 && width) {
        count++;
        width = 0;
      }
      width += w;
    }
  }
  e.h = Math.max(20, Math.ceil(e.size * (e.line || 1.25) * count) + 16);
}
function lightColor(color) {
  const rgb = parseInt(hex(color).slice(1), 16);
  return (
    (rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114 > 150
  );
}
function timerColor(p) {
  let light = p.bg === "legacy" || lightColor(p.bg);
  const base = p.items
    .filter(
      (x) =>
        !x.hidden &&
        (x.fill ||
          (Math.abs(x.x - D.w / 2) < x.w / 2 &&
            Math.abs(x.y - D.h / 2) < x.h / 2)),
    )
    .at(-1);
  if (base?.type === "image") {
    const img = nodes.get(base.id);
    light = false;
    if (img?.naturalWidth)
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 1;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, -1, -1, 3, 3);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        light = r * 0.299 + g * 0.587 + b * 0.114 > 150;
      } catch {}
  } else if (base?.type === "video" || base?.type === "html") light = false;
  else if (base?.type === "shape") light = lightColor(base.color);
  return light ? "#182233" : "#ffffff";
}
function timerProps(up = false, seconds = 300, size = 165) {
  return {
    up,
    seconds,
    size,
    color: timerColor(pg()),
    shadow: "soft",
    stroke: true,
    w: size * (up || seconds < 3600 ? 2.95 : seconds >= 360000 ? 5.4 : 4.7),
    h: size * 1.05,
  };
}
function clockText(seconds) {
  const n = Math.max(0, Math.floor(seconds));
  const digits = [Math.floor(n / 60) % 60, n % 60];
  if (n >= 3600) digits.unshift(Math.floor(n / 3600));
  return digits.map((v) => String(v).padStart(2, "0")).join(":");
}
function setDigits(span, txt) {
  if (span.textContent === txt) return;
  const groups = txt.split(":");
  if (span.childNodes.length !== groups.length * 2 - 1) {
    span.replaceChildren();
    groups.forEach((g, i) => {
      if (i) {
        const colon = document.createElement("span");
        colon.className = "colon";
        colon.textContent = ":";
        span.append(colon);
      }
      span.append(document.createTextNode(g));
    });
  } else
    groups.forEach((g, i) => {
      const t = span.childNodes[2 * i];
      if (t.data !== g) t.data = g;
    });
}
function shadow(kind, text = false) {
  return kind === "strong"
    ? text
      ? "0 2px 5px #0008"
      : "0 8px 24px #10203c40"
    : kind === "soft"
      ? text
        ? "0 1px 3px #07152952"
        : "0 4px 14px #19295121"
      : "none";
}
// Keep a fine edge instead of enlarging the halo along with the digits.
// Use 1px in thumbnails and the settings preview, outside the live slide.
function timerInk({ color, shadow, stroke }) {
  const px = "var(--clock-px, 1px)";
  return {
    color,
    textShadow:
      shadow === "strong"
        ? `0 calc(2 * ${px}) calc(3 * ${px}) #0008`
        : shadow === "soft"
          ? `0 ${px} ${px} #07152930`
          : "none",
    webkitTextStroke: stroke
      ? `${px} ${lightColor(color) ? "#09172c60" : "#ffffff30"}`
      : "0 transparent",
  };
}
function background(p) {
  return p.bg === "legacy"
    ? legacyBg
    : p.gradient
      ? `linear-gradient(${p.angle ?? 135}deg,${p.bg},${p.gradient})`
      : hex(p.bg || "#ffffff");
}
function styleNode(n, e, doc = D, mini = false) {
  const { x, y, w, h } = frameBox(e, doc);
  const t = e.type;
  n.className =
    "item " +
    {
      image: e.fill ? "fullscreen-cover" : "custom-img",
      video: e.fill ? "fullscreen-video" : "custom-video",
      web: "web-frame",
      html: e.fill ? "html-frame fullscreen-html" : "html-frame custom-html",
      text: "custom-text",
      timer: "countdown-timer custom-text",
      shape: "shape",
    }[t];
  const s = n.style;
  Object.assign(s, {
    width: w + "px",
    height: h + "px",
    left: x - w / 2 + "px",
    top: y - h / 2 + "px",
    transform: !e.fill && e.rot ? `rotate(${e.rot}deg)` : "none",
    opacity: (e.alpha ?? 100) / 100,
    borderRadius: (e.fill ? 0 : e.radius || 0) + "px",
    boxShadow:
      e.fill || t === "text" || t === "timer" ? "none" : shadow(e.shadow),
    display: e.hidden ? "none" : "",
    objectFit: e.fill === "stretch" ? "fill" : e.fill || e.fit || "contain",
    objectPosition: `${e.focusX ?? 50}% ${e.focusY ?? 50}%`,
  });
  if (t === "text") {
    Object.assign(s, {
      font: font(e),
      lineHeight: e.line || 1.25,
      whiteSpace: e.auto ? "pre" : "pre-wrap",
      color: e.color,
      letterSpacing: (e.spacing || 0) + "px",
      textDecoration: e.underline ? "underline" : "none",
      textAlign: e.align || "left",
      textShadow: shadow(e.shadow, true),
      webkitTextStroke: `${e.outline || 0}px ${e.outlineColor || "#172234"}`,
      backgroundColor: e.back
        ? hex(e.back) +
          Math.round((e.backAlpha ?? 100) * 2.55)
            .toString(16)
            .padStart(2, "0")
        : "transparent",
    });
    if ((mini || editing !== e.id) && n.textContent !== e.text)
      n.textContent = e.text;
  } else if (t === "timer") {
    const span =
      n.firstElementChild || n.appendChild(document.createElement("span"));
    span.className = "countdown-display";
    span.style.fontSize = "";
    setDigits(span, clockText(e.up ? 0 : e.seconds));
    if (!mini) {
      if (present) placeTimerControls(n, e);
      else $(".timer-reset, .timer-controls", n)?.remove();
    }
    s.fontSize = e.size + "px";
    Object.assign(s, timerInk(e));
  } else if (t === "shape") {
    const path = {
      circle: "ellipse(50% 50% at 50% 50%)",
      arrow: "polygon(0 35%,68% 35%,68% 0,100% 50%,68% 100%,68% 65%,0 65%)",
    };
    Object.assign(s, {
      backgroundColor: e.color,
      clipPath: e.kind === "circle" ? "none" : path[e.kind] || "none",
      border: `${e.border || 0}px solid ${e.borderColor || "#202b41"}`,
    });
    if (e.kind === "circle") s.borderRadius = "50%";
  }
  if (e.crop) s.clipPath = `inset(${e.crop.map((v) => v + "%").join(" ")})`;
  else if (t !== "shape") s.clipPath = "none";
  if (mini) return;
  n.dataset.tx = round(e.x - doc.w / 2);
  n.dataset.ty = round(e.y - doc.h / 2);
  n.dataset.assetId = e.id;
  if (t === "video") {
    n.controls = present ? !!e.controls : false;
    n.muted = !!e.muted || silenced;
    n.volume = (e.volume ?? 100) / 100;
    n.playsInline = true;
    n.loop = !!e.loop;
    if (e.poster) n.poster = url(e.poster);
    else n.removeAttribute("poster");
  }
  if (t === "html" || t === "video")
    n.classList.toggle("interacting", playingFrame === e.id || present);
  if (t === "image" || t === "video" || t === "html")
    n.classList.toggle("missing", !media.has(e.asset));
  if (present && e.action) n.classList.add("actionable");
}
function liveNode(e) {
  let n = nodes.get(e.id);
  const key = e.type === "web" ? String(e.href || "") : String(e.asset || "");
  if (n && n.dataset.key !== key) {
    n.remove();
    nodes.delete(e.id);
    n = null;
  }
  if (n) {
    n.model = e;
    return n;
  }
  n = document.createElement({ video: "video", image: "img" }[e.type] || "div");
  nodes.set(e.id, n);
  n.model = e;
  n.dataset.key = key;
  n.draggable = false;
  if (e.type === "image") {
    n.alt = e.label || "图片";
    if (url(e.asset)) n.src = url(e.asset);
  }
  if (e.type === "video") {
    n.preload = "metadata";
    if (url(e.asset)) n.src = url(e.asset);
    n.onplay = duck;
    n.onpause = duck;
    n.onvolumechange = duck;
    n.onended = () => videoEnd(n.model, n);
    n.ontimeupdate = () => {
      const e = n.model;
      if (e.end > 0 && n.currentTime >= e.end && !n.paused) {
        if (e.loop) n.currentTime = e.start || 0;
        else {
          n.pause();
          videoEnd(e, n);
        }
      }
    };
  }
  if (e.type === "html") {
    // Keep placement, animation and the editing shield at slide coordinates.
    // Only the inner browsing context scales, just like an online page.
    const frame = document.createElement("iframe");
    frame.title = titleOf(e);
    frame.setAttribute(
      "sandbox",
      "allow-scripts allow-forms allow-modals allow-pointer-lock",
    );
    frame.setAttribute("allow", "fullscreen; autoplay");
    n.append(frame);
    const b = media.get(e.asset);
    if (b)
      b.text().then((s) => {
        if (frame.isConnected) frame.srcdoc = s;
      });
  }
  return n;
}
function placeShield(n, hit) {
  hit.style.cssText = n.style.cssText;
  hit.style.zIndex = +n.style.zIndex + 1;
  hit.style.boxShadow = "none";
}
function paint() {
  $("#empty-canvas").hidden =
    present ||
    viewer ||
    D.pages.length !== 1 ||
    pg().items.length > 0 ||
    pg().bg !== "#ffffff" ||
    !!pg().gradient ||
    !!mainTrack() ||
    !!pg().name;
  $$(".frame-shield", shell.container).forEach((n) => n.remove());
  const slide = fronts.get(pg().id);
  if (!slide) return;
  slide.style.background = background(pg());
  const keep = new Set(pg().items.map((e) => e.id));
  for (const [id, n] of nodes) {
    if (!keep.has(id)) {
      n.remove();
      nodes.delete(id);
    }
  }
  pg().items.forEach((e, k) => {
    const n = liveNode(e);
    if (!n.isConnected) slide.append(n);
    styleNode(n, e);
    n.style.zIndex = k * 2 + 1;
    if (!present) {
      n.style.visibility = "";
      delete n.dataset.timerState;
    }
    if (e.type === "web" && !present) mountWeb(n);
    if (e.type === "html" && !present && playingFrame !== e.id) {
      const hit = document.createElement("div");
      hit.className = "item frame-shield";
      hit.dataset.assetId = e.id;
      slide.append(hit);
      placeShield(n, hit);
    }
  });
  drawHandles();
  if (!present) refreshGroupBoard();
}
function syncPages() {
  const p = pg(),
    c = shell.container;
  if (p.id !== activePage) {
    for (const n of nodes.values()) {
      if (n.tagName === "VIDEO") n.pause();
      if (!n.dataset.keep) n.remove();
    }
    nodes.clear();
    activePage = p.id;
  }
  const ids = new Set(D.pages.map((s) => s.id));
  for (const [id, n] of fronts)
    if (!ids.has(id)) {
      n.remove();
      fronts.delete(id);
    }
  D.pages.forEach((s, i) => {
    let el = fronts.get(s.id);
    if (!el) {
      el = document.createElement("div");
      el.className = "slide";
      fronts.set(s.id, el);
    }
    if (c.children[i] !== el) c.insertBefore(el, c.children[i] || null);
    el.classList.toggle("active", i === idx);
    el.dataset.pageName = pageTitle(s, i);
    el.dataset.id = s.id;
    if (i === idx)
      for (const f of $$(".html-frame[data-keep]", el))
        nodes.set(f.dataset.assetId, f);
  });
}
function layout() {
  const { surface, stage } = shell;
  surface.classList.toggle("safe", !!D.safe);
  const pad = present ? 0 : innerWidth < 850 ? 16 : 34;
  ratio =
    Math.max(
      0.025,
      Math.min(
        (stage.clientWidth - 2 * pad) / D.w,
        (stage.clientHeight - 2 * pad) / D.h,
      ),
    ) * (present ? 1 : zoom);
  const free = present && D.free,
    sw = free ? stage.clientWidth : D.w * ratio,
    sh = free ? stage.clientHeight : D.h * ratio;
  Object.assign(surface.style, {
    width: sw + "px",
    height: sh + "px",
    left: Math.max(0, (stage.clientWidth - sw) / 2) + "px",
    top: Math.max(0, (stage.clientHeight - sh) / 2) + "px",
  });
  const sx = sw / D.w,
    sy = sh / D.h,
    scale = Math.max(sx, sy),
    css = shell.container.style;
  Object.assign(css, {
    width: D.w + "px",
    height: D.h + "px",
    transform: `scale(${sx},${sy})`,
  });
  // Keep the slide's logical coordinates. Only the web viewport needs to
  // rerasterize; the browser already accounts for the display's pixel ratio.
  css.setProperty("--web-scale", clamp(scale, present ? 0.5 : 1, 4));
  css.setProperty(
    "--clock-px",
    1 / Math.max(1, scale * devicePixelRatio) + "px",
  );
  if ($("#zoom-label"))
    $("#zoom-label").textContent =
      zoom === 1 ? "适应窗口" : Math.round(100 * zoom) + "%";
  drawHandles();
  placeGroupBoard();
  if (present) {
    resizeInk();
    for (const n of nodes.values())
      if (n.model.type === "timer") placeTimerControls(n, n.model);
  }
}
function bounds(items) {
  const boxes = items.map((e) => frameBox(e));
  const left = Math.min(...boxes.map((b) => b.x - b.w / 2)),
    right = Math.max(...boxes.map((b) => b.x + b.w / 2)),
    top = Math.min(...boxes.map((b) => b.y - b.h / 2)),
    bottom = Math.max(...boxes.map((b) => b.y + b.h / 2));
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    w: right - left,
    h: bottom - top,
  };
}
function drawHandles() {
  const root = shell.handles;
  root.replaceChildren();
  const a = selected();
  videoPreview(!present && !viewer && a.length === 1 ? a[0] : null);
  if (present || !a.length || editing) return;
  const b = bounds(a);
  const box = document.createElement("div");
  box.className = "selectbox";
  Object.assign(box.style, {
    left: (b.x - b.w / 2) * ratio + "px",
    top: (b.y - b.h / 2) * ratio + "px",
    width: b.w * ratio + "px",
    height: b.h * ratio + "px",
    transform: `rotate(${a.length === 1 && !a[0].fill ? a[0].rot : 0}deg)`,
  });
  if (!a.some((e) => e.lock || e.fill) && !playingFrame) {
    box.innerHTML =
      ["nw", "n", "ne", "e", "se", "s", "sw", "w"]
        .map(
          (k) =>
            `<i data-h="${k}" style="left:${k.includes("w") ? 0 : k.includes("e") ? 100 : 50}%;top:${k.includes("n") ? 0 : k.includes("s") ? 100 : 50}%;cursor:${k}-resize"></i>`,
        )
        .join("") +
      `<div id="rotate-handle" title="拖动旋转，双击归零" data-h="rotate">${icon("rotate", 14)}</div>` +
      (a.some((e) => e.type === "web")
        ? `<div id="web-move" data-h="move" title="拖动调整网页位置">${icon("grip", 14)}移动</div>`
        : "");
  }
  root.append(box);
}
// Decode only visible thumbnails and share work across the rail, overview and
// duplicate pages. Keep small stills, not video elements or full-size bitmaps.
let thumbQueue = Promise.resolve();
function videoThumbnail(asset) {
  if (!vids.has(asset)) {
    thumbQueue = thumbQueue
      .then(async () => {
        const frame = await firstVideoFrame(asset);
        if (!frame) return "";
        try {
          const c = document.createElement("canvas");
          const scale = Math.min(1, 512 / Math.max(frame.width, frame.height));
          c.width = Math.max(1, Math.round(frame.width * scale));
          c.height = Math.max(1, Math.round(frame.height * scale));
          const ctx = c.getContext("2d");
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(frame, 0, 0, c.width, c.height);
          return c.toDataURL("image/jpeg", 0.88);
        } finally {
          frame.close();
        }
      })
      .catch(() => "");
    vids.set(asset, thumbQueue);
  }
  return vids.get(asset);
}
function preview(box, p, doc = D) {
  const canvas = document.createElement("div");
  canvas.className = "mini";
  canvas.style.width = doc.w + "px";
  canvas.style.height = doc.h + "px";
  canvas.style.background = background(p);
  box.style.aspectRatio = `${doc.w}/${doc.h}`;
  for (const e of p.items) {
    if (e.hidden) continue;
    const pic =
      e.type === "image"
        ? url(e.asset)
        : e.type === "video"
          ? url(e.poster)
          : "";
    const n = document.createElement(pic ? "img" : "div");
    styleNode(n, e, doc, true);
    if (pic) n.src = pic;
    else if (e.type === "web") webPlaceholder(n, e, doc, true);
    else if (["video", "html", "image"].includes(e.type)) {
      n.textContent =
        e.type === "html" ? "</> HTML" : e.type === "video" ? "▶ 视频" : "图片";
      n.classList.add("placeholder");
      if (e.type === "video" && media.has(e.asset)) {
        videoThumbnail(e.asset).then((src) => {
          // A fast reorder, replacement or navigation may have rebuilt this box.
          if (!src || !n.isConnected) return;
          const img = new Image();
          styleNode(img, e, doc, true);
          img.src = src;
          n.replaceWith(img);
        });
      }
    }
    canvas.append(n);
  }
  box.replaceChildren(canvas);
  miniSize.observe(box);
  canvas.style.transform = `scale(${Math.min((box.clientWidth || 160) / doc.w, (box.clientHeight || 90) / doc.h)})`;
}
const observer = new IntersectionObserver((entries) =>
  entries.forEach(({ target, isIntersecting }) => {
    if (!isIntersecting) return;
    const p = D.pages.find((s) => s.id === target.dataset.thumb);
    if (p) preview(target, p);
    observer.unobserve(target);
  }),
);
function scheduleThumb() {
  clearTimeout(thumbClock);
  thumbClock = setTimeout(() => {
    if (present) return;
    const b = $(".page-thumb.active .preview");
    if (b) preview(b, pg());
  }, 180);
}
function mediaBadges(p, track) {
  const badge = (kind, label) =>
    `<span class="media-badge ${kind}" role="img" aria-label="${esc(label)}" title="${esc(label)}">${icon(kind, 14)}</span>`;
  const music = track
    ? badge(
        "note",
        `${track.scope === "global" ? "全局音乐" : track.scope === "range" ? "跨页音乐" : "本页音乐"}：${trackLabel(track)}（${musicModes[musicMode(track, p)]}${track.stopOnDown ? "，按 ↓ 停止" : ""}）`,
      )
    : "";
  const videos = p.items.filter((e) => e.type === "video").length;
  const websites = p.items.filter((e) => e.type === "web").length;
  return (
    music +
    (videos ? badge("video", `本页有 ${videos} 个视频`) : "") +
    (websites ? badge("web", `本页有 ${websites} 个在线网页`) : "")
  );
}
function pageCaption(p) {
  const name = p.name?.trim() || "";
  return /^第\s*[0-9一二三四五六七八九十百千万零〇两]+\s*页(?: 副本)*$/.test(
    name,
  )
    ? ""
    : name;
}
function pageRows(grid = false) {
  const tracks = new Map(D.tracks.map((t) => [t.page, t]));
  return D.pages
    .map((p, i) => {
      const name = esc(pageCaption(p));
      const thumb =
        !listMode || grid
          ? `<div class="preview" data-thumb="${p.id}"></div>`
          : "";
      const badges =
        mediaBadges(p, tracks.get(p.id)) + (p.skip ? icon("hide", 13) : "");
      return `<div role="button" tabindex="0" class="page-thumb ${i === idx ? "active" : ""} ${p.skip ? "skipped" : ""}" draggable="true" data-page="${i}">
      <div class="page-meta"><small>${i + 1}</small>${badges}</div>${thumb}
      ${name ? `<span class="pname" title="${name}">${name}</span>` : ""}</div>`;
    })
    .join("");
}
let lastPageRows = "",
  lastThumbKey = "";
function renderPages() {
  const list = $("#page-list"),
    y = list.scrollTop;
  const rows = pageRows(),
    key = [D.id, D.w, D.h].join(":");
  if (rows === lastPageRows && key === lastThumbKey) {
    scheduleThumb();
    return;
  }
  lastPageRows = rows;
  lastThumbKey = key;
  observer.disconnect();
  list.classList.toggle("compact", listMode);
  list.innerHTML = rows;
  list.scrollTop = y;
  $$("[data-thumb]", list).forEach((b) => observer.observe(b));
  $("#pages-head").innerHTML =
    `<b>页面 <small>${D.pages.length}</small></b>${ib("overview", "grid", "页面总览")}${ib("pageMenu", "more", "页面操作")}${ib("add", "plus", "新增页面", 'id="add-page-btn"')}`;
  $("#page-controls").innerHTML =
    ib("rail", "pages", "页面与图层") +
    sep +
    ib("prev", "left", "上一页", 'id="prev-btn"') +
    btn("overview", `${idx + 1} / ${D.pages.length}`, "", "页面总览") +
    ib("next", "right", "下一页", 'id="next-btn"');
}
function layers() {
  const list = $("#asset-list"),
    y = list.scrollTop;
  $("#layers-head").innerHTML =
    `<b>图层 <small>${pg().items.length}</small></b>` +
    ib("layersMenu", "more", "图层操作");
  list.innerHTML =
    [...pg().items]
      .reverse()
      .map(
        (e) =>
          `<div class="asset-row ${sel.includes(e.id) ? "selected" : ""}" data-layer="${e.id}" draggable="true">${icon(typeIcon[e.type], 15)}<span class="asset-kind" title="${esc(titleOf(e))}">${esc(titleOf(e))}</span>${ib("visibility", e.hidden ? "hide" : "eye", e.hidden ? "显示" : "隐藏")}${ib("lock", e.lock ? "lock" : "unlock", e.lock ? "解锁" : "锁定")}</div>`,
      )
      .join("") || '<p class="empty">插入内容后，在这里调整层级</p>';
  if (mainTrack())
    list.innerHTML += btn(
      "music",
      trackLabel(mainTrack()),
      "note",
      "音乐设置",
      "trackBtn",
    );
  list.scrollTop = y;
}
const miniSize = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const m = entry.target.firstElementChild;
    if (m && m.offsetWidth)
      m.style.transform = `scale(${Math.min(entry.target.clientWidth / m.offsetWidth, entry.target.clientHeight / m.offsetHeight)})`;
  }
});
function render() {
  if (!D.pages.length) return;
  sel = sel.filter(find);

  if (viewer && !present) {
    nodes.forEach((n) => n.remove());
    nodes.clear();
    return;
  }
  syncPages();
  if (!present && !viewer) {
    renderPages();
    layers();
    inspector();
    syncUndo();
    const title = D.name === UNTITLED ? "" : D.name;
    $("#name").textContent = title;
    document.title = title ? `${title} · PPT Studio` : "PPT Studio";
  }
  layout();
  paint();
}
function select(ids) {
  sel = Array.from(new Set(ids)).filter(find);
  if (playingFrame && !sel.includes(playingFrame)) {
    playingFrame = "";
    paint();
  }
  drawHandles();
  layers();
  inspector();
}
function navigate(k) {
  if (present) return goShow(k);
  endEdit();
  stopMedia();
  playingFrame = "";
  sel = [];
  idx = clamp(k, 0, D.pages.length - 1);
  mergeKey = "";
  render();
  $(".page-thumb.active")?.scrollIntoView({ block: "nearest" });
  dirtyPosition();
}
function dirtyPosition() {
  // Avoid writing a new undo entry or dirtying the exported file for navigation.
  if (history[cursor]) history[cursor].idx = idx;
  if (!db || !rev || conflict) return;
  const tx = db.transaction("prefs", "readwrite");
  tx.objectStore("prefs").put({ id: D.id, page: pg().id, rev }, "position");
  finished(tx).catch(console.warn);
}
