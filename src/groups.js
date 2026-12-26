// Keep the per-round policy on the timer. Music may be added before or
// after the timer, and switching off groups restores normal playlist cues.
const groupMusicModes = {
  independent: "独立播放",
  sync: "同步启停",
  rotate: "每组换歌",
};
function groupTimer() {
  return pg().items.find(
    (e) => e.type === "timer" && e.showGroups && !e.hidden,
  );
}
function groupMusicMode(e, t = mainTrack()) {
  if (Object.hasOwn(groupMusicModes, e?.groupMusic)) return e.groupMusic;
  return t?.scope === "page" && musicMode(t) !== "timer"
    ? "independent"
    : "sync";
}
function groupPlayback(t) {
  if (t?.scope !== "page" || t.page !== pg().id) return "";
  const e = groupTimer();
  return e ? groupMusicMode(e, t) : "";
}
function groupModeHint(enabled, count) {
  if (enabled) return "↓ 开始 / 停表记录 / 翻页　↑ 重置";
  return count ? `普通计时，保留 ${count} 组成绩` : "普通计时，不自动记录";
}
// The dialog stages edits in its form; the inspector writes them immediately.
function groupSettings(e, inDialog = false) {
  const bind = inDialog ? "name" : "data-field";
  const hint = inDialog ? "timer-hint" : "group-mode-hint";
  return `<div class="timer-group-options">
    <label class="switch"><span>分组计时</span>
      <small id="${hint}">${groupModeHint(e.showGroups, groupTimes(e).length)}</small>
      <input type="checkbox" ${bind}="showGroups" aria-label="分组计时" aria-describedby="${hint}" ${e.showGroups ? "checked" : ""}>
    </label>
    <label ${e.showGroups ? "" : "hidden"}>本页音乐<select ${bind}="groupMusic">${opts(groupMusicModes, groupMusicMode(e))}</select></label>
  </div>`;
}
// Results belong to the timer. The editor and the live show have separate
// panel states: moving or folding the preview must not change the show keys.
let groupViews = new WeakMap();
const previewViews = new WeakMap();
let previewBoard;
const groupBoard = document.createElement("div");
groupBoard.id = "group-board";
groupBoard.className = "interacting";
groupBoard.hidden = true;
shell.surface.append(groupBoard);
function groupTimes(e) {
  return Array.isArray(e?.groupTimes)
    ? e.groupTimes.filter((n) => Number.isSafeInteger(n) && n >= 0)
    : [];
}
function groupTime(ms) {
  const cs = Math.round(ms / 10);
  return (
    clockText(Math.floor(cs / 100)) + "." + String(cs % 100).padStart(2, "0")
  );
}
function groupLines(times) {
  return times.map((ms, i) => `第 ${i + 1} 组　${groupTime(ms)}`);
}
function groupView(e) {
  if (!present) {
    if (!previewViews.has(e)) previewViews.set(e, { open: true });
    return previewViews.get(e);
  }
  if (!groupViews.has(e)) {
    const written = pg().items.some(
      (item) => item.groupSource === e.id && !item.hidden,
    );
    groupViews.set(e, { open: !!e.showGroups && !written });
  }
  return groupViews.get(e);
}
function groupKeys(e = timerHere()) {
  return !!e && (e.showGroups || groupView(e).open);
}
function stepGroup(e) {
  setShowTools(false);
  if (auto) act.autoPlay();
  if (clock?.id !== e.id || clock.state === "ready") return toggleClock();
  // A saved result stays on screen until an explicit reset or a slide change.
  if (clock.state === "recorded") return nextPage();
  recordGroup(true);
}
function placeGroupBoard(scroll = true) {
  if (groupBoard.hidden) return;
  const e = timerHere();
  if (!e) return;
  const view = groupView(e);
  const margin = present ? 16 : shell.surface.clientHeight < 240 ? 6 : 10;
  const { clientWidth: width, clientHeight: height } = shell.surface;
  const dx = Math.max(0, width - groupBoard.offsetWidth - 2 * margin);
  if (!present) {
    // On small canvases limit the list, not the timer. Keep the newest
    // results accessible by scrolling even when the timer is very large.
    const gap = Math.max(e.y - e.h / 2, D.h - e.y - e.h / 2) * ratio;
    groupBoard.style.setProperty(
      "--preview-space",
      Math.max(58, gap - 2 * margin) + "px",
    );
  }
  const dy = Math.max(0, height - groupBoard.offsetHeight - 2 * margin);
  const move = (x, y) => {
    groupBoard.style.left = margin + x * dx + "px";
    groupBoard.style.top = margin + y * dy + "px";
  };
  // Keep the latest result visible after a change of screen size.
  const list = $(".group-list", groupBoard);
  if (scroll) list.scrollTop = list.scrollHeight;
  // On later rounds, leave an already written result visible. An explicit
  // drag always takes priority over the initial corner choice.
  const snapshot = pg().items.find(
    (item) => item.groupSource === e.id && visibility(item),
  );
  const right = e.x <= D.w / 2;
  const besideNote =
    snapshot && (right ? snapshot.x > D.w / 2 : snapshot.x <= D.w / 2);
  const below = besideNote ? snapshot.y < D.h / 2 : !present && e.y < D.h / 2;
  move(view.x ?? Number(right), view.y ?? (below ? 1 : 0));
  const handle = $(".group-head", groupBoard);
  handle.onpointerdown = (ev) => {
    if (!ev.isPrimary || ev.button !== 0 || ev.target.closest("button")) return;
    const left = groupBoard.offsetLeft - margin,
      top = groupBoard.offsetTop - margin;
    handle.setPointerCapture(ev.pointerId);
    handle.onpointermove = (p) => {
      if (p.pointerId !== ev.pointerId) return;
      view.x = clamp((left + p.clientX - ev.clientX) / (dx || 1), 0, 1);
      view.y = clamp((top + p.clientY - ev.clientY) / (dy || 1), 0, 1);
      move(view.x, view.y);
    };
    handle.onlostpointercapture = () => (handle.onpointermove = null);
  };
}
function syncGroupButton() {
  const b = $('[data-do="recordGroup"]', groupBoard);
  if (!b) return;
  b.disabled = !clock || clock.state === "ready" || clock.state === "recorded";
  const hint = $(".group-hint", groupBoard);
  if (clock?.state === "recorded")
    hint.textContent =
      locate(idx + 1, 1) >= 0 ? "↓ 下一页 · ↑ 重置" : "已到最后一页 · ↑ 重置";
  else if (!b.disabled) hint.textContent = "↓ 停表并记录 · ↑ 重置";
  else
    hint.textContent =
      locate(idx - 1, -1) >= 0
        ? "↓ 开始 · ↑ 上一页 · → 下一步"
        : "↓ 开始计时 · → 下一步";
}
function refreshGroupBoard() {
  const e = (present || !viewer) && timerHere();
  const view = e && groupView(e);
  groupBoard.hidden = !e || (present ? !view.open : !e.showGroups);
  if (groupBoard.hidden) {
    // Re-enabling the mode reveals saved results even if previously folded.
    if (!present && view) view.open = true;
    previewBoard = null;
    if (groupBoard.firstChild) groupBoard.replaceChildren();
    return;
  }
  // paint() can run on every pointer move. Preserve focus and scroll position
  // while editing unrelated layers. Score changes replace the array.
  if (
    previewBoard?.view === view &&
    previewBoard.scores === e.groupTimes &&
    previewBoard.open === view.open
  ) {
    placeGroupBoard(false);
    return;
  }
  previewBoard = present
    ? null
    : { view, scores: e.groupTimes, open: view.open };
  const times = groupTimes(e);
  const toggle = present
    ? ib("toggleGroups", "close", "收起分组记录")
    : ib(
        "toggleGroups",
        view.open ? "minus" : "down",
        view.open ? "收起分组记录" : "展开分组记录",
        `aria-expanded="${view.open}"`,
      );
  groupBoard.innerHTML = `
    <div class="group-head" title="拖动调整位置">${icon("grip", 16)}<b>分组用时</b>
      ${times.length ? ib("manageGroups", "more", "管理分组记录") : ""}${toggle}
    </div>
    <div class="group-list" role="list" aria-label="分组用时" ${view.open ? "" : "hidden"}>${times.map((ms, i) => `<div role="listitem"><span>第 ${i + 1} 组</span><b>${groupTime(ms)}</b></div>`).join("")}</div>
    ${present ? btn("recordGroup", `记录第 ${times.length + 1} 组`, "check", "记录本组并复位 (G)", "primary") + '<small class="group-hint"></small>' : view.open && !times.length ? '<span class="group-empty">暂无记录</span>' : ""}`;
  syncGroupButton();
  placeGroupBoard();
}
act.toggleGroups = () => {
  const e = timerHere();
  if (!e) return;
  if (present) setShowTools(false);
  const view = groupView(e);
  view.open = !view.open;
  refreshGroupBoard();
};
function saveGroupChange() {
  // Avoid a full render: it would reset the clock display, animation steps
  // or video players. A view-only HTML keeps changes in memory only.
  if (!viewer) commit("", !present);
  if (present) refreshGroupBoard();
}
act.recordGroup = () => recordGroup(false);
function recordGroup(hold) {
  const e = present && timerHere();
  if (!e) return;
  setShowTools(false);
  groupView(e).open = true;
  if (!clock || clock.id !== e.id || clock.state === "ready") {
    refreshGroupBoard();
    return toast("请先开始计时");
  }
  if (clock.state === "recorded") {
    refreshGroupBoard();
    return toast("本组已记录，按 ↑ 重置后可开始下一组");
  }
  // Record elapsed time, never the countdown's remaining whole seconds.
  const ms = elapsed();
  const value = e.up ? ms : Math.min(ms, e.seconds * 1000);
  e.groupTimes = [...groupTimes(e), Math.round(value)];
  if (auto) act.autoPlay();
  if (hold) {
    // ↓ leaves the final reading on screen. A recorded clock, unlike
    // a paused one, cannot resume or save that same result twice.
    clearTimeout(tickId);
    clock.value = value;
    clock.state = "recorded";
    paintClock(e);
    if (syncMusic(mainTrack())) resetPlaylist(mainTrack());
  } else toggleClock(true);
  saveGroupChange();
}

// A snapshot is an ordinary editable text layer, so it also works in PDFs,
// thumbnails and slides without a timer. It does not change on later resets.
function writeGroups(e, times, existing) {
  const lines = groupLines(times);
  const columns = Math.ceil(Math.sqrt(lines.length / 20));
  const rows = Math.ceil(lines.length / columns);
  const note =
    existing ||
    newItem("text", {
      ...textStyle,
      groupSource: e.id,
      weight: 500,
      line: 1.65,
      size: D.h * 0.036,
      color: "#182337",
      back: "#f1f5fb",
      backAlpha: 96,
      radius: 14,
    });
  note.text = Array.from({ length: rows }, (_, i) => {
    const row = Array.from({ length: columns }, (_, j) => lines[i + rows * j]);
    return ` ${row.filter(Boolean).join("　　 ")} `;
  }).join("\n");
  const top = note.y - note.h / 2;
  note.auto = true;
  note.size = Math.max(
    1,
    Math.min(note.size, (D.h * 0.8 - 16) / (rows * note.line)),
  );
  fitText(note);
  const maxWidth = D.w * (columns === 1 ? 0.33 : 0.88);
  if (note.w > maxWidth) {
    note.size = Math.max(1, (note.size * (maxWidth - 22)) / (note.w - 22));
    fitText(note);
  }
  if (existing) {
    note.x = clamp(note.x, note.w / 2, D.w - note.w / 2);
    note.y = clamp(top + note.h / 2, note.h / 2, D.h - note.h / 2);
  } else {
    note.x = e.x > D.w / 2 ? D.w * 0.04 + note.w / 2 : D.w * 0.96 - note.w / 2;
    note.y = D.h * 0.05 + note.h / 2;
    pg().items.push(note);
  }
  note.base = note.w;
  if (present) {
    groupView(e).open = false;
    const node = liveNode(note);
    styleNode(node, note);
    node.style.zIndex = pg().items.indexOf(note) * 2 + 1;
    if (!node.isConnected) fronts.get(pg().id).append(node);
  } else sel = [note.id];
  saveGroupChange();
}
act.manageGroups = (button) => {
  const e = present || groupBoard.contains(button) ? timerHere() : current();
  const times = groupTimes(e);
  if (!times.length) return;
  // Updating a result must not cover it with another copy. Manual edits
  // detach the text, so a later write never overwrites a custom caption.
  const existing = pg().items.find(
    (item) =>
      item.type === "text" &&
      item.groupSource === e.id &&
      !item.lock &&
      !item.hidden &&
      (!present || visibility(item)),
  );
  dialog(
    `分组记录 · ${times.length} 组`,
    `<textarea id="group-text" rows="${clamp(times.length, 3, 8)}" aria-label="分组记录" readonly>${groupLines(times).join("\n")}</textarea>
     <div class="buttons">${btn("copyGroups", "复制记录", "copy")}${btn("undoGroup", "撤回上组", "undo")}${btn("clearGroups", "清空记录", "delete", "清空记录", "danger")}</div>
     <small>${viewer ? "放映版仅在当前窗口保留新记录，关闭前请复制。" : "写入后可像普通文字一样移动、编辑或导出 PDF。清空记录不会删除已写入的文字。"}</small>`,
    viewer ? "" : existing ? "更新本页记录" : "写入本页",
    () => writeGroups(e, times, existing),
  );
  act.copyGroups = async (button) => {
    const field = $("#group-text");
    field.focus();
    field.select();
    try {
      await navigator.clipboard.writeText(field.value);
      button.textContent = "已复制";
    } catch {
      button.textContent = "请手动复制";
    }
  };
  act.undoGroup = () => {
    e.groupTimes = times.slice(0, -1);
    shell.modal.close();
    saveGroupChange();
  };
  act.clearGroups = () =>
    confirmAction(
      "清空分组记录？",
      `仅清空本页计时器的 ${times.length} 组记录，不会重置正在进行的计时。`,
      () => {
        e.groupTimes = [];
        saveGroupChange();
      },
      "清空",
    );
};
