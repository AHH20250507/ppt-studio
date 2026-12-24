const textStyle = {
  size: 54,
  color: "#1d2433",
  weight: 500,
  family: "system-ui",
  align: "left",
  line: 1.25,
  spacing: 0,
  italic: false,
  underline: false,
  outline: 0,
  outlineColor: "#182335",
  shadow: "none",
  back: "",
  backAlpha: 100,
  radius: 0,
};
function addItem(e) {
  endEdit();
  e.base = e.w;
  pg().items.push(e);
  sel = [e.id];
  commit();
  return e;
}
function makeText(text = "双击输入文字") {
  const e = newItem("text", { ...textStyle, auto: true, text });
  fitText(e);
  if (e.w > D.w * 0.9) {
    e.w = D.w * 0.88;
    e.auto = false;
    fitText(e);
  }
  return e;
}
act.addText = () => {
  const e = addItem(makeText());
  beginEdit(e);
};
function beginEdit(e) {
  if (!e || e.lock || e.hidden || e.type !== "text") return;
  endEdit();
  editing = e.id;
  select([e.id]);
  const n = nodes.get(e.id);
  n.contentEditable = "plaintext-only";
  n.focus({ preventScroll: true });
  const range = document.createRange();
  range.selectNodeContents(n);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(range);
}
function endEdit() {
  if (!editing) return;
  const e = find(editing),
    n = nodes.get(editing);
  editing = "";
  if (n) {
    n.removeAttribute("contenteditable");
    getSelection()?.removeAllRanges();
  }
  if (e) {
    checkpoint("text:" + e.id);
    drawHandles();
    layers();
  }
}
shell.container.addEventListener("focusout", (ev) => {
  if (editing && ev.target === nodes.get(editing)) endEdit();
});
shell.container.addEventListener("input", (ev) => {
  if (!editing) return;
  const e = find(editing);
  if (!e) return;
  delete e.groupSource;
  e.text = ev.target.innerText.replace(/\r/g, "");
  fitText(e);
  styleNode(ev.target, e);
  commit("text:" + e.id, false);
});
act.clearStyle = () => {
  const e = current();
  Object.assign(e, textStyle);
  fitText(e);
  commit();
};
act.brush = () => {
  const e = current();
  brush = Object.fromEntries(
    Object.keys(textStyle).map((k) => [k, e[k] ?? textStyle[k]]),
  );
  toast("点击要套用格式的文字，Esc 取消");
};
for (const k of ["bold", "italic", "underline"])
  act[k] = () => {
    const e = current();
    if (k === "bold") e.weight = +e.weight >= 700 ? 400 : 700;
    else e[k] = !e[k];
    fitText(e);
    commit();
  };
act.shape = (el) =>
  pop(
    el,
    Object.entries({
      rect: "矩形",
      round: "圆角矩形",
      circle: "圆形",
      line: "直线",
      arrow: "箭头",
      mask: "半透明遮罩",
    }).map(([k, v]) => ["addShape", v, "shape", "", `data-kind="${k}"`]),
  );
act.addShape = (el) => {
  const kind = el.dataset.kind,
    mask = kind === "mask";
  addItem(
    newItem("shape", {
      kind,
      label: el.textContent,
      color: mask ? "#000000" : "#2877ed",
      w: mask ? D.w : kind === "circle" ? 260 : 400,
      h: mask ? D.h : kind === "line" ? 5 : kind === "arrow" ? 120 : 260,
      radius: kind === "round" ? 32 : 0,
      alpha: mask ? 38 : 100,
    }),
  );
};
function copies(items, offset = 0) {
  const map = new Map(items.map((e) => [e.id, uid()]));
  const groups = new Map();
  return clone(items).map((e) => {
    e.id = map.get(e.id);
    if (e.type === "timer") delete e.groupTimes;
    delete e.groupSource;
    if (e.group) {
      if (!groups.has(e.group)) groups.set(e.group, uid());
      e.group = groups.get(e.group);
    }
    if (map.has(e.target)) e.target = map.get(e.target);
    e.x += offset;
    e.y += offset;
    return e;
  });
}
function pasteItems(items, offset) {
  if (!items?.length) return;
  if (
    items.some((e) => e.type === "timer") &&
    pg().items.some((e) => e.type === "timer")
  )
    return toast("本页已有计时器，请双击修改或粘贴到其他页面");
  const a = copies(items, offset);
  pg().items.push(...a);
  sel = a.map((e) => e.id);
  commit();
}
function copyText() {
  return "PPT Studio · " + clipboard.map(titleOf).join("、");
}
act.copy = (button) => {
  if (!sel.length) return;
  clipboard = clone(selected());
  clipboard.from = pg().id;
  if (button)
    navigator.clipboard
      ?.writeText(copyText())
      .catch(() => toast("已复制，右键单击画布空白处粘贴"));
  toast("已复制，可在其他页面粘贴");
};
act.paste = () => pasteItems(clipboard, clipboard?.from === pg().id ? 28 : 0);
act.duplicateItem = () => pasteItems(selected(), 28);
act.remove = () => {
  if (!sel.length) return;
  const ids = new Set(
    selected()
      .filter((e) => !e.lock)
      .map((e) => e.id),
  );
  if (!ids.size) return toast("请先解锁图层");
  pg().items = pg().items.filter((e) => !ids.has(e.id));
  sel = [];
  commit();
};
for (const [a, key] of [
  ["visibility", "hidden"],
  ["lock", "lock"],
])
  act[a] = (el) => {
    const id = el?.closest("[data-layer]")?.dataset.layer;
    if (id) sel = [id];
    if (!current()) return;
    const v = !selected().some((e) => e[key]);
    selected().forEach((e) => (e[key] = v));
    commit();
  };
act.group = () => {
  const id = uid();
  selected().forEach((e) => (e.group = id));
  commit();
};
act.ungroup = () => {
  selected().forEach((e) => delete e.group);
  commit();
};
function groupFor(e) {
  return e.group
    ? pg()
        .items.filter((x) => x.group === e.group)
        .map((x) => x.id)
    : [e.id];
}
function pick(e, shift) {
  const ids = groupFor(e);
  if (!shift) select(ids);
  else
    select(
      sel.includes(e.id)
        ? sel.filter((id) => !ids.includes(id))
        : [...sel, ...ids],
    );
}
for (const k of ["top", "bottom", "up", "down"])
  act[k] = () => {
    const a = pg().items;
    const has = (e) => sel.includes(e.id);
    if (k === "top" || k === "bottom")
      a.sort(
        (x, y) => (Number(has(x)) - Number(has(y))) * (k === "top" ? 1 : -1),
      );
    else {
      const step = k === "up" ? 1 : -1;
      for (
        let i = step === 1 ? a.length - 2 : 1;
        i >= 0 && i < a.length && a[i + step];
        i -= step
      )
        if (has(a[i]) && !has(a[i + step]))
          [a[i], a[i + step]] = [a[i + step], a[i]];
    }
    commit();
  };
act.align = (el) => {
  const side = el.dataset.side,
    a = selected().filter((e) => !e.lock && !e.fill);
  if (!a.length) return;
  const b =
    a.length === 1 ? { x: D.w / 2, y: D.h / 2, w: D.w, h: D.h } : bounds(a);
  if (side.startsWith("d")) {
    if (a.length < 3) return toast("请至少选中 3 个元素");
    const k = side[1],
      sz = k === "x" ? "w" : "h";
    a.sort((l, r) => l[k] - r[k]);
    const gap = (b[sz] - a.reduce((n, e) => n + e[sz], 0)) / (a.length - 1);
    let start = b[k] - b[sz] / 2;
    for (const e of a) {
      e[k] = start + e[sz] / 2;
      start += e[sz] + gap;
    }
  } else
    for (const e of a) {
      const dx = (b.w - e.w) / 2,
        dy = (b.h - e.h) / 2;
      if (["l", "cx", "r"].includes(side))
        e.x = b.x + { l: -dx, cx: 0, r: dx }[side];
      else e.y = b.y + { t: -dy, cy: 0, b: dy }[side];
    }
  commit();
};
const layerMenu = () =>
  current()?.lock
    ? [
        ["lock", "解锁", "unlock"],
        ["visibility", current().hidden ? "显示" : "隐藏", "eye"],
      ]
    : [
        ["copy", "复制", "copy"],
        ["duplicateItem", "创建副本", "plus"],
        ["layerName", "重命名", "pen"],
        ["lock", current()?.lock ? "解锁" : "锁定", "lock"],
        ["visibility", current()?.hidden ? "显示" : "隐藏", "eye"],
        ["top", "置于顶层", "layers"],
        ["bottom", "置于底层", "layers"],
        current()?.type === "web" && ["editWeb", "修改网页地址", "web"],
        current()?.asset && ["replace", "替换素材", "photo"],
        current()?.type === "timer" && ["editTimer", "修改计时器", "timer"],
        "-",
        ["remove", "删除", "delete", "danger"],
      ];
act.layersMenu = (el) =>
  sel.length ? pop(el, layerMenu()) : toast("先选择一个图层");
act.layerName = () =>
  ask("图层名称", titleOf(current()), (val) => {
    current().label = val;
    commit();
  });
function insertPage(p, track) {
  endEdit();
  stopMedia();
  D.pages.splice(++idx, 0, p);
  if (track) D.tracks.push({ ...clone(track), page: p.id });
  sel = [];
  commit();
  $(".page-thumb.active")?.scrollIntoView({ block: "nearest" });
}
act.add = () => insertPage(page());
function insertTemplate(doc) {
  const p = clone(doc.pages[0]);
  p.id = uid();
  p.items = copies(p.items);
  rescalePage(p, D.w / doc.w, D.h / doc.h);
  insertPage(p, doc.tracks[0]);
}
act.duplicate = () => {
  const p = clone(pg());
  p.id = uid();
  p.name = pageTitle(pg()) + " 副本";
  p.items = copies(p.items);
  p.items.forEach((e) => {
    if (e.target === pg().id) e.target = p.id;
  });
  insertPage(p, mainTrack());
};
act.pageName = () =>
  ask("页面名称", pageTitle(pg()), (v) => {
    pg().name = v;
    commit();
  });
act.deletePage = () => {
  if (D.pages.length < 2) return toast("至少保留一页");
  confirmAction(
    "删除页面？",
    `将删除「${pageTitle(pg())}」及本页音乐，可通过撤销恢复。`,
    () => {
      stopMedia();
      D.tracks = D.tracks.filter((t) => t.page !== pg().id);
      D.pages.splice(idx, 1);
      idx = Math.min(idx, D.pages.length - 1);
      sel = [];
      commit();
    },
    "删除",
  );
};
act.renumber = () => {
  D.pages.forEach((p, i) => {
    if (!p.name || /^第\s*\d+\s*页$/.test(p.name)) p.name = "";
  });
  commit();
  toast("已按当前顺序编号，保留自定义标题");
};
act.skip = () => {
  pg().skip = !pg().skip;
  commit();
};
act.listMode = () => {
  listMode = !listMode;
  renderPages();
};
const pageMenu = () => [
  ["pageName", "重命名", "pen"],
  ["duplicate", "复制本页", "copy"],
  ["skip", pg().skip ? "取消隐藏" : "放映时跳过", "hide"],
  ["template", "存为个人模板", "plus"],
  ["templates", "插入个人模板", "folder"],
  "-",
  ["listMode", listMode ? "缩略图模式" : "紧凑列表", "pages"],
  ["renumber", "重新编号", "layers", "", 'id="renumber-pages-btn"'],
  ["deletePage", "删除页面", "delete", "danger", 'id="delete-page-btn"'],
];
act.pageMenu = (el) => pop(el, pageMenu());
let gridSelecting = false;
const pickedPages = new Set();
function toggleGrid(i) {
  const p = D.pages[i];
  if (pickedPages.has(p.id)) pickedPages.delete(p.id);
  else pickedPages.add(p.id);
  $(`[data-page="${i}"]`, shell.modal).classList.toggle(
    "picked",
    pickedPages.has(p.id),
  );
  $("#batch-count").textContent = `已选 ${pickedPages.size} 页`;
}
act.pickPages = () => {
  gridSelecting = true;
  pickedPages.clear();
  const grid = $(".overview", shell.modal);
  grid.classList.add("selecting");
  $("#grid-bar").innerHTML =
    '<b id="batch-count">已选 0 页</b>' +
    btn("hidePages", "隐藏") +
    btn("unhidePages", "显示") +
    btn("removePages", "删除", "", "删除选中页", "danger") +
    btn("overview", "完成");
};
function batchPages(op) {
  if (!pickedPages.size) return;
  const selectedPages = D.pages.filter((p) => pickedPages.has(p.id));
  if (op === "delete") {
    if (selectedPages.length === D.pages.length) {
      $("#batch-count").textContent = "请至少保留一页";
      return;
    }
    return confirmAction(
      "删除所选页面？",
      `将移除 ${selectedPages.length} 页及其音乐，可通过撤销恢复。`,
      () => {
        const original = pg();
        stopMedia();
        D.pages = D.pages.filter((p) => !pickedPages.has(p.id));
        D.tracks = D.tracks.filter((t) => !pickedPages.has(t.page));
        idx = D.pages.includes(original)
          ? D.pages.indexOf(original)
          : Math.min(idx, D.pages.length - 1);
        sel = [];
        commit();
      },
      "删除",
    );
  }
  selectedPages.forEach((p) => (p.skip = op === "hide"));
  commit();
  act.overview();
}
act.hidePages = () => batchPages("hide");
act.unhidePages = () => batchPages("show");
act.removePages = () => batchPages("delete");
act.overview = () => {
  if (present) setShowTools(false);
  gridSelecting = false;
  pickedPages.clear();
  dialog(
    present ? "跳转到页面" : "页面总览",
    `${present ? "" : `<div id="grid-bar" class="line"><small>拖动可调整顺序</small>${btn("pickPages", "批量选择", "check")}</div>`}<div class="overview">${pageRows(true)}</div>`,
    "",
    null,
    true,
  );
  $$("[data-thumb]", shell.modal).forEach((x) => observer.observe(x));
  $(".active", shell.modal)?.scrollIntoView({ block: "nearest" });
};
let sorting = null,
  dropMark = null;
const pageList = $("#page-list");
document.addEventListener("dragstart", (ev) => {
  const el = ev.target.closest?.("[data-layer],[data-page]");
  if (
    !el ||
    present ||
    (gridSelecting && shell.modal.open) ||
    (el.dataset.layer && find(el.dataset.layer)?.lock)
  )
    return;
  sorting = {
    inRail: pageList.contains(el),
    kind: el.dataset.layer ? "layer" : "page",
    value: el.dataset.layer || el.dataset.page,
  };
  if (sorting.inRail) pageList.classList.add("sorting");
  ev.dataTransfer.setData("text/plain", sorting.value);
  ev.dataTransfer.effectAllowed = "move";
});
function clearDrop() {
  dropMark?.classList.remove("before", "after");
  dropMark = null;
}
function markDrop(el, y) {
  if (!el) return clearDrop();
  const b = el.getBoundingClientRect();
  const side = y < b.top + b.height / 2 ? "before" : "after";
  if (el === dropMark && el.classList.contains(side)) return;
  clearDrop();
  el.classList.add(side);
  dropMark = el;
}
// Use the live row positions, not dragover.target: the pointer can stay
// still while the list scrolls, or land in the gap between two thumbnails.
function listRowAt(list, y) {
  const rows = list.children;
  let low = 0,
    high = rows.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (rows[mid].getBoundingClientRect().bottom < y) low = mid + 1;
    else high = mid;
  }
  return rows[low];
}
// Both native thumbnail drops and pointer-driven song sorting need to
// update their insertion marker even when the pointer stops moving.
function dragScroller(list, onScroll) {
  let frame = 0,
    last,
    distance,
    speed,
    y;
  function scroll(now) {
    frame = 0;
    const dt = clamp(now - last, 0, 50);
    last = now;
    // Retain fractional movement on displays with high refresh rates.
    distance += speed * dt;
    const delta = Math.trunc(distance);
    distance -= delta;
    list.scrollTop += delta;
    onScroll(y);
    const remaining =
      speed < 0
        ? list.scrollTop
        : list.scrollHeight - list.scrollTop - list.clientHeight;
    if (remaining > 0.5) frame = requestAnimationFrame(scroll);
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function follow(clientY) {
    y = clientY;
    const { top, bottom, height } = list.getBoundingClientRect();
    const edge = Math.min(64, height / 4);
    const near =
      clamp((y - bottom + edge) / edge, 0, 1) -
      clamp((top + edge - y) / edge, 0, 1);
    if (!near) return stop();
    speed = Math.sign(near) * (0.08 + 0.85 * near * near);
    if (!frame) {
      distance = 0;
      last = performance.now();
      frame = requestAnimationFrame(scroll);
    }
  }
  return { follow, stop };
}
const railScroll = dragScroller(pageList, (y) =>
  markDrop(listRowAt(pageList, y), y),
);
function sortTarget(ev) {
  if (sorting.inRail)
    return pageList.contains(ev.target)
      ? listRowAt(pageList, ev.clientY)
      : null;
  return ev.target.closest(`[data-${sorting.kind}]`);
}
function leaveSortArea() {
  railScroll.stop();
  clearDrop();
}
function endSort() {
  pageList.classList.remove("sorting");
  leaveSortArea();
  sorting = null;
}
pageList.addEventListener("dragleave", (ev) => {
  if (sorting?.inRail && !pageList.contains(ev.relatedTarget)) leaveSortArea();
});
function onSortOver(ev) {
  if (!sorting) return;
  const el = sortTarget(ev);
  if (!el) return leaveSortArea();
  ev.preventDefault();
  ev.dataTransfer.dropEffect = "move";
  markDrop(el, ev.clientY);
  if (sorting.inRail) railScroll.follow(ev.clientY);
}
document.addEventListener("dragenter", onSortOver);
document.addEventListener("dragover", onSortOver);
document.addEventListener("drop", (ev) => {
  if (!sorting) return;
  const { kind, value } = sorting;
  const el = sortTarget(ev);
  markDrop(el, ev.clientY);
  const after = el?.classList.contains("after");
  endSort();
  if (!el) return;
  ev.preventDefault();
  const a = kind === "page" ? D.pages : [...pg().items].reverse(),
    currentPage = pg();
  const from = kind === "page" ? +value : a.findIndex((e) => e.id === value);
  let to =
    kind === "page"
      ? +el.dataset.page
      : a.findIndex((e) => e.id === el.dataset.layer);
  if (after) to++;
  if (from < to) to--;
  if (from < 0 || from === to) return;
  a.splice(to, 0, ...a.splice(from, 1));
  if (kind === "page") idx = a.indexOf(currentPage);
  else pg().items = a.reverse();
  commit();
  if (shell.modal.open) act.overview();
});
document.addEventListener("dragend", endSort);
window.addEventListener("blur", endSort);
let lastPick = {};
document.addEventListener("click", (ev) => {
  const p = ev.target.closest("[data-page]"),
    a = ev.target.closest("[data-layer]");
  if (!p && (!a || ev.target.closest("button"))) return;
  const key = p ? "page:" + p.dataset.page : "item:" + a.dataset.layer;
  const rename =
    !present &&
    !ev.shiftKey &&
    lastPick.key === key &&
    performance.now() - lastPick.time < 400;
  lastPick = { key, time: performance.now() };
  if (p) {
    if (shell.modal.open && gridSelecting && !present) {
      toggleGrid(+p.dataset.page);
      return;
    }
    if (shell.modal.open) {
      shell.modal.close();
      lastPick = {};
    }
    navigate(+p.dataset.page);
    if (rename) act.pageName();
  } else if (a) {
    const item = find(a.dataset.layer);
    if (!item) return;
    if (rename) {
      select([item.id]);
      act.layerName();
    } else pick(item, ev.shiftKey);
  }
});
document.addEventListener("contextmenu", (ev) => {
  if (present || viewer || editing || shell.modal.open) return;
  const p = ev.target.closest("[data-page]"),
    a = ev.target.closest("[data-layer]"),
    e = find(
      ev.target.closest("[data-asset-id]")?.dataset.assetId || a?.dataset.layer,
    );
  if (!p && !e && !ev.target.closest("#stage")) return;
  ev.preventDefault();
  if (p) navigate(+p.dataset.page);
  if (e && !sel.includes(e.id)) select([e.id]);
  pop(
    null,
    p
      ? pageMenu()
      : e
        ? layerMenu()
        : [
            ["addText", "新增文字", "text"],
            ["image", "插入图片", "photo"],
            ["paste", "粘贴", "copy"],
            ["add", "新增页面", "plus"],
          ],
    { x: ev.clientX, y: ev.clientY },
  );
});
function point(ev) {
  const b = shell.surface.getBoundingClientRect();
  return { x: (ev.clientX - b.x) / ratio, y: (ev.clientY - b.y) / ratio };
}
function snap(b, dx, dy) {
  const others = [
    { x: D.w / 2, y: D.h / 2, w: D.w, h: D.h },
    ...pg().items.filter((e) => !sel.includes(e.id) && !e.hidden && !e.fill),
  ];
  const axis = (k, s, d) => {
    let best = 6 / ratio,
      line = null;
    for (const t of others)
      for (const v of [t[k], t[k] - t[s] / 2, t[k] + t[s] / 2])
        for (const u of [b[k], b[k] - b[s] / 2, b[k] + b[s] / 2]) {
          const diff = v - u - d;
          if (Math.abs(diff) < Math.abs(best)) {
            best = diff;
            line = v;
          }
        }
    if (line === null) return d;
    const n = document.createElement("em");
    n.className = "guide " + k;
    n.style[k === "x" ? "left" : "top"] = line * ratio + "px";
    shell.handles.append(n);
    return d + best;
  };
  return [axis("x", "w", dx), axis("y", "h", dy)];
}
function startDrag(ev) {
  if (
    present ||
    viewer ||
    ev.button !== 0 ||
    ev.target.closest(".interacting,button")
  )
    return;
  const h = ev.target.closest("[data-h]")?.dataset.h,
    e = find(ev.target.closest(".item")?.dataset.assetId);
  if (editing && e?.id === editing) return;
  endEdit();
  const start = point(ev);
  if (h === "rotate" && ev.detail === 2) {
    selected().forEach((x) => (x.rot = 0));
    commit();
    return;
  }
  if (!h && e) {
    if (e.lock) {
      select([]);
      return;
    }
    if (brush && e.type === "text") {
      Object.assign(e, brush);
      brush = null;
      fitText(e);
      commit();
      return;
    }
    if (ev.shiftKey || !sel.includes(e.id)) pick(e, ev.shiftKey);
    if (!sel.includes(e.id) || e.fill || e.lock) return;
  }
  if (!h && !e) {
    if (!ev.shiftKey) select([]);
    drag = { kind: "marquee", start, prev: [...sel] };
  } else {
    const a = selected();
    if (!a.length || a.some((x) => x.lock || x.fill)) return;
    ev.preventDefault();
    drag = {
      start,
      kind: h || "move",
      items: clone(a),
      b: bounds(a),
      moved: false,
    };
  }
  // Keep mousemove and mouseup in the editor even when crossing a live site.
  shell.stage.classList.add("dragging");
}
function dragMove(ev) {
  if (!drag) return;
  const { start, kind, items, b } = drag,
    pt = point(ev);
  let dx = pt.x - start.x,
    dy = pt.y - start.y;
  if (!drag.moved && Math.hypot(dx, dy) * ratio < 3) return;
  drag.moved = true;
  if (kind === "marquee") {
    const x = Math.min(start.x, pt.x),
      y = Math.min(start.y, pt.y),
      w = Math.abs(dx),
      h = Math.abs(dy);
    shell.handles.innerHTML = `<div class="marquee" style="left:${x * ratio}px;top:${y * ratio}px;width:${w * ratio}px;height:${h * ratio}px"></div>`;
    sel = [
      ...new Set([
        ...drag.prev,
        ...pg()
          .items.filter(
            (e) =>
              !e.lock &&
              !e.hidden &&
              !e.fill &&
              e.x + e.w / 2 > x &&
              e.x - e.w / 2 < x + w &&
              e.y + e.h / 2 > y &&
              e.y - e.h / 2 < y + h,
          )
          .flatMap(groupFor),
      ]),
    ];
    return;
  }
  shell.handles.replaceChildren();
  if (kind === "move" && !ev.altKey) [dx, dy] = snap(b, dx, dy);
  let theta =
    Math.atan2(pt.y - b.y, pt.x - b.x) -
    Math.atan2(start.y - b.y, start.x - b.x);
  if (kind === "rotate") {
    const base = items.length === 1 ? items[0].rot : 0;
    const deg = base + (theta * 180) / Math.PI,
      nearest = Math.round(deg / 45) * 45;
    if (ev.shiftKey || Math.abs(nearest - deg) < 3)
      theta = ((nearest - base) * Math.PI) / 180;
  }
  const ax = kind.includes("e") ? 1 : kind.includes("w") ? -1 : 0,
    ay = kind.includes("s") ? 1 : kind.includes("n") ? -1 : 0;
  const rad = items.length === 1 ? (items[0].rot * Math.PI) / 180 : 0,
    cos = Math.cos(rad),
    sin = Math.sin(rad);
  let fx = clamp(1 + (ax * (dx * cos + dy * sin)) / b.w, 0.02, 30),
    fy = clamp(1 + (ay * (dy * cos - dx * sin)) / b.h, 0.02, 30);
  if ((ax && ay && !ev.shiftKey) || items.some((e) => e.type === "timer"))
    fx = fy = Math.abs(fx - 1) > Math.abs(fy - 1) ? fx : fy;
  for (const orig of items) {
    const e = find(orig.id),
      x = orig.x - b.x,
      y = orig.y - b.y;
    if (kind === "move") {
      e.x = orig.x + dx;
      e.y = orig.y + dy;
    } else if (kind === "rotate") {
      e.rot = round(orig.rot + (theta * 180) / Math.PI);
      e.x = b.x + x * Math.cos(theta) - y * Math.sin(theta);
      e.y = b.y + x * Math.sin(theta) + y * Math.cos(theta);
    } else {
      const u = (ax * b.w * (fx - 1)) / 2,
        v = (ay * b.h * (fy - 1)) / 2;
      e.x = b.x + x * fx + u * cos - v * sin;
      e.y = b.y + y * fy + u * sin + v * cos;
      e.w = Math.max(3, orig.w * fx);
      e.h = Math.max(3, orig.h * fy);
      if (e.size)
        e.size = Math.max(3, orig.size * (e.type === "timer" ? fx : fy));
      if (e.type === "text" && ax && !ay) {
        e.auto = false;
        fitText(e);
      }
      if (e.type === "image" && fx !== fy) e.fit = "fill";
    }
    const node = nodes.get(e.id);
    styleNode(node, e);
    if (e.type === "html") {
      const hit = $(`.frame-shield[data-asset-id="${e.id}"]`);
      if (hit) placeShield(node, hit);
    }
  }
  const guides = $$(".guide", shell.handles);
  drawHandles();
  shell.handles.append(...guides);
}
function finishDrag() {
  shell.stage.classList.remove("dragging");
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.moved && d.kind !== "marquee") commit();
  else if (d.kind === "marquee") select(sel);
}
shell.stage.addEventListener("mousedown", startDrag);
document.addEventListener("mousemove", dragMove);
document.addEventListener("mouseup", finishDrag);
window.addEventListener("blur", finishDrag);
shell.stage.addEventListener("dblclick", (ev) => {
  if (present || viewer) return;
  const e = find(ev.target.closest(".item")?.dataset.assetId);
  if (!e && ev.target.closest(".slide") && !editing) {
    const pt = point(ev);
    const t = makeText();
    t.x = clamp(pt.x, t.w / 2, D.w - t.w / 2);
    t.y = clamp(pt.y, t.h / 2, D.h - t.h / 2);
    beginEdit(addItem(t));
    return;
  }
  if (!e || e.lock) return;
  select([e.id]);
  if (e.type === "text") beginEdit(e);
  if (e.type === "timer") act.editTimer();
  if (e.type === "image") act.crop();
  if (e.type === "html") act.interact();
  if (e.type === "video") act.testVideo();
});
shell.stage.addEventListener(
  "wheel",
  (ev) => {
    if (present || viewer || editing) return;
    const e = find(ev.target.closest(".item")?.dataset.assetId);
    if (ev.ctrlKey || ev.metaKey) {
      ev.preventDefault();
      setZoom(zoom * (ev.deltaY > 0 ? 0.9 : 1.1));
      return;
    }
    if (!e || e.fill || e.lock || e.type === "web") return;
    ev.preventDefault();
    if (!sel.includes(e.id)) select([e.id]);
    const w = clamp(
      e.w + (e.base || e.w) * (ev.deltaY > 0 ? -0.05 : 0.05),
      5,
      (e.base || e.w) * 10,
    );
    if (e.type === "text") e.size *= w / e.w;
    sizeItem(e, w, (e.h * w) / e.w);
    paint();
    inspector();
    commit("wheel:" + e.id, false);
  },
  { passive: false },
);
