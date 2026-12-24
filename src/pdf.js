// Keep compressed JPEG blobs intact and count bytes (not JS characters) for
// the cross-reference table. All pages share one drawing command.
function pdfDocument(doc, canvas, images) {
  const parts = [],
    offsets = [0];
  let size = 0;
  const write = (...values) => {
    const b = new Blob(values);
    parts.push(b);
    size += b.size;
  };
  const object = (...body) => {
    offsets.push(size);
    write(`${offsets.length - 1} 0 obj\n`, ...body, "\nendobj\n");
  };
  const w = doc.w * 0.75,
    h = doc.h * 0.75;
  const paint = `q ${w} 0 0 ${h} 0 0 cm /Slide Do Q\n`;
  write("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object(
    `<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
  );
  object(`<< /Length ${paint.length} >>\nstream\n${paint}endstream`);
  for (const image of images) {
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Slide ${offsets.length + 1} 0 R >> >> /Contents 3 0 R >>`,
    );
    object(
      `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.size} >>\nstream\n`,
      image,
      "\nendstream",
    );
  }
  const start = size;
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1))
    write(`${String(offset).padStart(10, "0")} 00000 n \n`);
  write(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`,
  );
  return new Blob(parts, { type: "application/pdf" });
}

async function pdfImage(src) {
  if (!src) throw Error("未找到素材");
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

async function pdfFrame(e, signal) {
  if (e.poster) {
    const poster = await pdfImage(url(e.poster)).catch(() => null);
    if (poster) return poster;
  }
  return firstVideoFrame(e.asset, signal);
}

// Use the source pixels directly instead of embedding large Base64 strings.
// Match the crop, focus and object-fit used by styleNode.
function pdfMedia(ctx, doc, e, image) {
  const { x, y, w, h } = frameBox(e, doc);
  const fit = e.fill || e.fit || "contain";
  const iw = image.naturalWidth || image.width,
    ih = image.naturalHeight || image.height;
  const scale =
    fit === "cover" ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
  const stretch = fit === "stretch" || fit === "fill";
  const dw = stretch ? w : iw * scale,
    dh = stretch ? h : ih * scale;
  ctx.save();
  ctx.translate(x, y);
  if (!e.fill && e.rot) ctx.rotate((e.rot * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);
  ctx.globalAlpha = (e.alpha ?? 100) / 100;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, e.fill ? 0 : e.radius || 0);
  ctx.clip();
  if (e.crop) {
    const [t, r, b, l] = e.crop;
    ctx.beginPath();
    ctx.rect(
      (l * w) / 100,
      (t * h) / 100,
      (w * (100 - l - r)) / 100,
      (h * (100 - t - b)) / 100,
    );
    ctx.clip();
  }
  const dx = ((w - dw) * (e.focusX ?? 50)) / 100,
    dy = ((h - dh) * (e.focusY ?? 50)) / 100;
  if (e.type === "video" && (dw < w || dh < h)) {
    ctx.fillStyle = "#15161a";
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.rect(dx, dy, dw, dh);
    ctx.fill("evenodd");
  }
  ctx.drawImage(image, dx, dy, dw, dh);
  ctx.restore();
}

function pdfBadge(ctx, { w, h }) {
  const k = Math.min(w, h) / 900;
  ctx.save();
  ctx.scale(k, k);
  ctx.translate(w / k - 130, 24);
  ctx.beginPath();
  ctx.roundRect(0, 0, 106, 42, 21);
  ctx.fillStyle = "rgba(16,20,29,.76)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.46)";
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.moveTo(21, 13);
  ctx.lineTo(34, 21);
  ctx.lineTo(21, 29);
  ctx.closePath();
  ctx.fill();
  ctx.font = '600 22px "PingFang SC", "Microsoft YaHei UI", sans-serif';
  ctx.textBaseline = "middle";
  ctx.fillText("视频", 43, 22);
  ctx.restore();
}

// Limit the SVG to slide styles. No toolbar, selection, or animation rules.
function pdfStyles() {
  const selectors = new Set([
    ".item",
    ".item.custom-text",
    ".item.countdown-timer",
    ".countdown-display",
    ".countdown-display .colon",
    ".countdown-timer > .countdown-display",
    ".placeholder",
  ]);
  return Array.from($("#studio-style").sheet.cssRules)
    .filter((rule) =>
      rule.selectorText?.split(", ").some((s) => selectors.has(s)),
    )
    .map((rule) => rule.cssText)
    .join("\n");
}

// Render consecutive graphic layers together with the editor's own CSS so
// text wrapping, timers, gradients and shapes don't depend on the window zoom.
async function pdfPage(ctx, doc, page, css, signal, unavailable) {
  const { w, h } = doc,
    { width, height } = ctx.canvas;
  ctx.setTransform(width / w, 0, 0, height / h, 0, 0);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  const group = document.createElement("div");
  group.style.cssText = `position:relative;width:${w}px;height:${h}px;overflow:hidden`;
  group.style.setProperty(
    "--clock-px",
    1 / Math.max(1, width / w, height / h) + "px",
  );
  const bg = background(page);
  if (bg.includes("gradient")) group.style.background = bg;
  else {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }
  const flush = async () => {
    if (!group.hasChildNodes() && !group.style.background) return;
    const content = new XMLSerializer().serializeToString(group);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><style>${css}</style><foreignObject width="${w}" height="${h}">${content}</foreignObject></svg>`;
    const layer = await pdfImage(
      "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg),
    );
    ctx.drawImage(layer, 0, 0, w, h);
    group.replaceChildren();
    group.style.background = "";
  };
  let video = false;
  for (const e of page.items) {
    signal.throwIfAborted();
    if (e.hidden || e.alpha === 0) continue;
    const n = document.createElement("div");
    styleNode(n, e, doc, true);
    if (e.type === "video" || e.type === "image") {
      if (e.type === "video") video = true;
      const image =
        e.type === "video"
          ? await pdfFrame(e, signal)
          : await pdfImage(url(e.asset)).catch(() => null);
      if (image) {
        try {
          if (n.style.boxShadow !== "none") group.append(n);
          await flush();
          pdfMedia(ctx, doc, e, image);
        } finally {
          image.close?.();
        }
        continue;
      }
      if (e.type === "image")
        throw Error(`图片「${titleOf(e)}」无法读取，请替换后重试。`);
      unavailable();
      n.textContent = "请在 HTML 放映版中观看视频";
    }
    // Never load or execute embedded HTML to render a static page.
    if (e.type === "web") webPlaceholder(n, e, doc);
    if (e.type === "html") n.textContent = "交互网页";
    if (e.type === "html" || e.type === "video") {
      n.classList.add("placeholder");
      n.style.display = "grid";
      n.style.fontSize = Math.min(36, (e.fill ? w : e.w) / 16) + "px";
    }
    group.append(n);
  }
  await flush();
  signal.throwIfAborted();
  if (video) pdfBadge(ctx, doc);
  return new Promise((resolve, reject) =>
    ctx.canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error("无法生成页面，请尝试标准画质。")),
      "image/jpeg",
      0.96,
    ),
  );
}

function pdfPages(doc, scope) {
  if (scope === "one") return [idx];
  return doc.pages.flatMap((p, i) => (scope === "shown" && p.skip ? [] : [i]));
}

async function exportPDF({ scope, quality }, form) {
  const doc = clone(D),
    pages = pdfPages(doc, scope);
  const css = pdfStyles();
  const job = new AbortController();
  const stop = () => job.abort();
  const modal = shell.modal,
    progress = $("output", form),
    hint = progress.textContent;
  const canvas = document.createElement("canvas"),
    images = [],
    missing = new Set();
  const k = +quality / Math.max(doc.w, doc.h);
  canvas.width = Math.round(doc.w * k);
  canvas.height = Math.round(doc.h * k);
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.imageSmoothingQuality = "high";
  const check = () => {
    if (!form.isConnected || !modal.open) stop();
    job.signal.throwIfAborted();
  };
  modal.addEventListener("close", stop);
  $(".warning", form)?.remove();
  $$("select", form).forEach((el) => (el.disabled = true));
  try {
    for (const i of pages) {
      check();
      progress.textContent = `正在生成第 ${images.length + 1} / ${pages.length} 页…`;
      try {
        images.push(
          await pdfPage(ctx, doc, doc.pages[i], css, job.signal, () =>
            missing.add(i + 1),
          ),
        );
      } catch (err) {
        check();
        const reason =
          err.name === "SecurityError"
            ? "当前浏览器不支持此页面的绘制，请用 Chrome 或 Edge 重试。"
            : err.message;
        throw Error(`第 ${i + 1} 页导出失败：${reason}`);
      }
    }
    check();
    const name =
      doc.name.replace(/[\\/:*?"<>|]/g, "_") +
      (scope === "one" ? ` - 第 ${pages[0] + 1} 页` : "") +
      ".pdf";
    downloadBlob(pdfDocument(doc, canvas, images), name);
    if (missing.size)
      toast(
        `已导出 PDF。第 ${[...missing].join("、")} 页无法提取视频画面，已用提示替代。`,
        8000,
      );
    else toast(`已导出 PDF · ${pages.length} 页`);
  } finally {
    modal.removeEventListener("close", stop);
    canvas.width = canvas.height = 0;
    progress.textContent = hint;
    $$("select", form).forEach((el) => (el.disabled = false));
  }
}
act.pdf = () => {
  endEdit();
  const total = D.pages.length,
    shown = D.pages.filter((p) => !p.skip).length;
  const ranges = { all: `全部页面（${total} 页）` };
  if (shown && shown !== total) ranges.shown = `仅放映页（${shown} 页）`;
  ranges.one = `当前页（第 ${idx + 1} 页）`;
  dialog(
    "导出 PDF",
    `<label>导出范围<select name="scope">${opts(ranges, ranges.shown ? "shown" : "all")}</select></label>
  <label>画质<select name="quality">${opts({ 1920: "标准 · 文件更小", 3200: "高清 · 适合打印" }, "3200")}</select></label>
  <div class="pdf-info"><output role="status"></output><p></p></div>`,
    "下载 PDF",
    exportPDF,
  );
  const scope = $('#modal [name="scope"]'),
    info = $(".pdf-info", shell.modal);
  const describe = () => {
    const pages = pdfPages(D, scope.value).map((i) => D.pages[i]);
    const has = (type) => (p) =>
      p.items.some((e) => e.type === type && !e.hidden && e.alpha !== 0);
    const count = pages.filter(has("video")).length;
    $("output", info).textContent =
      `${pages.length} 页${count ? ` · ${count} 页含视频` : ""} · 保留原画布比例`;
    $("p", info).textContent =
      (count ? "视频默认显示第一帧，右上角标注「▶ 视频」。" : "") +
      (pages.some(has("web")) ? "在线网页仅显示网站域名。" : "") +
      (pages.some(has("html")) ? "交互网页显示为占位提示。" : "") +
      "PDF 为静态画面，播放音视频或使用计时器请导出 HTML。";
  };
  scope.onchange = describe;
  describe();
};
