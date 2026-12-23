// Only lightweight document data goes into history. Blobs are immutable and shared by ID.
const media = new Map(),
  urls = new Map();
let mediaJobs = 0,
  pruneJob;
let db,
  generation = 0,
  saved = 0,
  rev = 0,
  fileHandle = null,
  fileDirty = false,
  saveJob = Promise.resolve(),
  saveClock,
  history = [],
  cursor = -1,
  mergeKey = "",
  lastEdit = 0,
  conflict = false;
const refs = (d) =>
  new Set(
    [
      ...d.pages.flatMap((p) => p.items.flatMap((e) => [e.asset, e.poster])),
      ...d.tracks.flatMap(songsOf).map((song) => song.asset),
    ].filter(Boolean),
  );
function register(blob, key = uid()) {
  media.set(key, blob);
  return key;
}
function url(key) {
  if (!key || !media.has(key)) return "";
  if (!urls.has(key)) urls.set(key, URL.createObjectURL(media.get(key)));
  return urls.get(key);
}
function prune() {
  const used = refs(D);
  for (const s of history) for (const id of s.refs) used.add(id);
  for (const e of [...(clipboard || []), ...(copiedBg?.items || [])])
    for (const id of [e.asset, e.poster]) used.add(id);
  for (const key of media.keys())
    if (!used.has(key)) {
      if (urls.has(key)) URL.revokeObjectURL(urls.get(key));
      urls.delete(key);
      media.delete(key);
      vids.delete(key);
    }
}
function checkpoint(key = "") {
  const now = Date.now(),
    doc = JSON.stringify(D);
  if (history[cursor]?.doc === doc) return;
  const s = { doc, idx, refs: refs(D) };
  history.length = cursor + 1;
  if (key && key === mergeKey && now - lastEdit < 750 && cursor > 0)
    history[cursor] = s;
  else {
    history.push(s);
    if (history.length > 61) history.shift();
    cursor = history.length - 1;
  }
  mergeKey = key;
  lastEdit = now;
  syncUndo();
  clearTimeout(pruneJob);
  pruneJob = setTimeout(() => {
    if (!mediaJobs && !shell.modal.open) prune();
  }, 8000);
}
function dirty() {
  generation++;
  fileDirty = true;
  clearTimeout(saveClock);
  status(db ? "等待自动保存" : "未保存到文件", "pending");
  if (db) saveClock = setTimeout(() => persist().catch(report), 550);
}
function commit(key = "", refresh = true) {
  checkpoint(key);
  dirty();
  if (refresh) render();
  else {
    scheduleThumb();
    syncUndo();
  }
}
function undo(dir) {
  lastPageRows = "";
  if (present || !history[cursor + dir]) return;
  endEdit();
  mergeKey = "";
  const s = history[(cursor += dir)];
  D = JSON.parse(s.doc);
  idx = Math.min(s.idx, D.pages.length - 1);
  sel = [];
  stopMedia();
  dirty();
  render();
  toast(dir < 0 ? "已撤销" : "已重做");
}
act.undo = () => undo(-1);
act.redo = () => undo(1);
function syncUndo() {
  for (const [a, b] of [
    ["undo", cursor <= 0],
    ["redo", cursor >= history.length - 1],
  ]) {
    const el = $(`[data-do="${a}"]`);
    if (el) el.disabled = b;
  }
}
function request(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function finished(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("保存已取消"));
  });
}
function openDB() {
  const r = indexedDB.open("PPTStudio2", 1);
  r.onupgradeneeded = () => {
    for (const n of ["docs", "assets", "prefs", "versions", "templates"])
      r.result.createObjectStore(n);
  };
  return request(r);
}
const readDB = (store, key) =>
  request(db.transaction(store).objectStore(store).get(key));
const listDB = (store) =>
  request(db.transaction(store).objectStore(store).getAll());
async function removeDB(store, id) {
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).delete(id);
  await finished(tx);
  await collectGarbage();
}
async function collectGarbage() {
  const tx = db.transaction(
    ["docs", "templates", "versions", "assets"],
    "readwrite",
  );
  const end = finished(tx);
  const a = tx.objectStore("assets");
  const [docs, templates, versions, keys] = await Promise.all([
    ...["docs", "templates", "versions"].map((k) =>
      request(tx.objectStore(k).getAll()),
    ),
    request(a.getAllKeys()),
  ]);
  const keep = new Set(
    [...docs, ...templates, ...versions].flatMap((r) => r.assets),
  );
  keys.forEach((k) => {
    if (!keep.has(k)) a.delete(k);
  });
  await end;
}
async function writeDoc() {
  if (!db || saved === generation || viewer) return;
  if (conflict)
    throw Error("此项目已在另一窗口修改，请导出本窗口副本后重新打开。");
  const n = generation,
    doc = clone(D),
    assets = [...refs(doc)],
    stamp = Date.now();
  status("正在保存…", "pending");
  const tx = db.transaction(["docs", "assets", "prefs"], "readwrite"),
    end = finished(tx),
    docs = tx.objectStore("docs"),
    blobs = tx.objectStore("assets");
  const previous = await request(docs.get(doc.id));
  if ((previous?.rev || 0) !== rev) {
    conflict = true;
    await end;
    throw Error("检测到其他窗口的修改，未覆盖。请先导出本窗口副本。");
  }
  const existing = new Set(previous?.assets || []);
  for (const k of assets)
    if (media.has(k) && !existing.has(k)) blobs.put(media.get(k), k);
  docs.put({ doc, idx, assets, stamp, rev: rev + 1 }, doc.id);
  tx.objectStore("prefs").put(doc.id, "last");
  await end;
  if (doc.id !== D.id) return;
  rev++;
  saved = n;
  if (n === generation)
    status(
      "本机已保存" + (fileHandle && fileDirty ? " · 文件待更新" : ""),
      "ok",
    );
  if (previous?.assets?.some((k) => !assets.includes(k)))
    collectGarbage().catch(console.warn);
}
function persist() {
  clearTimeout(saveClock);
  saveJob = saveJob
    .catch(() => {})
    .then(writeDoc)
    .catch((e) => {
      status(
        e.name === "QuotaExceededError"
          ? "空间不足 · 请导出备份"
          : "本机保存失败 · 请导出",
        "error",
      );
      throw e;
    });
  return saveJob;
}
async function loadAssets(keys) {
  if (!keys.length) return;
  const tx = db.transaction("assets");
  await Promise.all(
    keys.map(async (k) => {
      if (!media.has(k)) {
        const blob = await request(tx.objectStore("assets").get(k));
        if (blob) register(blob, k);
      }
    }),
  );
}
// v1 stored offsets from the center, but no slide dimensions. Early v2
// accidentally persisted the browser viewport (including toolbar losses).
// Only infer a non-wide preset when full-page images agree on it.
function normalizeProject(doc) {
  doc.name = doc.name.replace(
    /^旧版演示 · 已迁移(?=(?: 副本| 恢复版)*$)/,
    UNTITLED,
  );
  if (!doc.legacy || doc.free) return;
  const images = [];
  for (const p of doc.pages) {
    for (const e of p.items) {
      if (!e.fill || !["image", "video"].includes(e.type)) continue;
      if (e.type === "image") images.push(e);
      // Imported v1 media had no base size or crop controls. Preserve
      // choices made with the v2 crop tool and new, explicitly fitted media.
      if (
        e.fill === "cover" &&
        !e.base &&
        !e.crop &&
        e.focusX == null &&
        e.focusY == null
      )
        e.fill = "contain";
    }
  }
  const matches = (w, h) =>
    images.length && images.every((e) => Math.abs(e.w / e.h - w / h) < 0.002);
  if (matches(1200, 900)) resizeDocument(doc, 1200, 900);
  else if (matches(900, 1600)) resizeDocument(doc, 900, 1600);
  else resizeDocument(doc, WIDE.w, WIDE.h);
  delete doc.legacy;
}
async function activate(doc, at = 0, revision = 0, save = false) {
  // Normalize the in-memory copy before the first undo checkpoint. Existing
  // records are only written on edit, through the usual revision check.
  normalizeProject(doc);
  stopMedia();
  clearTimeout(saveClock);
  brush = null;
  drag = null;
  nodes.forEach((n) => n.remove());
  nodes.clear();
  activePage = "";
  D = doc;
  idx = clamp(at, 0, D.pages.length - 1);
  sel = [];
  editing = playingFrame = "";
  zoom = 1;
  history = [];
  cursor = -1;
  fileHandle = null;
  generation = saved = 0;
  rev = revision;
  conflict = fileDirty = false;
  if (db && revision) await loadAssets([...refs(D)]);
  if (db && revision) {
    const tx = db.transaction("prefs", "readwrite");
    tx.objectStore("prefs").put(D.id, "last");
    await finished(tx);
  }
  if (mediaJobs <= 1) prune();
  checkpoint();
  render();
  status(
    viewer
      ? "演示版"
      : db
        ? revision
          ? "已恢复本机项目"
          : "新项目"
        : "独立文件 · 请手动保存",
    "ok",
  );
  if (save) {
    dirty();
    if (db) await persist();
  }
  const missing = [...refs(D)].filter((k) => !media.has(k)).length;
  if (missing) {
    status(`缺少 ${missing} 项素材`, "error");
    toast("有素材未能恢复，请使用「演示检查」定位。原文件未改动。", 7000);
  }
}
async function switchDoc(doc, at, revision) {
  if (!db && fileDirty && !confirm("当前修改尚未写入文件，仍要切换？"))
    return false;
  await persist();
  shell.modal.close();
  await activate(doc, at, revision, !revision);
}
function localOnly() {
  if (db) return true;
  toast("独立文件请使用「导出」。本地项目库仅在网站中可用。");
  return false;
}
async function snapshot(template = false) {
  if (!localOnly()) return;
  await persist();
  if (!rev) {
    dirty();
    await persist();
  }
  const store = template ? "templates" : "versions";
  const doc = clone(D);
  if (template) {
    doc.pages = [clone(pg())];
    doc.tracks = doc.tracks.filter((t) => t.page === pg().id);
  }
  const key = uid();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).put(
    { id: key, doc, stamp: Date.now(), idx, assets: [...refs(doc)] },
    key,
  );
  await finished(tx);
  if (shell.modal.open && $(".library", shell.modal)) await library(store);
  else toast(template ? "已保存为个人模板" : "已建立备份版本");
}
act.backup = () => snapshot();
act.template = () => snapshot(true);
act.rename = () =>
  ask("项目名称", D.name, (name) => {
    D.name = name;
    commit();
  });
act.newProject = () =>
  ask("新建演示", UNTITLED, (name) => switchDoc(project(name)));
act.clear = () =>
  confirmAction(
    "清空当前项目？",
    "将移除当前项目的全部页面和音乐，其他项目不受影响。",
    () =>
      confirmAction(
        "确认清空？",
        "本次操作将重置当前项目。网站版会在清空前创建一份备份。",
        async () => {
          if (db) await snapshot();
          stopMedia();
          D.pages = [page()];
          D.tracks = [];
          idx = 0;
          sel = [];
          fileHandle = null;
          commit();
        },
        "清空项目",
      ),
    "继续",
  );
async function library(store = "docs") {
  if (!localOnly()) return;
  await persist();
  const docs = store === "docs",
    templates = store === "templates";
  const list = (await listDB(store))
    .filter((x) => docs || templates || x.doc.id === D.id)
    .sort((a, b) => b.stamp - a.stamp);
  for (const entry of list) normalizeProject(entry.doc);
  const size = await navigator.storage?.estimate?.().catch(() => null);
  dialog(
    docs ? "我的项目" : templates ? "个人模板" : "历史版本",
    `<div class="line">${docs ? btn("newProject", "新建项目", "plus") + btn("import", "导入", "folder") + btn("versions", "历史版本", "rotate") : templates ? btn("template", "保存当前页为模板", "plus") : btn("backup", "创建备份", "plus")}<small>${size ? "已用 " + MB(size.usage) : "本机存储"}</small></div><p class="hint">${docs ? "仅保存在本浏览器，清除网站数据会移除项目。重要内容请另存 HTML。" : templates ? "选择模板插入到当前页之后。" : "恢复时会另存为新项目，不会覆盖当前版本。"}</p><div class="library">${list.map((r, i) => `<article><div class="preview" data-preview="${i}"></div><b>${esc(templates ? pageTitle(r.doc.pages[0], 0) : r.doc.name)}</b><small>${r.doc.pages.length} 页 · ${fmtDate(r.stamp)}</small><div class="line" data-index="${i}">${btn("openEntry", templates ? "插入" : docs ? (D.id === r.doc.id ? "当前项目" : "打开") : "恢复副本")}${docs ? ib("copyEntry", "copy", "复制为新项目") : ""}${!docs || r.doc.id !== D.id ? ib("deleteEntry", "delete", "删除") : ""}</div></article>`).join("") || "<p>还没有记录</p>"}</div>`,
    "",
    null,
    true,
  );
  const entry = (el) => list[el.parentNode.dataset.index];
  act.openEntry = async (el) => {
    const r = entry(el);
    if (templates) {
      await loadAssets(r.assets);
      insertTemplate(r.doc);
      shell.modal.close();
    } else if (docs && r.doc.id === D.id) shell.modal.close();
    else if (docs) await switchDoc(r.doc, r.idx, r.rev);
    else await act.copyEntry(el);
  };
  act.copyEntry = async (el) => {
    const r = entry(el);
    await loadAssets(r.assets);
    const doc = clone(r.doc);
    doc.id = uid();
    doc.name += docs ? " 副本" : " 恢复版";
    await switchDoc(doc, r.idx);
  };
  act.deleteEntry = (el) => {
    const r = entry(el);
    confirmAction(
      "删除这条记录？",
      "此操作不可撤销。请先确认已保存需要的备份。",
      async () => {
        if (docs) {
          const versions = await listDB("versions");
          for (const v of versions.filter((v) => v.doc.id === r.doc.id))
            await removeDB("versions", v.id);
        }
        await removeDB(store, docs ? r.doc.id : r.id);
        await library(store);
      },
      "删除",
    );
  };
  for (const box of $$("[data-preview]", shell.modal)) {
    if (!box.isConnected) break;
    const doc = list[box.dataset.preview].doc;
    await loadAssets(
      doc.pages[0].items
        .filter((e) => e.type === "image" || e.poster)
        .map((e) => e.poster || e.asset),
    );
    preview(box, doc.pages[0], doc);
  }
}
act.projects = () => library();
act.templates = () => library("templates");
act.versions = () => library("versions");
// v1 import reads only recognized slide content; it never executes the imported editor.
const toData = (blob) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
const MEDIA_BLOCK = 3 * 1024 * 1024,
  BASE64_BLOCK = (MEDIA_BLOCK / 3) * 4;
function decodePart(source) {
  if (Uint8Array.fromBase64) return new Blob([Uint8Array.fromBase64(source)]);
  const raw = atob(source),
    bytes = new Uint8Array(raw.length);
  for (let j = 0; j < raw.length; j++) bytes[j] = raw.charCodeAt(j);
  return new Blob([bytes]);
}
const yieldToUI = () => new Promise((resolve) => setTimeout(resolve, 0));
async function fromData(s) {
  if (!s?.startsWith("data:")) return null;
  const start = s.indexOf(",") + 1,
    head = s.slice(5, start - 1);
  if (!head.endsWith(";base64")) return (await fetch(s)).blob();
  const chunks = [];
  for (let i = start; i < s.length; i += BASE64_BLOCK) {
    chunks.push(decodePart(s.slice(i, i + BASE64_BLOCK)));
    if (chunks.length % 4 === 0) await yieldToUI();
  }
  return new Blob(chunks, { type: head.slice(0, -7) });
}
async function legacy(root, name, old) {
  const doc = project(name);
  doc.pages = [];
  doc.legacy = true;
  const cache = new Map();
  async function asset(k, s, html = false) {
    const key = k || s;
    if (!key) return uid();
    if (cache.has(key)) return cache.get(key);
    const b =
      old?.get(k) ||
      (html && s ? new Blob([s], { type: "text/html" }) : await fromData(s));
    const id = b ? register(b) : uid();
    cache.set(key, id);
    return id;
  }
  for (const slide of [...root.children].filter((n) =>
    n.classList.contains("slide"),
  )) {
    const p = page();
    doc.pages.push(p);
    p.bg = "legacy";
    const a = slide.dataset;
    p.name = /^第\s*\d+\s*页$/.test(a.pageName) ? "" : a.pageName || "";
    if (a.audioData || a.localAudioId)
      doc.tracks.push({
        page: p.id,
        asset: await asset(a.localAudioId, a.audioData),
        loop: true,
        volume: 100,
        scope: "page",
        label: "本页音乐",
      });
    const nodes = $$(
      ".custom-img,.fullscreen-cover,.custom-video,.fullscreen-video,.custom-html,.fullscreen-html,.custom-text,[contenteditable],.countdown-timer",
      slide,
    );
    for (const el of nodes.sort(
      (a, b) => (+a.dataset.layerOrder || 0) - (+b.dataset.layerOrder || 0),
    )) {
      const z = el.dataset,
        st = el.style,
        scale = +z.scale || 1,
        type = el.matches(".countdown-timer")
          ? "timer"
          : { IMG: "image", VIDEO: "video", IFRAME: "html" }[el.tagName] ||
            "text";
      if (
        el.matches(".placeholder-card,.cover-kicker,.cover-subtitle") ||
        el.textContent.trim() === "你的多媒体演示从这里开始"
      )
        continue;
      const e = {
        id: uid(),
        type,
        x: doc.w / 2 + (+z.tx || 0),
        y: doc.h / 2 + (+z.ty || 0),
        rot: +z.rotate || 0,
        w: 560 * scale,
        h: 315 * scale,
        alpha: 100,
        order: +z.revealOrder || 0,
        anim: z.revealOrder ? "fade" : "none",
        fill: el.matches(".fullscreen-cover,.fullscreen-html,.fullscreen-video")
          ? "contain"
          : "",
      };
      if (type === "timer") {
        Object.assign(
          e,
          timerProps(
            false,
            Math.max(1, (+z.totalMs || +z.remainingMs || 300000) / 1000),
            clamp(doc.w * 0.11, 76, 166) * scale,
          ),
        );
        e.color = timerColor(p);
      } else if (type === "text") {
        const temp = el.cloneNode(true);
        $$("br", temp).forEach((b) => b.replaceWith("\n"));
        $$("div,p", temp).forEach((b) => b.prepend("\n"));
        const text = temp.textContent.trim();
        if (!text) continue;
        const size = (parseFloat(st.fontSize) || 40) * scale;
        Object.assign(e, {
          text,
          size,
          family: st.fontFamily || "system-ui",
          color: hex(st.color),
          weight: parseInt(st.fontWeight) || 400,
          line: st.lineHeight.endsWith("px")
            ? (parseFloat(st.lineHeight) * scale) / size
            : parseFloat(st.lineHeight) || 1.2,
          align: st.textAlign || "left",
          auto: true,
        });
        fitText(e);
      } else {
        e.asset = await asset(
          z.localAssetId,
          el.getAttribute("srcdoc") || el.getAttribute("src"),
          type === "html",
        );
        e.label = el.title || TYPES[type];
        e.radius = 14;
        e.shadow = "soft";
        if (type === "image") {
          const b = await imageSize(e.asset);
          const f =
            Math.min(1, (doc.w * 0.64) / b.w, (doc.h * 0.64) / b.h) * scale;
          e.w = b.w * f;
          e.h = b.h * f;
        }
        if (type === "video")
          Object.assign(e, {
            startMode: e.fill ? "auto" : "click",
            controls: !e.fill,
            volume: 100,
          });
      }
      p.items.push(e);
    }
  }
  if (!doc.pages.length) throw Error("未找到可用的 PPT Studio 页面");
  return doc;
}
async function migrate() {
  if (await readDB("prefs", "migrated")) return null;
  if (
    indexedDB.databases &&
    !(await indexedDB.databases()).some((v) => v.name === "PPTStudioWebLocal")
  )
    return null;
  const old = await request(indexedDB.open("PPTStudioWebLocal"));
  if (!old.objectStoreNames.contains("project")) {
    old.close();
    return null;
  }
  const r = await request(
    old.transaction("project").objectStore("project").get("current"),
  );
  if (!r?.html) {
    old.close();
    return null;
  }
  const store = old.transaction("assets").objectStore("assets");
  const assets = new Map(
    await Promise.all(
      (r.assetIds || []).map(async (id) => [id, await request(store.get(id))]),
    ),
  );
  old.close();
  const tpl = document.createElement("template");
  tpl.innerHTML = r.html;
  return {
    doc: await legacy(tpl.content, UNTITLED, assets),
    idx: r.slideIdx || 0,
  };
}
// Keep large binary data out of the manifest and out of the reusable editor shell.
// A single HTML text node can be too large to expose as a JavaScript string.
const packageTag = '<script id="package" type="application/json">',
  endTag = "<\/script>",
  partTag = (i) =>
    `<script type="application/octet-stream" data-ppt-part="${i}">`,
  payload = $("#package"),
  embedded = $$("script[data-ppt-part]"),
  hasPackage = !!payload.firstChild || !!embedded.length;
let initial = payload.textContent.trim();
payload.textContent = "";
for (const el of embedded) el.remove();
const blankHTML = "<!doctype html>\n" + document.documentElement.outerHTML;
const damaged = () =>
  Error("项目数据不完整，请检查是否已下载完整，或使用原始备份。");
function embeddedPart(i) {
  const el = embedded[i];
  if (el?.dataset.pptPart !== String(i)) throw damaged();
  const data = el.textContent;
  el.textContent = "";
  return data;
}
function validate(doc) {
  if (
    doc?.format !== 2 ||
    !Array.isArray(doc.pages) ||
    !doc.pages.length ||
    typeof doc.name !== "string" ||
    !Array.isArray(doc.tracks) ||
    ![doc.w, doc.h].every((n) => Number.isFinite(n) && n > 0 && n <= 16000)
  )
    throw Error("项目格式不完整或版本不兼容");
  for (const t of doc.tracks) {
    if (
      !t ||
      (t.more != null && !Array.isArray(t.more)) ||
      songsOf(t).some(
        (song) => !song || typeof song.asset !== "string" || !song.asset,
      )
    )
      throw Error("音乐列表格式异常");
  }
  const ids = new Set();
  for (const p of doc.pages) {
    if (!Array.isArray(p.items)) throw Error("缺少页面内容");
    for (const el of [p, ...p.items]) {
      if (
        typeof el.id !== "string" ||
        !/^[a-zA-Z0-9_-]+$/.test(el.id) ||
        ids.has(el.id)
      )
        throw Error("元素编号异常");
      ids.add(el.id);
      if (
        el !== p &&
        (!Object.hasOwn(TYPES, el.type) ||
          ![el.x, el.y, el.w, el.h].every(Number.isFinite))
      )
        throw Error("素材格式异常");
    }
  }
}
async function unpack(data, readPart = embeddedPart) {
  const doc = data.doc;
  validate(doc);
  const keys = refs(doc),
    blobs = new Map();
  if (data.parts) {
    // Parts are stored in order, independently of the order of references in the slides.
    let i = 0;
    for (const [id, type, size] of data.parts) {
      if (
        !keys.has(id) ||
        blobs.has(id) ||
        !Number.isSafeInteger(size) ||
        size < 0
      )
        throw damaged();
      const pieces = [];
      for (let offset = 0; offset < size; offset += MEDIA_BLOCK) {
        const block = decodePart(await readPart(i++));
        if (block.size !== Math.min(MEDIA_BLOCK, size - offset))
          throw damaged();
        pieces.push(block);
        if (i % 4 === 0) {
          status(`正在还原素材 ${blobs.size + 1} / ${keys.size}`);
          await yieldToUI();
        }
      }
      blobs.set(id, new Blob(pieces, { type }));
    }
  } else {
    for (const k of keys) {
      status(`正在还原素材 ${blobs.size + 1} / ${keys.size}`);
      const item = data.assets?.[k];
      const b = item instanceof Blob ? item : await fromData(item);
      if (!b) throw damaged();
      blobs.set(k, b);
      delete data.assets[k];
    }
  }
  if (blobs.size !== keys.size) throw damaged();
  doc.id = uid();
  const ids = new Map();
  for (const [k, b] of blobs) ids.set(k, register(b));
  for (const e of [
    ...doc.tracks.flatMap(songsOf),
    ...doc.pages.flatMap((p) => p.items),
  ])
    for (const name of ["asset", "poster"])
      if (e[name]) e[name] = ids.get(e[name]);
  return doc;
}
// Stream v2 projects rather than calling file.text() on potentially hundreds of MB.
// For older exports the data URLs live in one JSON object, so consume their Base64
// bodies incrementally as well. Never instantiate scripts from imported HTML.
async function readProject(file) {
  const decoder = new TextDecoder();
  let offset = 0,
    buffer = "";
  async function more() {
    if (offset >= file.size) throw damaged();
    const bytes = await file.slice(offset, offset + BASE64_BLOCK).arrayBuffer();
    offset += bytes.byteLength;
    buffer += decoder.decode(bytes, { stream: offset < file.size });
    status(`正在读取项目 ${Math.floor((100 * offset) / file.size)}%`);
  }
  async function until(separator) {
    for (;;) {
      const i = buffer.indexOf(separator);
      if (i !== -1) {
        const text = buffer.slice(0, i);
        buffer = buffer.slice(i + separator.length);
        return text;
      }
      if (buffer.length > 32 * 1024 * 1024) throw damaged();
      await more();
    }
  }
  await more();
  if (!buffer.includes(packageTag)) {
    const tmp = document.createElement("template");
    tmp.innerHTML = await file.text();
    const c = $("#presentation-container", tmp.content);
    if (!c)
      throw Error(
        "请选择 PPT Studio 导出的 HTML 项目，普通网页请用「插入本地 HTML」。",
      );
    return legacy(c, file.name.replace(/\.html?$/i, ""));
  }
  await until(packageTag);
  const assetsTag = ',"assets":{';
  // A long document may span multiple reads before its first media reference.
  while (!buffer.includes(endTag) && !buffer.includes(assetsTag)) {
    if (buffer.length > 32 * 1024 * 1024) throw damaged();
    await more();
  }
  const assetsAt = buffer.indexOf(assetsTag);
  if (
    file.size > BASE64_BLOCK &&
    assetsAt !== -1 &&
    (buffer.indexOf(endTag) < 0 || assetsAt < buffer.indexOf(endTag))
  ) {
    const data = JSON.parse((await until(assetsTag)) + "}");
    validate(data.doc);
    data.assets = Object.create(null);
    const count = refs(data.doc).size;
    for (let i = 0; i < count; i++) {
      const head = await until(";base64,");
      const match = /^"([\w-]+)":"data:([\w+./-]+)$/.exec(
        i ? head.slice(1) : head,
      );
      if (!match || (i && head[0] !== ",")) throw damaged();
      const chunks = [];
      for (;;) {
        const end = buffer.indexOf('"');
        if (end !== -1 && end <= BASE64_BLOCK) {
          chunks.push(decodePart(await until('"')));
          break;
        }
        if (buffer.length < BASE64_BLOCK) await more();
        else {
          chunks.push(decodePart(buffer.slice(0, BASE64_BLOCK)));
          buffer = buffer.slice(BASE64_BLOCK);
        }
      }
      data.assets[match[1]] = new Blob(chunks, { type: match[2] });
    }
    if ((await until(endTag)) !== "}}") throw damaged();
    return unpack(data);
  }
  const data = JSON.parse(await until(endTag));
  return unpack(data, async (i) => {
    const part = await until(endTag),
      tag = partTag(i);
    if (!part.startsWith(tag)) throw damaged();
    return part.slice(tag.length);
  });
}
async function importFile(file) {
  await persist();
  mediaJobs++;
  const original = D,
    version = generation;
  status("正在读取项目…");
  try {
    const doc = await readProject(file);
    if (original !== D) throw Error("当前项目已切换，请重新打开文件");
    if (version !== generation)
      throw Error("读取期间项目有新修改，请保存后重新导入。");
    if ((await switchDoc(doc)) === false) {
      status("已取消导入");
      return;
    }
    toast(`已打开 ${doc.pages.length} 页 · ${doc.name}`);
  } catch (e) {
    if (original === D) {
      status("导入失败，原项目保留", "error");
      const notice = $("#project-status");
      notice.title = "重新打开项目";
      notice.onclick = () => execute("import");
    }
    throw e;
  } finally {
    mediaJobs--;
  }
}
function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 45000);
}
async function exportHTML(mode = "edit", reuse = false) {
  endEdit();
  const doc = clone(D),
    keys = [...refs(doc)],
    blobs = keys.map((k) => media.get(k));
  if (blobs.some((b) => !b)) throw Error("存在缺失素材，请先运行演示检查。");
  const name =
    doc.name.replace(/[\\/:*?"<>|]/g, "_") +
    (mode === "show" ? " - 放映" : " - 项目") +
    ".html";
  const start = generation;
  let handle = reuse ? fileHandle : null;
  if (window.showSaveFilePicker && !handle)
    handle = await window.showSaveFilePicker({
      suggestedName: name,
      types: [
        { description: "PPT Studio HTML", accept: { "text/html": [".html"] } },
      ],
    });
  const pos = blankHTML.indexOf(packageTag) + packageTag.length;
  if (pos < packageTag.length)
    throw Error("无法定位项目内容，请重新打开编辑器");
  const prefix = blankHTML
    .slice(0, pos)
    .replace(/<title>.*?<\/title>/, () => `<title>${esc(doc.name)}</title>`);
  const download = [],
    out = handle ? await handle.createWritable() : null;
  const write = async (s) => {
    if (!out) {
      download.push(new Blob([s]));
      return;
    }
    for (let i = 0; i < s.length;) {
      let end = Math.min(i + BASE64_BLOCK, s.length);
      if (
        end < s.length &&
        s.charCodeAt(end - 1) >= 0xd800 &&
        s.charCodeAt(end - 1) <= 0xdbff
      )
        end--;
      await out.write(s.slice(i, end));
      i = end;
    }
  };
  try {
    // Retain the previous single-JSON format for small, backward-compatible files.
    const split = blobs.reduce((sum, b) => sum + b.size, 0) > MEDIA_BLOCK;
    const parts = keys.map((k, i) => [
      k,
      blobs[i].type || "application/octet-stream",
      blobs[i].size,
    ]);
    await write(
      prefix +
        (split
          ? plain({ mode, doc, parts })
          : '{"mode":"' + mode + '","doc":' + plain(doc) + ',"assets":{'),
    );
    let n = 0;
    for (const [i, k] of keys.entries()) {
      status(`正在导出 ${i + 1} / ${keys.length}`);
      const b = blobs[i];
      if (!split) {
        await write((i ? "," : "") + plain(k) + ":" + plain(await toData(b)));
        continue;
      }
      for (let j = 0; j < b.size; j += MEDIA_BLOCK) {
        const data = await toData(b.slice(j, j + MEDIA_BLOCK));
        await write(endTag + partTag(n++) + data.slice(data.indexOf(",") + 1));
      }
    }
    await write((split ? "" : "}}") + blankHTML.slice(pos));
    if (out) await out.close();
    else downloadBlob(new Blob(download, { type: "text/html" }), name);
    if (mode === "edit" && doc.id === D.id) {
      fileHandle = handle;
      if (start === generation) fileDirty = false;
    }
    status(
      fileDirty ? "文件有待保存修改" : out ? "文件已保存" : "已发起下载",
      fileDirty ? "pending" : "ok",
    );
    toast(
      `${mode === "show" ? "放映版" : "可编辑项目"}${out ? "已保存" : "已导出"}`,
    );
  } catch (e) {
    await out?.abort().catch(() => {});
    status("导出失败，请重试", "error");
    throw e;
  }
}
act.save = () => exportHTML("edit", true);
act.saveAs = () => exportHTML();
act.share = () => exportHTML("show");
window.addEventListener("beforeunload", (e) => {
  if (
    (db && saved !== generation) ||
    (!db && fileDirty) ||
    (fileHandle && fileDirty)
  ) {
    if (db) persist().catch(() => {});
    e.preventDefault();
    e.returnValue = "";
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && db && saved !== generation) persist().catch(report);
});
