function buildUI() {
  $("#brand").innerHTML =
    `<button id="project-menu" data-do="projectMenu" aria-label="项目菜单" title="项目菜单"><img src="${$('link[rel="icon"]').href}" alt="" draggable="false" width="32" height="32"><div><strong>PPT Studio</strong><span id="name"></span></div>${chev}</button>` +
    sep +
    ib("undo", "undo", "撤销 Ctrl Z") +
    ib("redo", "redo", "重做 Ctrl Y");
  $("#insert").innerHTML =
    btn("image", "图片", "photo") +
    btn("addText", "文字", "text", "新增文字", "", 'id="add-text-btn"') +
    btn("shape", "形状", "shape") +
    btn("mediaMenu", "媒体", "video", "视频、音乐、在线网页与 HTML") +
    btn(
      "timer",
      "计时器",
      "timer",
      "添加或编辑计时器",
      "",
      'id="add-timer-btn"',
    ) +
    btn("tools", "工具", "tool");
  $("#primary").innerHTML =
    ib("save", "save", "保存项目 Ctrl S", 'id="project-save-btn"') +
    btn(
      "exports",
      "导出",
      "export",
      "导出 HTML 或 PDF",
      "exportBtn",
      'id="save-btn"',
    ) +
    `<div class="playgroup">${btn("play", "放映", "play", "从当前页放映", "", 'id="play-mode-btn"')}${ib("playMenu", "down", "更多放映方式")}</div>`;
  $("#zoom-controls").innerHTML =
    ib("less", "minus", "缩小画布") +
    `<button data-do="fit" title="适应窗口" id="zoom-label">适应窗口</button>` +
    ib("more", "plus", "放大画布") +
    sep +
    ib("fit", "fit", "适应窗口");
  $("#status-area").insertAdjacentHTML(
    "beforeend",
    ib("help", "help", "快捷键") + ib("panel", "panel", "属性面板"),
  );
}
act.projectMenu = (el) =>
  pop(el, [
    ["projects", "我的项目", "folder"],
    ["newProject", "新建演示", "plus"],
    ["rename", "项目重命名", "pen"],
    ["import", "打开 / 导入项目", "file", "", 'id="project-import-btn"'],
    "-",
    ["save", "保存项目　Ctrl S", "save"],
    ["saveAs", "另存为…", "copy"],
    ["backup", "创建备份", "plus"],
    ["versions", "历史版本", "rotate"],
    "-",
    ["clear", "清空项目", "delete", "danger", 'id="clear-project-btn"'],
  ]);
act.exports = (el) =>
  pop(el, [
    ["saveAs", "可编辑项目 HTML", "file"],
    ["share", "纯放映 HTML", "play"],
    ["pdf", "导出 PDF…", "pdf"],
    "-",
    ["check", "放映前检查", "check"],
  ]);
act.mediaMenu = (el) =>
  pop(el, [
    ["video", "插入视频", "video", "", 'id="video-upload-btn"'],
    ["audio", "插入音乐", "note"],
    ["web", "插入在线网页", "web"],
    ["html", "插入本地 HTML", "html", "", 'id="html-upload-btn"'],
    ["batch", "批量图片建页", "photo"],
    "-",
    ["music", "本页音乐设置", "tool"],
  ]);
act.tools = (el) =>
  pop(el, [
    ["check", "放映前检查", "check"],
    ["overview", "页面总览", "grid"],
    ["batch", "批量图片建页", "photo"],
    ["templates", "个人模板", "layers"],
    ["projects", "我的项目", "folder"],
    ["music", "音乐设置", "note"],
    ["help", "快捷键与使用提示", "help"],
  ]);
act.playMenu = (el) =>
  pop(el, [
    ["playFirst", "从头放映", "play"],
    ["play", "从当前页放映", "play"],
    ["loop", "自动循环轮播", "rotate"],
    ["check", "放映前检查", "check"],
  ]);
act.rail = () => {
  document.body.classList.toggle("no-rail");
  requestAnimationFrame(layout);
};
act.panel = () => {
  document.body.classList.toggle("no-panel");
  requestAnimationFrame(layout);
};
function setZoom(v) {
  zoom = clamp(round(v), 0.3, 4);
  layout();
  shell.stage.scrollLeft =
    (shell.stage.scrollWidth - shell.stage.clientWidth) / 2;
  shell.stage.scrollTop =
    (shell.stage.scrollHeight - shell.stage.clientHeight) / 2;
}
act.less = () => setZoom(zoom - 0.1);
act.more = () => setZoom(zoom + 0.1);
act.fit = () => setZoom(1);
act.help = () =>
  dialog(
    "快捷键与使用提示",
    `<h3>编辑</h3><p>Ctrl / ⌘ + S 保存 HTML 文件　·　Z 撤销　·　Shift + Z 重做<br>Ctrl / ⌘ + D 创建副本　·　G 组合　·　Shift + G 取消组合<br>单击选中，双击空白处新增文字，双击文字或计时器可编辑。Shift 多选，拖动空白框选。<br>方向键微调，Shift 加速；Alt 暂停吸附。滚轮缩放素材。<br>拖动缩略图靠近列表上、下边缘可连续滚动。右键页面或图层查看操作。可直接粘贴截图或拖入文件。<br>「媒体 → 插入在线网页」可添加网址。编辑时点击网页输入框可打字，鼠标滚轮可上下浏览。自由调整时，选中网页后拖动「移动」手柄调整位置。</p><h3>放映</h3><p>空格 / → 下一步　·　← 上一步　·　输入页码 + Enter 跳页<br>在线网页用鼠标滚动，↑ / ↓ 翻页，计时器快捷键优先。网站不允许嵌入时，点右下角「···」选择「在浏览器中打开」。<br>Home / End 首页和末页　·　B / W 黑屏和白屏　·　M 静音<br>L 激光笔　·　P 画笔　·　E 清除　·　R 重置计时器<br>有计时器时，按 ↑ 只重置，不记成绩，也不清空记录。计时器未启动或已重置时，按 ↑ 返回上一页。<br>移动鼠标后点击右下角「···」打开放映工具，点空白处收起。<br>「媒体 → 插入音乐」可多选或追加。在音乐设置里拖动曲目排序，点曲目旁的「先停 / 直切」切换 ↓ 键动作。末首可先停或直接翻页。Page Down 同样适用。<br>想用鼠标按顺序控制音乐，可选「点击播放 → 停止 → 翻页」。<br>点「···」可切歌、播放、暂停、停止或分别调节各组音乐的音量，临时音量只对本次放映生效。<br>点击数字可开始、暂停或继续计时，移到数字上可重置。开启「放映时常显控制按钮」后，可直接点击计时和重置按钮。在「按钮配色」里可分别设置文字、图标、底色与底色不透明度。<br>新增、双击计时器或在右侧属性中打开「分组计时」。关闭时隐藏记录框，已有成绩会保留。<br>分组计时开启后，按 ↓ 开始，再按 ↓ 停表并记录用时，第三次按 ↓ 直接翻到下一页。想在本页计下一组，先按 ↑ 重置，再按 ↓ 开始。→ 继续演示。本页音乐可独立播放、同步启停或每组换歌。按 G 或点击记录按钮可记录并立即复位。点记录板右上角「···」或选中计时器后点「查看记录」，可复制、撤回、清空或写入本页。<br>普通计时页按下一步依次开始、暂停和翻页。要继续计时，请点击数字或「继续」。</p><h3>保存与分享</h3><p>网站自动保存到本机浏览器。换电脑编辑或放映请导出 HTML。分享或打印可选「导出 → 导出 PDF」，视频会显示为带角标的静态画面。独立文件的编辑需要手动保存，放映版不显示编辑工具。在线网页只保存网址，放映电脑需要联网。请仅使用可信的网址和文件。</p>`,
  );
function probe(blob, type) {
  return new Promise((resolve) => {
    const n = document.createElement(type),
      u = URL.createObjectURL(blob);
    let done = false;
    function finish(ok) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      URL.revokeObjectURL(u);
      n.removeAttribute("src");
      n.load();
      resolve(ok);
    }
    const timer = setTimeout(() => finish(false), 4500);
    n.preload = "metadata";
    n.onloadedmetadata = () => finish(true);
    n.onerror = () => finish(false);
    n.src = u;
  });
}
act.check = async () => {
  const doc = D;
  dialog("放映前检查", '<p id="progress">正在核对页面与素材…</p>');
  const progress = $("#progress");
  const warnings = [],
    cache = new Map();
  let count = 0;
  for (const [i, p] of doc.pages.entries()) {
    if (!progress.isConnected || !shell.modal.open) return;
    progress.textContent = `正在检查第 ${i + 1} / ${doc.pages.length} 页`;
    const warn = (s) => warnings.push([i, s]);
    if (!p.items.some((e) => !e.hidden) && p.bg === "#ffffff" && !p.gradient)
      warn("空白页或所有图层已隐藏");
    if (p.items.filter((e) => e.type === "timer").length > 1)
      warn("存在多个计时器");
    for (const e of p.items) {
      const b = frameBox(e),
        a = e.fill ? 0 : (e.rot * Math.PI) / 180,
        c = Math.abs(Math.cos(a)),
        s = Math.abs(Math.sin(a));
      if (
        !e.hidden &&
        (Math.abs(b.x - D.w / 2) + (b.w * c + b.h * s) / 2 > D.w / 2 + 0.5 ||
          Math.abs(b.y - D.h / 2) + (b.h * c + b.w * s) / 2 > D.h / 2 + 0.5)
      )
        warn(titleOf(e) + " 超出画布");
      if (e.action === "jump" && indexOfPage(e.target) < 0)
        warn("页面链接已失效");
      if (
        ["video", "timer", "reset", "toggle"].includes(e.action) &&
        !p.items.some((x) => x.id === e.target)
      )
        warn("点击动作缺少目标");
      if (e.action === "music" && !doc.tracks.some((t) => t.page === e.target))
        warn("音乐动作缺少目标");
      if (e.action === "link" && !/^https?:\/\/.+/i.test(e.link))
        warn("请检查网页地址");
      if (e.type === "video" && e.end && e.end <= e.start)
        warn("视频结束时间应晚于开始时间");
      if (e.type === "web" && !e.hidden) {
        const address = webAddress(e.href);
        if (!address) warn("在线网页地址无效");
        else
          warn(
            `${address.host} · ${address.protocol === "http:" ? "HTTP 可能被拦截，建议用 HTTPS。" : ""}在线网页需要联网，请在放映电脑上试播`,
          );
      }
      if (e.poster && !media.has(e.poster)) warn("视频封面缺失");
    }
    for (const t of doc.tracks.filter((t) => t.page === p.id)) {
      if (t.scope === "range" && indexOfPage(t.to) < i)
        warn("请重新设置音乐跨页范围");
      if (musicMode(t, p) === "timer" && !hasTimer(p))
        warn("音乐设为跟随计时器，本页没有可用的计时器，将在进页时播放");
      if (t.volume === 0) warn("音乐音量为零");
    }
    for (const e of [
      ...p.items.filter((x) => x.asset),
      ...doc.tracks.filter((t) => t.page === p.id).flatMap(songsOf),
    ]) {
      const b = media.get(e.asset);
      count++;
      if (!b) {
        warn((e.label || "媒体") + " 未找到");
        continue;
      }
      if (!cache.has(e.asset)) {
        let issue = "";
        if (e.type === "html") {
          const html = await b.text();
          if (
            /(?:src|href)\s*=\s*["'](?!#|data:)|url\(\s*['"]?https?:|\bfetch\s*\(/i.test(
              html,
            )
          )
            issue = "可能需要外部资源，请在目标设备试播";
        } else if (
          e.type === "image"
            ? !(await imageSize(e.asset)).valid
            : !(await probe(b, e.type || "audio"))
        )
          issue = "无法读取，建议在目标设备检查格式";
        cache.set(e.asset, issue);
      }
      if (cache.get(e.asset)) warn(`${e.label} · ${cache.get(e.asset)}`);
    }
  }
  if (!progress.isConnected) return;
  if ((db && generation !== saved) || (!db && fileDirty))
    warnings.push([idx, "有未保存的修改"]);
  if (D.pages.every((p) => p.skip)) warnings.push([0, "所有页面均已隐藏"]);
  progress.outerHTML = `<h3>${doc.pages.length} 页 · ${count} 个媒体引用 · ${warnings.length} 项提示</h3>${warnings.map(([i, msg]) => btn("locate", `${i + 1}　${msg}`, "right", "定位到问题页面", "issue", `data-at="${i}"`)).join("") || "<p>未发现明显问题。</p>"}<p class="hint">检查本机媒体可读性、画面边界和部分外部依赖，不代替现场试播。</p>`;
};
act.locate = (el) => {
  shell.modal.close();
  navigate(+el.dataset.at);
};
document.addEventListener("keydown", (ev) => {
  if (
    ev.isComposing ||
    ev.keyCode === 229 ||
    shell.modal.open ||
    document.body.classList.contains("boot")
  )
    return;
  const mod = ev.ctrlKey || ev.metaKey,
    k = ev.key.toLowerCase();
  if (present) {
    if (!mod && showKeys(ev)) ev.preventDefault();
    return;
  }
  if (viewer) return;
  if (k === "escape") {
    endEdit();
    closeMenu();
    select([]);
    brush = null;
    stopMedia();
    paint();
    return;
  }
  if (mod && k === "s") {
    ev.preventDefault();
    execute(ev.shiftKey ? "saveAs" : "save");
    return;
  }
  if (editable(ev.target)) return;
  if (mod) {
    const name = {
      z: ev.shiftKey ? "redo" : "undo",
      y: "redo",
      d: "duplicateItem",
      g: ev.shiftKey ? "ungroup" : "group",
    }[k];
    if (name) {
      ev.preventDefault();
      execute(name);
      return;
    }
    if (k === "a") {
      ev.preventDefault();
      select(
        pg()
          .items.filter((e) => !e.lock && !e.hidden)
          .map((e) => e.id),
      );
    }
    return;
  }
  if ((k === "delete" || k === "backspace") && sel.length) {
    ev.preventDefault();
    act.remove();
    return;
  }
  const item = sel.length === 1 && find(sel[0]);
  if (
    item?.type === "web" &&
    (item.fill || ev.target === shell.stage) &&
    ["arrowup", "arrowdown"].includes(k)
  ) {
    ev.preventDefault();
    if (!ev.repeat) navigate(idx + (k === "arrowdown" ? 1 : -1));
    return;
  }
  if (sel.length && k.startsWith("arrow")) {
    ev.preventDefault();
    const d = ev.shiftKey ? 10 : 1;
    selected()
      .filter((e) => !e.lock && !e.fill)
      .forEach((e) => {
        e.x += d * ((k === "arrowright") - (k === "arrowleft"));
        e.y += d * ((k === "arrowdown") - (k === "arrowup"));
      });
    commit("nudge:" + sel.join());
    return;
  }
  if (
    [
      "arrowright",
      "arrowdown",
      "pagedown",
      "arrowleft",
      "arrowup",
      "pageup",
    ].includes(k)
  ) {
    ev.preventDefault();
    navigate(
      idx + (["arrowright", "arrowdown", "pagedown"].includes(k) ? 1 : -1),
    );
  }
  if (k === "enter" && ev.target.dataset.page)
    navigate(+ev.target.dataset.page);
});
async function boot() {
  buildUI();
  for (const [size, cls] of [
    [960, "no-panel"],
    [690, "no-rail"],
  ]) {
    const mediaQuery = matchMedia(`(max-width:${size}px)`);
    let restore = false;
    const update = () => {
      if (mediaQuery.matches) {
        restore = !document.body.classList.contains(cls);
        document.body.classList.add(cls);
      } else if (restore) document.body.classList.remove(cls);
      requestAnimationFrame(layout);
    };
    mediaQuery.addEventListener("change", update);
    update();
  }
  standalone = hasPackage || location.protocol === "file:";
  if (hasPackage) {
    if (!initial) throw damaged();
    const content = JSON.parse(initial);
    initial = "";
    viewer = content.mode === "show";
    document.body.classList.toggle("waiting", viewer);
    await activate(await unpack(content));
    if (viewer) document.title = D.name === UNTITLED ? "PPT Studio" : D.name;
  } else if (!standalone) {
    db = await openDB();
    const savedId = await readDB("prefs", "last"),
      r = savedId ? await readDB("docs", savedId) : null;
    if (r) {
      const pos = await readDB("prefs", "position");
      const at =
        pos?.id === r.doc.id && pos.rev === r.rev
          ? r.doc.pages.findIndex((p) => p.id === pos.page)
          : -1;
      await activate(r.doc, at < 0 ? r.idx : at, r.rev);
    } else {
      const v1 = await migrate();
      if (v1) {
        await activate(v1.doc, v1.idx, 0, true);
        const tx = db.transaction("prefs", "readwrite");
        tx.objectStore("prefs").put(true, "migrated");
        await finished(tx);
      } else await activate(D);
    }
  } else await activate(D);
}
window.addEventListener("resize", () => {
  layout();
  scheduleThumb();
  closeMenu();
});
boot()
  .catch((e) => {
    db = null;
    if (hasPackage) {
      // Never present a broken project as a new, saveable blank slide.
      document.body.classList.remove("waiting");
      document.body.classList.add("open-failed");
      $("#loading").textContent =
        "项目未能完整打开。请保留原文件，用新版 PPT Studio 的「打开项目」重新导入，或尝试备份。";
      console.error(e);
      return;
    }
    status("未连接本机存档 · 请手动导出", "error");
    render();
    report(e);
  })
  .finally(() => {
    if (!document.body.classList.contains("open-failed")) {
      document.body.classList.remove("boot");
      layout();
    }
  });
