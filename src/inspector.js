// Property bindings are shared by the page and selection inspectors.
const fonts = {
  "system-ui": "系统字体",
  "Microsoft YaHei": "微软雅黑",
  SimHei: "黑体",
  SimSun: "宋体",
  KaiTi: "楷体",
  FangSong: "仿宋",
  Arial: "Arial",
  Georgia: "Georgia",
};
const shadows = { none: "无阴影", soft: "轻柔", strong: "增强" };
const alignNames = {
  l: "左对齐",
  cx: "水平居中",
  r: "右对齐",
  t: "顶端对齐",
  cy: "垂直居中",
  b: "底部对齐",
  dx: "水平等距",
  dy: "垂直等距",
};
const actions = {
  none: "无动作",
  jump: "跳转到页面",
  back: "返回访问页",
  toggle: "切换元素显隐",
  video: "播放 / 暂停视频",
  music: "播放 / 暂停音乐",
  timer: "开始 / 暂停计时",
  reset: "重置计时器",
  link: "打开网页",
};
const anims = {
  none: "无动画",
  fade: "淡入",
  rise: "上浮淡入",
  pop: "缩放",
  left: "从左滑入",
  right: "从右滑入",
  out: "淡出",
  pulse: "强调",
};
const transitions = {
  none: "无切换动画",
  fade: "淡入",
  left: "向右滑入",
  right: "向左滑入",
  pop: "轻微缩放",
};
const idFields = {
  family: "font-family-select",
  size: "font-size-input",
  color: "font-color-input",
  line: "line-height-input",
  weight: "font-weight-select",
  scale: "scale-input",
};
function field(
  label,
  k,
  v,
  kind = "number",
  min = 0,
  max = 9999,
  step = 1,
  extra = "",
) {
  const attrs = `data-field="${k}" ${idFields[k] ? `id="${idFields[k]}"` : ""} ${extra}`;
  if (kind === "check")
    return `<label class="field switch"><span>${esc(label)}</span><input ${attrs} type="checkbox" ${v ? "checked" : ""}></label>`;
  const control =
    typeof kind === "object"
      ? `<select ${attrs}>${opts(kind, v)}</select>`
      : `<input ${attrs} type="${kind}" value="${esc(typeof v === "number" ? round(v) : v)}" ${["number", "range"].includes(kind) ? `min="${min}" max="${max}" step="${step}"` : ""}>`;
  return `<label class="field"><span>${esc(label)}</span>${control}</label>`;
}
const check = (l, k, v) => field(l, k, v, "check"),
  color = (l, k, v) => field(l, k, hex(v), "color"),
  num = (l, k, v, min = 0, max = 9999, step = 1) =>
    field(l, k, v, "number", min, max, step);
const buttonRow = (...a) => `<div class="buttons">${a.join("")}</div>`;
function pageForm() {
  const p = pg();
  return (
    section(
      "画布",
      field("比例", "ratio", D.free ? "free" : `${D.w}:${D.h}`, {
        "1600:900": "宽屏 16:9",
        "1200:900": "标准 4:3",
        "900:1600": "竖屏 9:16",
        free: "自由铺满窗口",
      }) + check("显示安全区域", "safe", D.safe),
    ) +
    section(
      "页面背景",
      field(
        "类型",
        "bgType",
        p.gradient ? "gradient" : p.bg === "legacy" ? "legacy" : "flat",
        { flat: "纯色", gradient: "渐变", legacy: "雾蓝" },
      ) +
        (p.bg === "legacy"
          ? ""
          : color(p.gradient ? "起始色" : "颜色", "bg", p.bg)) +
        (p.gradient
          ? color("结束色", "gradient", p.gradient) +
            num("角度", "angle", p.angle ?? 135, 0, 360)
          : "") +
        `<div class="swatches">${["#ffffff", "#f1f3f6", "#dae6ff", "#174ea6", "#182337", "#101010"].map((c) => `<button data-do="swatch" aria-label="背景 ${c}" style="background:${c}" data-c="${c}"></button>`).join("")}</div>` +
        buttonRow(
          btn("backgroundPic", "图片", "photo"),
          btn("backgroundVideo", "视频", "video"),
        ) +
        buttonRow(btn("copyBg", "复制背景"), btn("pasteBg", "粘贴背景")) +
        btn("allBg", "应用到全部页面", "", "应用到全部页面", "block"),
    ) +
    section(
      "放映",
      field("切换", "transition", p.transition || "none", transitions) +
        buttonRow(btn("allTrans", "应用到全部页面")) +
        num("停留 / 秒", "secs", p.secs || 8, 1, 3600) +
        check("跳过本页", "skip", p.skip) +
        btn(
          "music",
          mainTrack() ? "音乐设置" : "添加音乐",
          "note",
          "音乐设置",
          "block",
        ),
    ) +
    section(
      "页面操作",
      buttonRow(
        btn(
          "duplicate",
          "复制页面",
          "copy",
          "复制页面",
          "",
          'id="duplicate-page-btn"',
        ),
        btn("pageName", "重命名"),
      ) + btn("template", "存为个人模板", "plus", "存为个人模板", "block"),
    )
  );
}
function textForm(e) {
  return section(
    "文字样式",
    field("字体", "family", e.family || "system-ui", fonts) +
      pair(
        num("字号", "size", e.size, 6, 1600),
        field("字重", "weight", e.weight || 400, {
          300: "细",
          400: "常规",
          500: "中等",
          600: "半粗",
          700: "粗体",
          800: "特粗",
          900: "黑体",
        }),
      ) +
      buttonRow(
        ...["bold", "italic", "underline"].map((k, i) =>
          btn(
            k,
            ["B", "I", "U"][i],
            "",
            ["加粗", "斜体", "下划线"][i],
            (i === 0 ? +e.weight >= 700 : e[k]) ? "on" : "",
          ),
        ),
      ) +
      field("对齐", "align", e.align || "left", {
        left: "左对齐",
        center: "居中",
        right: "右对齐",
      }) +
      pair(
        num("行距", "line", e.line || 1.25, 0.7, 6, 0.05),
        num("字距", "spacing", e.spacing || 0, -30, 100, 0.5),
      ) +
      check("随文字自动加宽", "auto", !!e.auto) +
      color("字色", "color", e.color) +
      `<div class="swatches">${recentColors.map((c) => `<button data-do="textColor" aria-label="最近颜色 ${c}" data-c="${c}" style="background:${c}"></button>`).join("")}</div>` +
      field("阴影", "shadow", e.shadow || "none", shadows) +
      num("描边", "outline", e.outline || 0, 0, 20, 0.5) +
      (e.outline
        ? color("描边颜色", "outlineColor", e.outlineColor || "#172234")
        : "") +
      check("文字底色", "hasBack", !!e.back) +
      (e.back
        ? color("底色", "back", e.back) +
          num("底色透明度 %", "backAlpha", e.backAlpha ?? 100, 0, 100) +
          num("圆角", "radius", e.radius || 0, 0, 200)
        : "") +
      buttonRow(btn("brush", "格式刷", "pen"), btn("clearStyle", "清除格式")),
  );
}
function mediaForm(e) {
  const video = e.type === "video";
  return (
    section(
      "显示",
      btn(
        "fill",
        e.fill ? "还原位置" : "适应画布",
        "fit",
        e.fill ? "还原到原来的位置和尺寸" : "等比适应画布，不裁切",
        "block",
        'id="selected-media-fill-btn"',
      ) +
        field("方式", "fill", e.fill || "normal", {
          normal: "自由调整",
          contain: "完整显示",
          cover: "裁切铺满",
          stretch: "拉伸铺满",
        }) +
        buttonRow(btn("background", "设为背景"), btn("replace", "替换素材")) +
        (!e.fill
          ? num("圆角", "radius", e.radius || 0, 0, 999) +
            field("阴影", "shadow", e.shadow || "none", shadows)
          : "") +
        (e.type === "image"
          ? btn("crop", "裁剪与取景", "fit", "裁剪与取景", "block")
          : "") +
        (e.type === "html"
          ? buttonRow(
              btn("interact", playingFrame === e.id ? "结束交互" : "试用交互"),
              btn("reloadFrame", "重新加载"),
            ) +
            check("离开本页后保持运行", "keep", e.keep) +
            `<small>仅在需要保留互动进度时开启。网页中的音频也可能继续播放。</small>`
          : ""),
    ) +
    (video
      ? section(
          "视频播放",
          field("开始", "startMode", e.startMode || "click", {
            click: "点击播放",
            auto: "进入页面时",
            step: "下一步播放",
          }) +
            field("结束", "endMode", e.endMode || "stay", {
              stay: "停在末帧",
              reset: "回到首帧",
              next: "自动下一页",
            }) +
            check("循环播放", "loop", e.loop) +
            check("静音", "muted", e.muted) +
            check("放映时显示控制条", "controls", e.controls) +
            check("返回时继续播放", "resume", e.resume) +
            num("音量 %", "volume", e.volume ?? 100, 0, 100) +
            num("开始秒数", "start", e.start || 0, 0, 86400, 0.1) +
            num("结束秒数", "end", e.end || 0, 0, 86400, 0.1) +
            "<small>结束填 0 表示播放到片尾</small>" +
            buttonRow(
              playingFrame === e.id
                ? btn("testVideo", "暂停", "pause")
                : btn("testVideo", "预览", "play"),
              btn("videoPoster", e.poster ? "更换封面" : "设置封面"),
              e.poster ? btn("firstFrame", "恢复首帧") : "",
            ),
        )
      : "")
  );
}
function actionForm(e) {
  const kind = e.action || "none";
  const targets =
    kind === "jump"
      ? D.pages.map((p, i) => [p.id, `${i + 1} · ${pageTitle(p, i)}`])
      : kind === "music"
        ? D.tracks.map((t) => [t.page, trackLabel(t)])
        : pg()
            .items.filter(
              (x) =>
                x !== e &&
                (kind === "toggle" ||
                  x.type === (kind === "reset" ? "timer" : kind)),
            )
            .map((x) => [x.id, titleOf(x)]);
  return (
    section(
      "出现与动画",
      num("次序", "order", e.order || 0, 0, 999) +
        "<small>0 始终显示，1 首组；相同次序同时出现。</small>" +
        field("效果", "anim", e.anim || "none", anims) +
        pair(
          num("时长", "duration", e.duration ?? 0.45, 0.05, 20, 0.05),
          num("延迟", "delay", e.delay || 0, 0, 60, 0.1),
        ),
      e.type === "web" ? "web-animation" : undefined,
    ) +
    (e.type === "web"
      ? ""
      : section(
          "点击动作",
          field("执行", "action", kind, actions) +
            (kind === "link"
              ? field("网址", "link", e.link || "https://", "text")
              : !["none", "back"].includes(kind)
                ? field(
                    "目标",
                    "target",
                    e.target || "",
                    Object.fromEntries([["", "选择目标"], ...targets]),
                  )
                : ""),
        ))
  );
}
let recentColors = [
  "#142030",
  "#ffffff",
  "#0875f9",
  "#ec5750",
  "#feaa17",
  "#209764",
];
function inspector() {
  if (present || viewer) return;
  const a = selected(),
    e = current(),
    many = a.length > 1;
  const panel = shell.panel;
  const key = e?.id || pg().id,
    scroll = panel.dataset.key === key ? panel.scrollTop : 0;
  panel.dataset.key = key;
  let body = "";
  if (!e) body = pageForm();
  else {
    body = section(
      "",
      buttonRow(
        ib("copy", "copy", "复制"),
        ib("duplicateItem", "plus", "创建副本"),
        ib("lock", e.lock ? "lock" : "unlock", e.lock ? "解锁" : "锁定"),
        ib("visibility", e.hidden ? "hide" : "eye", "显示或隐藏"),
        ib("remove", "delete", "删除"),
      ),
    );
    if (a.some((x) => x.lock)) {
      body += section("图层已锁定", btn("lock", "解锁后编辑", "unlock"));
    } else {
      if (!many && e.type === "timer")
        body += section(
          "计时",
          btn(
            "editTimer",
            e.up ? "正计时 · 编辑" : "倒计时 · " + clockText(e.seconds),
            "timer",
            "编辑计时器",
            "block",
          ) +
            check("放映时常显控制按钮", "showControls", e.showControls) +
            (e.showControls ? btn("editTimerColors", "按钮配色", "tool") : "") +
            check("分组记录 · ↓ 启停", "showGroups", e.showGroups) +
            (e.showGroups
              ? field(
                  "本页音乐",
                  "groupMusic",
                  groupMusicMode(e),
                  groupMusicModes,
                )
              : "") +
            (groupTimes(e).length
              ? btn(
                  "manageGroups",
                  `查看记录 · ${groupTimes(e).length} 组`,
                  "pages",
                  "管理分组记录",
                )
              : "") +
            num("字号", "size", e.size, 8, 2500) +
            color("数字颜色", "color", e.color) +
            field("阴影", "shadow", e.shadow, shadows),
        );
      if (!many && e.type === "text") body += textForm(e);
      if (!many && e.type === "web") body += webForm(e);
      else if (!many && e.asset) body += mediaForm(e);
      if (!many && e.type === "shape")
        body += section(
          "形状",
          color("填充", "color", e.color) +
            num("圆角", "radius", e.radius || 0, 0, 500) +
            num("边框", "border", e.border || 0, 0, 100) +
            color("边框颜色", "borderColor", e.borderColor || "#202b41") +
            field("阴影", "shadow", e.shadow || "none", shadows),
        );
      const b = frameBox(e);
      body += section(
        "排列",
        (!many && !e.fill
          ? `<div id="element-toolbar">${pair(num("X", "x", b.x, -30000, 30000), num("Y", "y", b.y, -30000, 30000))}${pair(num("宽", "w", b.w, 2, 30000), num("高", "h", b.h, 2, 30000))}${num("旋转 °", "rot", e.rot, -3600, 3600)}${num("缩放 %", "scale", (100 * b.w) / (e.base || b.w), 1, 1000)}<input id="scale-slider" type="range" min="1" max="300" value="${(100 * b.w) / (e.base || b.w)}"></div>`
          : "") +
          num("不透明度 %", "alpha", e.alpha ?? 100, 0, 100) +
          `<div class="align">${Object.entries(alignNames)
            .map(([k, v]) =>
              btn("align", "", "align" + k, v, "", `data-side="${k}"`),
            )
            .join("")}</div>` +
          buttonRow(
            btn("top", "置顶"),
            btn("up", "上移"),
            btn("down", "下移"),
            btn("bottom", "置底"),
          ) +
          (many
            ? buttonRow(btn("group", "组合"), btn("ungroup", "取消组合"))
            : ""),
        !many && e.type === "web" ? "web-layout" : undefined,
      );
      if (!many) body += actionForm(e);
    }
  }
  panel.innerHTML =
    `<div class="bar"><b>${e ? (many ? `已选 ${a.length} 项` : TYPES[e.type] + "属性") : "页面设置"}</b>${ib("panel", "panel", "收起属性面板")}</div>` +
    body;
  panel.scrollTop = scroll;
}
function sizeItem(e, w, h) {
  if (!e.base) e.base = e.w;
  if (e.type === "timer") {
    const s = w / e.w;
    e.size *= s;
    h = e.h * s;
  } else if (e.type === "text") {
    e.auto = false;
  }
  e.w = w;
  e.h = h;
}
function applyField(el, done) {
  const k = el.dataset.field;
  if (!k || (!el.checkValidity() && !done)) return;
  let v =
    el.type === "checkbox"
      ? el.checked
      : el.type === "number"
        ? clamp(Number(el.value), +el.min, +el.max)
        : el.value;
  if (el.type === "number" && el.value === "" && !done) return;
  if (k === "ratio") {
    changeRatio(v);
    return;
  }
  if (el.type === "number" && done) el.value = round(v);
  const targets = selected();
  if (!targets.length) targets.push(pg());
  for (const t of targets) {
    if (k === "safe") D.safe = v;
    else if (k === "bgType") {
      t.bg = v === "legacy" ? "legacy" : t.bg === "legacy" ? "#ffffff" : t.bg;
      t.gradient = v === "gradient" ? "#bad5ff" : "";
    } else if (k === "hasBack") t.back = v ? "#ffffff" : "";
    else if (k === "scale") {
      const w = ((t.base || t.w) * v) / 100;
      const factor = w / t.w;
      if (t.type === "text") t.size *= factor;
      sizeItem(t, w, t.h * factor);
    } else if (k === "w" || k === "h") {
      if (t.type === "timer" && k === "h") sizeItem(t, (t.w * v) / t.h, v);
      else sizeItem(t, k === "w" ? v : t.w, k === "h" ? v : t.h);
    } else if (k === "size" && t.type === "timer") {
      sizeItem(t, (t.w * v) / t.size, t.h);
    } else {
      if (k === "fill") {
        v = v === "normal" ? "" : v;
        if (!v) t.background = false;
      }
      if (k === "action") t.target = "";
      t[k] = v;
    }
    if (t.type === "text" && !["h", "x", "y", "rot", "alpha"].includes(k))
      fitText(t);
  }
  if (done && el.type === "color")
    recentColors = [v, ...recentColors.filter((c) => c !== v)].slice(0, 6);
  shell.surface.classList.toggle("safe", !!D.safe);
  paint();
  commit(`field:${current()?.id || pg().id}:${k}`, false);
  if (done) {
    renderPages();
    layers();
    if (
      [
        "bgType",
        "showControls",
        "showGroups",
        "fill",
        "action",
        "outline",
        "hasBack",
        "keep",
        "auto",
        "skip",
        "scale",
        "size",
        "w",
        "h",
      ].includes(k) ||
      el.type === "color"
    )
      inspector();
  }
}
shell.panel.oninput = (ev) => {
  if (["number", "color", "text"].includes(ev.target.type))
    applyField(ev.target, false);
  if (ev.target.id === "scale-slider") {
    const el = $("#scale-input");
    el.value = ev.target.value;
    applyField(el, false);
  }
};
shell.panel.onchange = (ev) => {
  if (ev.target.id === "scale-slider") inspector();
  else applyField(ev.target, true);
};
function rescalePage(p, sx, sy) {
  for (const e of p.items) {
    const f = Math.min(sx, sy);
    e.x *= sx;
    e.y *= sy;
    e.w *= f;
    e.h *= f;
    if (e.size) e.size *= f;
    if (e.base) e.base *= f;
    if (e.spacing) e.spacing *= f;
  }
}
function resizeDocument(doc, w, h) {
  if (doc.w === w && doc.h === h) return;
  doc.pages.forEach((p) => rescalePage(p, w / doc.w, h / doc.h));
  doc.w = w;
  doc.h = h;
}
function changeRatio(v) {
  const [w, h] =
    v === "free" ? [innerWidth, innerHeight] : v.split(":").map(Number);
  resizeDocument(D, w, h);
  D.free = v === "free";
  zoom = 1;
  commit();
}
let copiedBg;
function getBg() {
  return clone({
    bg: pg().bg,
    gradient: pg().gradient,
    angle: pg().angle,
    items: pg().items.filter((e) => e.background),
  });
}
function putBg(p, b) {
  p.bg = b.bg;
  p.gradient = b.gradient;
  p.angle = b.angle;
  p.items = [
    ...b.items.map((e) => ({ ...clone(e), id: uid() })),
    ...p.items.filter((e) => !e.background),
  ];
}
act.copyBg = () => {
  copiedBg = getBg();
  toast("已复制背景");
};
act.pasteBg = () => {
  if (!copiedBg) return toast("请先复制页面背景");
  putBg(pg(), copiedBg);
  commit();
};
act.allBg = () =>
  confirmAction(
    "应用到所有页面？",
    "将替换其他页面的背景，保留普通素材。",
    () => {
      lastPageRows = "";
      const b = getBg();
      D.pages.forEach((p) => {
        if (p !== pg()) putBg(p, b);
      });
      commit();
    },
  );
act.allTrans = () => {
  for (const p of D.pages) p.transition = pg().transition;
  commit();
  toast("已统一切换动画");
};
act.swatch = (el) => {
  pg().bg = el.dataset.c;
  pg().gradient = "";
  commit();
};
act.textColor = (el) => {
  current().color = el.dataset.c;
  commit();
};
