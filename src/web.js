// Online slides keep the absolute address, not a local Blob URL. This also
// works when the exported deck is opened directly from disk on another PC.
function webAddress(value) {
  if (typeof value !== "string" || !/^https?:\/\/[^\s/\\?#]/i.test(value))
    return null;
  try {
    const address = new URL(value);
    if (address.username || address.password) return null;
    return address;
  } catch {
    return null;
  }
}
function webDialog(item) {
  const full = !pg().items.length;
  dialog(
    item ? "修改网页地址" : "插入在线网页",
    `<div class="web-address"><label for="web-url">网页地址</label><input id="web-url" autofocus required name="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://example.com" value="${esc(item?.href)}"></div>` +
      (item
        ? ""
        : `<label>显示方式<select name="size">${opts({ full: "铺满画布", box: "自由调整" }, full ? "full" : "box")}</select></label>`) +
      `<div class="web-hint">${icon("web", 20)}<div><b>编辑时可打字，放映时用 ↑ ↓ 翻页</b><p>导出的 HTML 会保存网址，打开网页时需要联网。请使用可信的 HTTPS 网址，部分网站不允许嵌入。</p></div></div>`,
    item ? "保存" : "插入网页",
    ({ url, size }, form) => {
      const raw = url.trim();
      const address = webAddress(
        /^[a-z][\w+.-]*:(?!\d+(?:[/?#]|$))/i.test(raw) ? raw : `https://${raw}`,
      );
      if (
        !address ||
        (!/^https?:\/\//i.test(raw) &&
          !address.hostname.includes(".") &&
          address.hostname !== "localhost")
      ) {
        $("#web-url", form).focus();
        throw Error("请填写有效的 HTTP 或 HTTPS 网址，不要包含账号或密码。");
      }
      const { href, host } = address;
      playingFrame = "";
      if (item) {
        if (item.label === webAddress(item.href)?.host) item.label = host;
        item.href = href;
        commit();
      } else {
        addItem(
          newItem("web", {
            href,
            label: host,
            w: D.w * 0.8,
            h: D.h * 0.8,
            fill: size === "full" ? "contain" : "",
            radius: 12,
            shadow: "none",
          }),
        );
      }
      if (address.protocol === "http:")
        toast("浏览器可能阻止 HTTP 网页，建议改用 HTTPS 网址。", 5000);
    },
  );
}
act.web = () => webDialog();
act.editWeb = () => webDialog(current());
function webForm(e) {
  return (
    section(
      "在线网页",
      `<div class="web-host" title="${esc(e.href)}">${icon("web", 16)}<span>${esc(webAddress(e.href)?.host || "网址无效")}</span>${ib("editWeb", "pen", "修改网页地址")}</div>` +
        buttonRow(
          btn("reloadFrame", "重新加载", "rotate"),
          btn("openWeb", "新窗口打开", "external", "在浏览器中打开"),
        ) +
        `<small>滚轮浏览网页，放映时按 ↑ ↓ 翻页。</small>`,
    ) +
    section(
      "显示",
      btn(
        "fill",
        e.fill ? "还原位置" : "铺满画布",
        "fit",
        e.fill ? "还原位置" : "铺满画布",
        "block",
      ) +
        (!e.fill
          ? num("圆角", "radius", e.radius || 0, 0, 999) +
            field("阴影", "shadow", e.shadow || "none", shadows)
          : ""),
    )
  );
}
function webPlaceholder(n, e, doc, mini = false) {
  const { w, h } = frameBox(e, doc);
  const host = webAddress(e.href)?.host || "在线网页";
  const name =
    mini && host.length > 18 ? `${host.slice(0, 8)}…${host.slice(-9)}` : host;
  n.classList.add("placeholder");
  n.textContent = name;
  Object.assign(n.style, {
    display: "grid",
    fontSize: Math.min(w / Math.max(12, name.length), h / 6) + "px",
    background: "#edf3fc",
    color: "#235ea5",
  });
}
// Keep the live frame out of thumbnails, PDFs and other slides. Do not try
// to read the foreign document, or infer success from the iframe load event.
function mountWeb(n, retry = false) {
  const e = n.model;
  if (!visibility(e) || e.alpha === 0) {
    n.replaceChildren();
    return;
  }
  if (n.firstChild && !retry) return;
  const address = webAddress(e.href);
  if (!address || !navigator.onLine) {
    if (retry && address) toast("当前未联网，恢复连接后将自动重试。");
    n.innerHTML = `<div class="web-status">${icon("web", 44)}<strong>${address ? "网页需要联网" : "网址无效"}</strong>${address ? `<span>${esc(address.host)}</span>${btn("retryWeb", "重新加载", "rotate")}` : ""}</div>`;
    return;
  }
  const frame = document.createElement("iframe");
  frame.title = `在线网页 · ${address.host}`;
  frame.tabIndex = -1;
  frame.referrerPolicy = "no-referrer";
  // External sites may need their own origin for data and storage. Never
  // grant same-origin privileges to a page hosted alongside the editor.
  frame.setAttribute(
    "sandbox",
    "allow-scripts allow-forms" +
      (address.origin !== location.origin ? " allow-same-origin" : ""),
  );
  frame.src = address.href;
  n.replaceChildren(frame);
}
function activeWeb() {
  return pg().items.filter(
    (e) =>
      e.type === "web" && e.alpha !== 0 && nodes.has(e.id) && visibility(e),
  );
}
act.retryWeb = (el) => mountWeb(el.closest(".web-frame"), true);
act.openWeb = (el) => {
  const e = el.dataset.web ? find(el.dataset.web) : current();
  const address = webAddress(e?.href);
  if (!address) return toast("请检查网页地址");
  if (present) setShowTools(false);
  window.open(address.href, "_blank", "noopener,noreferrer");
};
function webControls() {
  const pages = activeWeb();
  const local = pg().items.some((e) => e.type === "html");
  return (
    (local || pages.length
      ? btn(
          "refreshWeb",
          pages.length ? "重新加载网页" : "重新加载互动网页",
          "rotate",
        )
      : "") +
    pages
      .map((e) =>
        btn(
          "openWeb",
          pages.length === 1 ? "在浏览器中打开" : `打开 ${titleOf(e)}`,
          "external",
          e.href,
          "",
          `data-web="${e.id}"`,
        ),
      )
      .join("")
  );
}
window.addEventListener("offline", () => {
  if ($(".slide.active .web-frame iframe"))
    toast("网络已断开。恢复连接后可重新加载网页。", 4500);
});
window.addEventListener("online", () => {
  for (const n of nodes.values())
    if (n.model.type === "web" && $(".web-status", n)) mountWeb(n, true);
});
// Keyboard and composition events stay inside the focused frame. Never move
// focus away from an input in the editor, even when selecting its layer.
let webFocusTimer;
function syncWebFocus() {
  clearTimeout(webFocusTimer);
  const frame = document.activeElement;
  if (!frame?.matches(".slide.active .web-frame > iframe") || shell.modal.open)
    return;
  if (present) {
    // Keep wheel and click handling native, but route arrows to the show.
    shell.stage.focus({ preventScroll: true });
    return;
  }
  const item = frame.parentElement.model;
  if (!viewer && !item.lock && !sel.includes(item.id)) pick(item, false);
  // A direct switch between two sites doesn't fire another window blur.
  // Watch only while editing a slide with multiple live sites and one focused.
  if ($$(".slide.active .web-frame > iframe", shell.container).length > 1)
    webFocusTimer = setTimeout(syncWebFocus, 120);
}
// Let the browser finish transferring focus before reading activeElement.
window.addEventListener("blur", () => setTimeout(syncWebFocus, 0));
