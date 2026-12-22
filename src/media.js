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
      `<input hidden id="${k === "project" ? "project-import" : k + "-upload"}-input" type="file" accept="${v}" data-type="${k}" ${k === "img" || k === "batch" ? "multiple" : ""}>`,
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
    Object.assign(props, { controls: true, startMode: "click", volume: 100 });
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
      if (options.split)
        $(".page-thumb.active")?.scrollIntoView({ block: "nearest" });
    }
  }
}
function batchDialog(files) {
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
  e.fill = "cover";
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
  if (!e?.asset) return;
  e.fill = e.fill ? "" : "cover";
  if (e.type === "video") {
    e.startMode = e.fill ? "auto" : "click";
    e.controls = !e.fill;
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
act.reloadFrame = () => {
  const f = nodes.get(current().id);
  f.srcdoc = f.srcdoc;
};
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
function setAudio(asset, label) {
  stopMedia();
  const old = mainTrack();
  if (old) Object.assign(old, { asset, label });
  else
    D.tracks.push({
      asset,
      label,
      page: pg().id,
      scope: "page",
      volume: 85,
      loop: true,
      duck: true,
      fade: 0,
      offset: 0,
    });
}
act.music = () => {
  const t = mainTrack();
  if (!t) return act.audio();
  dialog(
    "音乐设置",
    `<p>${esc(t.label)}</p><div class="line">${btn("listen", "试听 / 暂停", "play")}${btn("replaceAudio", "替换")}${btn("deleteAudio", "移除", "delete", "移除", "danger")}</div><label>播放范围<select name="scope">${opts({ page: "仅当前页", range: "从当前页持续到…", global: "全局背景音乐" }, t.scope)}</select></label><label>跨页结束位置<select name="to">${opts(Object.fromEntries(D.pages.slice(idx).map((p, i) => [p.id, pageTitle(p, i + idx)])), t.to || D.pages.at(-1).id)}</select></label>` +
      pair(
        ...[
          ["音量 %", "volume", 100],
          ["淡入淡出 / 秒", "fade", 15],
          ["起播 / 秒", "offset", 86400],
        ].map(
          ([l, k, max]) =>
            `<label>${l}<input name="${k}" type="number" min="0" max="${max}" step="0.1" value="${+t[k] || 0}"></label>`,
        ),
      ) +
      ["loop", "duck", "sync"]
        .map(
          (k, i) =>
            `<label class="switch">${["循环播放", "视频播放时降低音量", "与本页计时器同步"][i]}<input type="checkbox" name="${k}" ${(t[k] ?? (k === "sync" && pg().items.some((e) => e.type === "timer"))) ? "checked" : ""}></label>`,
        )
        .join(""),
    "保存",
    (d) => {
      stopMedia();
      Object.assign(t, {
        scope: d.scope,
        to: d.to,
        volume: +d.volume,
        fade: +d.fade,
        offset: +d.offset,
        loop: !!d.loop,
        duck: !!d.duck,
        sync: !!d.sync,
      });
      commit();
    },
  );
  shell.modal.addEventListener(
    "close",
    () => {
      if (!present) stopMedia();
    },
    { once: true },
  );
};
act.listen = () => {
  const t = mainTrack();
  if (sounds.get(t.page)?.el && !sounds.get(t.page).el.paused) stopMedia();
  else playSound(t);
};
act.replaceAudio = () => {
  shell.modal.close();
  act.audio();
};
act.deleteAudio = () => {
  stopMedia();
  D.tracks = D.tracks.filter((t) => t.page !== pg().id);
  shell.modal.close();
  commit();
};
function timerDialog(e) {
  const d = e || {
    ...timerProps(false, 300, Math.min(D.w * 0.112, D.h * 0.22)),
    stroke: true,
  };
  const s = d.seconds || 300;
  dialog(
    e ? "编辑计时器" : "添加计时器",
    `<div class="seg"><label><input type="radio" name="mode" value="down" ${!d.up ? "checked" : ""}>倒计时</label><label><input type="radio" name="mode" value="up" ${d.up ? "checked" : ""}>正计时</label></div><div id="timer-preview" class="countdown-display"></div><div id="time-options"><div class="time-inputs">${["时", "分", "秒"].map((x, i) => `<label><input type="number" required min="0" max="${i === 0 ? 999 : 59}" name="t${i}" value="${[Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60][i]}">${x}</label>`).join("")}</div><div class="buttons">${[1, 3, 5, 10].map((n) => btn("quickTime", n + " 分钟", "", "设置时长", "", `data-min="${n}"`)).join("")}</div><label class="switch">最后 10 秒提醒<input type="checkbox" name="warn" ${d.warn ? "checked" : ""}></label></div><div class="line"><label>数字颜色<input type="color" name="color" value="${hex(d.color)}"></label><label>阴影<select name="shadow">${opts(shadows, d.shadow)}</select></label></div><label class="switch">精细描边<input name="stroke" type="checkbox" ${d.stroke ? "checked" : ""}></label><small>放映中点击数字暂停或继续，按 R 重置。</small><p id="timer-error"></p>`,
    e ? "更新计时器" : "插入",
    (data) => {
      const n = +data.t0 * 3600 + +data.t1 * 60 + +data.t2,
        up = data.mode === "up";
      if (!up && n <= 0) {
        $("#timer-error").textContent = "倒计时必须大于 0 秒";
        return false;
      }
      const props = {
        ...timerProps(up, n || s, d.size),
        shadow: data.shadow,
        warn: !!data.warn,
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
  f.oninput = () => {
    const data = Object.fromEntries(new FormData(f)),
      up = data.mode === "up";
    $("#time-options").hidden = up;
    $$("input[type=number]", f).forEach((n) => {
      n.required = !up;
      n.disabled = up;
    });
    const display = $("#timer-preview");
    setDigits(
      display,
      clockText(up ? 0 : +data.t0 * 3600 + +data.t1 * 60 + +data.t2),
    );
    display.style.color = data.color;
    display.style.textShadow = shadow(data.shadow, true);
    display.style.webkitTextStroke = data.stroke ? "1px #10264233" : "0";
    display.style.background = lightColor(data.color) ? "#505e73" : "#eef1f6";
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
