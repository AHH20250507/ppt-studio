const accept = {
  img: "image/*",
  video: "video/*",
  html: ".html,.htm,text/html",
  audio: "audio/*",
  project: ".html,.htm,text/html",
  batch: "image/*",
  poster: "image/*",
};
$("#inputs").innerHTML = Object.entries(accept)
  .map(
    ([k, v]) =>
      `<input hidden id="${k === "project" ? "project-import" : k + "-upload"}-input" type="file" accept="${v}" data-type="${k}" ${["img", "batch", "audio"].includes(k) ? "multiple" : ""}>`,
  )
  .join("");
let intended = null;
function pickFile(k, opts = {}) {
  intended = opts;
  $(`[data-type="${k}"]`, $("#inputs")).click();
}
for (const [a, k] of Object.entries({
  image: "img",
  video: "video",
  html: "html",
  audio: "audio",
  import: "project",
  batch: "batch",
  videoPoster: "poster",
}))
  act[a] = () => pickFile(k);
act.backgroundPic = () => pickFile("img", { background: true });
act.backgroundVideo = () => pickFile("video", { background: true });
act.replace = () =>
  pickFile(current().type === "image" ? "img" : current().type, {
    replace: current().id,
  });
function imageSize(key) {
  return new Promise((resolve) => {
    if (!url(key)) return resolve({ w: 400, h: 240 });
    const i = new Image();
    i.onload = () =>
      resolve({
        w: i.naturalWidth || 400,
        h: i.naturalHeight || 240,
        valid: true,
      });
    i.onerror = () => resolve({ w: 400, h: 240 });
    i.src = url(key);
  });
}
const kindOf = (f) =>
  f.type.startsWith("image/")
    ? "image"
    : f.type.startsWith("audio/")
      ? "audio"
      : f.type.startsWith("video/")
        ? "video"
        : /\.html?$/i.test(f.name)
          ? "html"
          : "";
async function fileElement(f) {
  const type = kindOf(f);
  if (!type || !f.size) throw Error(`无法读取 ${f.name}`);
  const asset = register(f);
  let props = { w: D.w * 0.5, h: D.w * 0.28125, radius: 12, shadow: "none" };
  if (type === "image") {
    const s = await imageSize(asset);
    if (!s.valid) throw Error("无法读取图片：" + f.name);
    const k = Math.min(1, (D.w * 0.68) / s.w, (D.h * 0.68) / s.h);
    props.w = s.w * k;
    props.h = s.h * k;
  }
  if (type === "video")
    Object.assign(props, { controls: false, startMode: "click", volume: 100 });
  return newItem(type, { asset, label: f.name, ...props, base: props.w });
}
async function insertFiles(files, options = {}) {
  const target = pg();
  const a = [];
  mediaJobs++;
  try {
    for (const [i, f] of files.entries()) {
      if (files.length > 1) status(`读取素材 ${i + 1} / ${files.length}`);
      const e = await fileElement(f);
      if (pg() !== target) throw Error("目标页面已切换，已停止插入");
      if (e.type === "audio") {
        setAudio(e.asset, e.label);
        continue;
      }
      if (options.replace) {
        stopMedia();
        const item = find(options.replace);
        if (item && item.type === e.type) {
          item.asset = e.asset;
          item.label = e.label;
          delete item.poster;
        }
        break;
      }
      if (options.background) {
        stopMedia();
        setBackground(e);
        break;
      }
      if (options.split) {
        const p = page();
        p.name = f.name.replace(/\.[^.]+$/, "");
        e.fill = options.fit || "contain";
        if (e.type === "video") e.startMode = "auto";
        p.items = [e];
        a.push(p);
      } else {
        if (files.length > 1) {
          e.x += 18 * i;
          e.y += 18 * i;
        }
        pg().items.push(e);
        a.push(e);
      }
    }
  } finally {
    mediaJobs--;
    if (pg() === target) {
      if (options.split && a.length) {
        stopMedia();
        const replace =
          !pg().items.length &&
          !mainTrack() &&
          !pg().name &&
          D.pages.length === 1;
        D.pages.splice(replace ? 0 : ++idx, replace ? 1 : 0, ...a);
        sel = [];
      } else if (a.length) sel = a.map((e) => e.id);
      commit();
      if (
        mainTrack()?.more?.length &&
        files.every((f) => kindOf(f) === "audio")
      ) {
        toast(
          `本页共 ${mainTrack().more.length + 1} 首音乐，可在「音乐设置」中调整顺序和 ↓ 键动作`,
        );
      }
      if (options.split)
        $(".page-thumb.active")?.scrollIntoView({ block: "nearest" });
    }
  }
}
function batchDialog(files) {
  if (files.every((f) => kindOf(f) === "audio"))
    return insertFiles(files).catch(report);
  const ordered = [...files].sort((a, b) =>
    a.name.localeCompare(b.name, "zh-CN", { numeric: true }),
  );
  dialog(
    "批量插入素材",
    `<p>${ordered.length} 个文件 · 按文件名排序，可调整顺序</p><label>插入方式<select name="mode">${opts({ contain: "每个文件生成一页 · 完整显示", cover: "每个文件生成一页 · 裁切铺满", same: "全部插入当前页面" }, "contain")}</select></label><div id="batch-list"></div>`,
    "插入",
    async (d) => {
      await insertFiles(ordered, { split: d.mode !== "same", fit: d.mode });
    },
  );
  function refresh() {
    const list = $("#batch-list");
    list.innerHTML = ordered
      .map(
        (f, i) =>
          `<div class="line" data-n="${i}">${kindOf(f) === "image" ? `<img alt="" width="68" height="44" style="object-fit:contain">` : icon("file")}<span>${esc(f.name)}</span>${btn("sortUp", "↑")}${btn("sortDown", "↓")}</div>`,
      )
      .join("");
    $$("img", list).forEach((img) => {
      const u = URL.createObjectURL(ordered[+img.parentNode.dataset.n]);
      img.onload = img.onerror = () => URL.revokeObjectURL(u);
      img.src = u;
    });
  }
  function sort(el, dir) {
    const i = +el.parentNode.dataset.n;
    if (ordered[i + dir]) {
      ordered.splice(i + dir, 0, ...ordered.splice(i, 1));
      refresh();
    }
  }
  act.sortUp = (el) => sort(el, -1);
  act.sortDown = (el) => sort(el, 1);
  refresh();
}
$("#inputs").onchange = async (ev) => {
  const input = ev.target,
    files = [...input.files],
    f = files[0],
    k = input.dataset.type,
    options = intended || {};
  input.value = "";
  intended = null;
  if (!f) return;
  try {
    if (k === "project") await importFile(f);
    else if (k === "poster" && current()) {
      current().poster = register(f);
      commit();
    } else if (
      (k === "batch" || files.length > 1) &&
      !options.replace &&
      !options.background
    )
      batchDialog(files);
    else await insertFiles(files, options);
  } catch (err) {
    report(err);
  }
};
shell.stage.addEventListener("dragover", (ev) => {
  if (present || viewer || !ev.dataTransfer.types.includes("Files")) return;
  ev.preventDefault();
  shell.stage.classList.add("drop");
});
shell.stage.addEventListener("dragleave", (ev) => {
  if (!shell.stage.contains(ev.relatedTarget))
    shell.stage.classList.remove("drop");
});
shell.stage.addEventListener("drop", (ev) => {
  shell.stage.classList.remove("drop");
  if (present || viewer || !ev.dataTransfer.files.length) return;
  ev.preventDefault();
  const files = [...ev.dataTransfer.files];
  if (files.length > 1) batchDialog(files);
  else if (kindOf(files[0]) === "html")
    confirmAction(
      "如何使用这个 HTML？",
      "选择「导入项目」打开 PPT Studio 文件，或将普通网页嵌入当前页。",
      () => importFile(files[0]),
      "导入项目",
    );
  else insertFiles(files).catch(report);
  if (files.length === 1 && kindOf(files[0]) === "html") {
    const b = $(".actions [data-do=close]", shell.modal);
    b.textContent = "嵌入网页";
    b.onclick = () => insertFiles(files).catch(report);
  }
});
function editable(t) {
  return !!t?.closest?.(
    "input,textarea,select,[contenteditable=true],[contenteditable=plaintext-only]",
  );
}
document.addEventListener("copy", (ev) => {
  if (
    present ||
    viewer ||
    shell.modal.open ||
    editable(ev.target) ||
    !sel.length
  )
    return;
  act.copy();
  ev.preventDefault();
  ev.clipboardData.setData("text/plain", copyText());
  ev.clipboardData.setData("application/x-ppt-studio", D.id);
});
document.addEventListener("paste", (ev) => {
  if (present || viewer || shell.modal.open || editable(ev.target)) return;
  const data = ev.clipboardData;
  if (!data) return;
  const files = [...data.files];
  ev.preventDefault();
  if (files.length)
    return files.length > 1
      ? batchDialog(files)
      : insertFiles(files).catch(report);
  const text = data.getData("text/plain");
  if (
    clipboard &&
    (data.getData("application/x-ppt-studio") === D.id || text === copyText())
  )
    act.paste();
  else if (text.trim()) addItem(makeText(text));
  else if (clipboard) act.paste();
});
function setBackground(e) {
  e.background = true;
  e.lock = true;
  e.fill ||= "contain";
  if (e.type === "video")
    Object.assign(e, {
      startMode: "auto",
      controls: false,
      loop: true,
      muted: true,
    });
  pg().items = [e, ...pg().items.filter((t) => t.id !== e.id && !t.background)];
  sel = [];
}
act.background = () => {
  setBackground(current());
  commit();
};
act.fill = () => {
  const e = current();
  if (!e?.asset && e?.type !== "web") return;
  e.fill = e.fill ? "" : "contain";
  if (e.type === "video") {
    e.startMode = e.fill ? "auto" : "click";
    if (e.fill) e.controls = false;
  }
  if (!e.fill && e.background) {
    e.lock = e.background = false;
  }
  commit();
};
act.crop = () => {
  const e = current();
  if (!e || e.type !== "image") return;
  const sides = ["上", "右", "下", "左"];
  dialog(
    "裁剪与取景",
    `<div id="crop-box"><img alt="裁剪预览"></div>` +
      pair(
        ...sides.map(
          (s, i) =>
            `<label>${s}侧裁去 %<input type="number" name="v${i}" min="0" max="95" value="${+e.crop?.[i] || 0}"></label>`,
        ),
      ) +
      `<label>水平取景<input type="range" name="x" value="${+(e.focusX ?? 50)}"></label><label>垂直取景<input type="range" name="y" value="${+(e.focusY ?? 50)}"></label><small>取景位置用于裁切铺满模式。原图始终保留。</small>`,
    "应用",
    (d) => {
      const values = sides.map((_, i) => +d["v" + i]);
      if (values[0] + values[2] >= 100 || values[1] + values[3] >= 100)
        throw Error("裁剪后需要保留部分画面");
      e.crop = values;
      e.focusX = +d.x;
      e.focusY = +d.y;
      commit();
    },
  );
  const f = $("form", shell.modal),
    img = $("#crop-box img");
  img.src = url(e.asset);
  img.style.objectFit = e.fill === "cover" ? "cover" : "contain";
  f.oninput = () => {
    const d = Object.fromEntries(new FormData(f));
    img.style.clipPath = `inset(${sides.map((_, i) => d["v" + i] + "%").join(" ")})`;
    img.style.objectPosition = `${d.x}% ${d.y}%`;
  };
  f.oninput();
};
act.interact = () => {
  playingFrame = playingFrame ? "" : current().id;
  paint();
  inspector();
};
function reloadFrame(n) {
  if (n.model.type === "web") mountWeb(n, true);
  else if (n.model.type === "html") {
    const frame = $("iframe", n);
    frame.srcdoc = frame.srcdoc;
  }
}
act.reloadFrame = () => reloadFrame(nodes.get(current().id));
// A fresh, paused decoder gives us the first frame of the file, even for a
// slide that has never been opened. Do not seek or touch the live player.
async function firstVideoFrame(asset, signal) {
  const src = url(asset);
  if (!src || signal?.aborted) return null;
  const v = document.createElement("video");
  v.muted = v.playsInline = true;
  v.preload = "auto";
  let timeout, cancel;
  try {
    await new Promise((resolve, reject) => {
      cancel = reject;
      timeout = setTimeout(reject, 8000);
      signal?.addEventListener("abort", cancel, { once: true });
      v.onerror = reject;
      v.onloadeddata = resolve;
      v.src = src;
    });
    if (!v.videoWidth || signal?.aborted) return null;
    return await createImageBitmap(v);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
    v.onloadeddata = v.onerror = null;
    v.removeAttribute("src");
    v.load();
  }
}
act.firstFrame = () => {
  const e = current();
  if (e?.type !== "video" || !e.poster) return;
  delete e.poster;
  commit();
};
// A single, unscaled editor control, outside the slide and its media nodes.
// Seeking changes only the live preview, never the project or its undo history.
const videoPreview = (() => {
  const bar = document.createElement("div");
  bar.id = "video-preview";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "视频预览");
  bar.innerHTML = `<button type="button" class="square"></button><span></span><input type="range" id="seek-video" aria-label="视频预览进度" step="any"><span></span>`;
  const button = $("button", bar),
    seek = $("input", bar),
    [elapsed, total] = $$("span", bar);
  let video, listeners, scrub;
  bar.onmousedown = (ev) => ev.stopPropagation();
  button.onclick = () => act.testVideo();

  function position() {
    if (!video) return;
    const { stage } = shell;
    const rect = video.getBoundingClientRect(),
      area = stage.getBoundingClientRect();
    const width = Math.min(stage.clientWidth - 16, clamp(rect.width, 300, 560));
    const x = rect.left - area.left + (rect.width - width) / 2;
    const y = rect.bottom - area.top + 12;
    bar.style.width = width + "px";
    bar.style.left =
      stage.scrollLeft + clamp(x, 8, stage.clientWidth - width - 8) + "px";
    bar.style.top =
      stage.scrollTop +
      clamp(y, 8, stage.clientHeight - bar.offsetHeight - 8) +
      "px";
  }
  shell.stage.addEventListener("scroll", position);

  function update() {
    const { start = 0, end } = video.model;
    // Some screen recordings have no duration header; the buffered range is still seekable.
    const duration = Number.isFinite(video.duration)
      ? video.duration
      : video.buffered.length
        ? video.buffered.end(video.buffered.length - 1)
        : 0;
    const limit = scrub
      ? +seek.max
      : end > 0
        ? Math.min(end, duration)
        : duration;
    const playing = !video.paused || scrub?.resume;
    const label = playing ? "暂停预览" : "播放预览";
    if (button.title !== label) {
      button.title = label;
      button.setAttribute("aria-label", label);
      button.innerHTML = icon(playing ? "pause" : "play", 15);
    }
    button.disabled = !!video.error;
    seek.disabled = !!video.error || limit <= start;
    seek.min = start;
    seek.max = Math.max(start, limit);
    if (!scrub) seek.value = clamp(video.currentTime, start, +seek.max);
    const time = +seek.value;
    elapsed.textContent = clockText(time);
    total.textContent = limit ? clockText(limit) : "--:--";
    seek.setAttribute(
      "aria-valuetext",
      `${elapsed.textContent} / ${total.textContent}`,
    );
    seek.style.setProperty(
      "--progress",
      (limit > start ? (100 * (time - start)) / (limit - start) : 0) + "%",
    );
  }
  seek.oninput = () => {
    video.currentTime = +seek.value;
    update();
  };
  seek.onpointerdown = (ev) => {
    if (!ev.isPrimary || ev.button !== 0 || seek.disabled) return;
    scrub = { id: ev.pointerId, resume: !video.paused };
    video.pause();
  };
  function finish(ev) {
    if (!scrub || (ev.type !== "blur" && ev.pointerId !== scrub.id)) return;
    const resume = scrub.resume && ev.type === "pointerup";
    scrub = null;
    if (resume && +seek.value < +seek.max) playVideo(video.model);
    else if (playingFrame === video.model.id) {
      playingFrame = "";
      paint();
      inspector();
    }
    update();
  }
  return (e) => {
    const next =
      e && !e.hidden && !e.lock && e.type === "video" ? nodes.get(e.id) : null;
    if (next !== video) {
      listeners?.abort();
      scrub = null;
      if (video && !present) {
        video.pause();
        if (playingFrame === video.model.id) playingFrame = "";
      }
      video = next;
      if (!video) return bar.remove();
      listeners = new AbortController();
      const { signal } = listeners;
      for (const name of [
        "durationchange",
        "progress",
        "timeupdate",
        "play",
        "pause",
        "error",
      ])
        video.addEventListener(name, update, { signal });
      // Headerless recordings may expose the buffered range only after
      // loadeddata, with no further progress event. Stop on deselection.
      const refreshRecording = (delay = 100) => {
        if (signal.aborted || video.duration !== Infinity || video.error)
          return;
        update();
        if (!video.buffered.length && delay <= 1600)
          setTimeout(() => refreshRecording(delay * 2), delay);
      };
      video.addEventListener(
        "loadeddata",
        () => {
          if (video.duration === Infinity) refreshRecording();
          else update();
        },
        { signal },
      );
      if (video.readyState >= 2) refreshRecording();
      for (const name of ["pointerup", "pointercancel", "blur"])
        window.addEventListener(name, finish, { signal });
      shell.stage.append(bar);
    }
    if (video) {
      position();
      update();
    }
  };
})();
act.testVideo = () => {
  const e = current(),
    v = nodes.get(e.id);
  if (!v.paused) {
    v.pause();
    playingFrame = "";
  } else {
    playingFrame = e.id;
    playVideo(e);
  }
  paint();
  inspector();
};
const timerThemes = {
  午夜蓝: {
    clockBg: "#93c5ff",
    clockText: "#102a4a",
    clockIcon: "#102a4a",
    resetBg: "#364357",
    resetText: "#ffffff",
    resetIcon: "#d0e6ff",
    resetAlpha: 100,
    plateBg: "#152136",
  },
  薄荷绿: {
    clockBg: "#007964",
    resetBg: "#d5f3e9",
    resetText: "#125545",
    resetIcon: "#007964",
    resetAlpha: 100,
    plateBg: "#f2fffa",
  },
  日落橙: {
    clockBg: "#b94719",
    resetBg: "#ffead8",
    resetText: "#763210",
    resetIcon: "#ac481c",
    resetAlpha: 100,
    plateBg: "#fff8f0",
  },
};
function timerColorPanel() {
  const row = (part, label) => {
    const swatch = (suffix, name) =>
      `<td><input type="color" name="${part + suffix}" aria-label="${label + name}" title="${label + name}"></td>`;
    return `<tr><th scope="row" colspan="${part === "plate" ? 3 : 1}">${label}</th>
      ${part === "plate" ? "" : swatch("Text", "文字颜色") + swatch("Icon", "图标颜色")}
      ${swatch("Bg", "背景颜色")}
      <td><label><input type="range" name="${part}Alpha" min="0" max="100" aria-label="${label}背景不透明度"><output></output></label></td></tr>`;
  };
  return `<div id="timer-colors" hidden>
    <div class="buttons">${Object.entries(timerThemes)
      .map(([name, theme]) =>
        btn(
          "timerTheme",
          name,
          "",
          name,
          "",
          `data-theme="${name}" style="--sample:${theme.clockBg}"`,
        ),
      )
      .join("")}${btn("timerTheme", "恢复默认", "", "恢复默认配色")}</div>
    <table><thead><tr><th></th><th>文字</th><th>图标</th><th>底色</th><th>底色不透明度</th></tr></thead>
      <tbody>${row("clock", "计时")}${row("reset", "重置")}${row("plate", "整体底板")}</tbody></table>
    <small>设为 0% 可隐藏底色，不影响文字和图标。</small>
  </div>`;
}
function timerDialog(e, editingColors = false) {
  const d = e || {
    ...timerProps(false, 300, Math.min(D.w * 0.112, D.h * 0.22)),
    stroke: true,
  };
  const s = d.seconds || 300;
  dialog(
    e ? "编辑计时器" : "添加计时器",
    `<div class="seg"><label><input type="radio" name="mode" value="down" ${!d.up ? "checked" : ""}>倒计时</label><label><input type="radio" name="mode" value="up" ${d.up ? "checked" : ""}>正计时</label></div>
    <div id="timer-sample">
      <div id="timer-preview" class="countdown-display"></div>
      <div id="timer-control-preview" inert hidden>${timerButtons()}</div>
    </div>
    <div class="timer-choice">
      <label for="timer-show-controls">放映时常显控制按钮</label>
      ${btn("toggleTimerColors", "按钮配色", "", "按钮配色", "on", 'aria-controls="timer-colors"')}
      <span class="switch"><input id="timer-show-controls" type="checkbox" name="showControls" ${d.showControls ? "checked" : ""}></span>
    </div>
    ${timerColorPanel()}
    <div id="timer-general">
    <div id="time-options">
      <div class="time-inputs">${["时", "分", "秒"].map((x, i) => `<label><input type="number" required min="0" max="${i === 0 ? 999 : 59}" name="t${i}" value="${[Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60][i]}">${x}</label>`).join("")}</div>
      <div class="buttons">${[1, 3, 5, 10].map((n) => btn("quickTime", n + " 分钟", "", "设置时长", "", `data-min="${n}"`)).join("")}</div>
      <label class="switch">最后 10 秒提醒<input type="checkbox" name="warn" ${d.warn ? "checked" : ""}></label>
    </div>
    <div class="line"><label>数字颜色<input type="color" name="color" value="${hex(d.color)}"></label><label>阴影<select name="shadow">${opts(shadows, d.shadow)}</select></label></div>
    <div class="pair timer-switches">
      <label class="switch">精细描边<input name="stroke" type="checkbox" ${d.stroke ? "checked" : ""}></label>
      <label class="switch" title="放映时显示分组记录，按 G 记录用时并复位">分组记录<input name="showGroups" type="checkbox" ${d.showGroups ? "checked" : ""}></label>
    </div>
    <div class="timer-group-options"><label hidden>本页音乐<select name="groupMusic">${opts(groupMusicModes, groupMusicMode(e))}</select></label><small id="timer-hint"></small></div></div><p id="timer-error"></p>`,
    e ? "更新计时器" : "插入",
    (data) => {
      const n = +data.t0 * 3600 + +data.t1 * 60 + +data.t2,
        up = data.mode === "up";
      if (!up && n <= 0) {
        editingColors = false;
        f.oninput();
        $("#timer-error").textContent = "倒计时必须大于 0 秒";
        return false;
      }
      const props = {
        ...timerProps(up, n || s, d.size),
        shadow: data.shadow,
        warn: !!data.warn,
        showControls: !!data.showControls,
        showGroups: !!data.showGroups,
        groupMusic: data.showGroups ? data.groupMusic : e?.groupMusic,
        controlColors: timerColors(data),
        color: data.color,
        stroke: !!data.stroke,
      };
      if (e) {
        if (
          clockText(up ? 0 : props.seconds).length ===
          clockText(e.up ? 0 : e.seconds).length
        ) {
          props.w = e.w;
          props.h = e.h;
        }
        Object.assign(e, props);
        sel = [e.id];
        commit();
      } else addItem(newItem("timer", props));
    },
  );
  const f = $("form", shell.modal);
  const panel = $("#timer-colors"),
    toggle = $('[data-do="toggleTimerColors"]', f);
  const plainSlide = pg().items.every((item) => item === e || item.hidden);
  const loadColors = (source) => {
    for (const [key, value] of Object.entries(timerColors(source))) {
      f.elements[key].value = value;
    }
  };
  act.timerTheme = (el) => {
    loadColors(timerThemes[el.dataset.theme]);
    f.oninput();
  };
  act.toggleTimerColors = () => {
    if (!editingColors && !f.reportValidity()) return;
    editingColors = !editingColors;
    f.oninput();
  };
  loadColors(d.controlColors);
  f.oninput = (ev) => {
    const up = f.mode.value === "up";
    $("#time-options").hidden = up;
    $$("#time-options input[type=number]", f).forEach((n) => {
      n.required = !up;
      n.disabled = up;
    });
    // The default reset background is transparent. Show a newly chosen color.
    const key = ev?.target.name;
    if (key?.endsWith("Bg")) {
      const alpha = f.elements[key.slice(0, -2) + "Alpha"];
      if (alpha.value === "0") alpha.value = 100;
    }
    const data = Object.fromEntries(new FormData(f));
    // Switching back from count-up can re-enable invalid duration fields.
    if (!data.showControls || (editingColors && !f.checkValidity()))
      editingColors = false;
    toggle.hidden = !data.showControls;
    toggle.title = toggle.textContent = editingColors
      ? "返回计时设置"
      : "按钮配色";
    toggle.setAttribute("aria-label", toggle.title);
    toggle.setAttribute("aria-expanded", editingColors);
    panel.hidden = !editingColors;
    $("#timer-general").hidden = editingColors;
    $("#timer-error").textContent = "";
    $$("input[type=range]", panel).forEach((range) => {
      range.nextElementSibling.value = range.value + "%";
    });
    styleTimerButtons($("#timer-control-preview .timer-controls"), data);
    const display = $("#timer-preview");
    setDigits(
      display,
      clockText(up ? 0 : +data.t0 * 3600 + +data.t1 * 60 + +data.t2),
    );
    Object.assign(display.style, timerInk(data));
    // Preview translucent controls against the actual slide color when possible.
    $("#timer-sample").style.background =
      data.showControls && plainSlide
        ? background(pg())
        : lightColor(data.color)
          ? "#505e73"
          : "#eef1f6";
    $("#timer-control-preview").hidden = !data.showControls;
    f.groupMusic.closest("label").hidden = !data.showGroups;
    $("#timer-hint").textContent = data.showGroups
      ? "↓ 开始、停表记录、翻页。↑ 重置。"
      : data.showControls
        ? "放映时可用按钮开始、暂停、继续或重置计时。"
        : "放映时点击数字开始或暂停，移到数字上可重置。";
  };
  act.quickTime = (el) => {
    f.t0.value = 0;
    f.t1.value = el.dataset.min;
    f.t2.value = 0;
    f.oninput();
  };
  f.oninput();
}
act.timer = () => {
  const t = pg().items.find((x) => x.type === "timer");
  if (t?.lock) return toast("请先解锁计时器");
  timerDialog(t);
};
act.editTimer = () => timerDialog(current());
act.editTimerColors = () => timerDialog(current(), true);
