"""End-to-end checks using isolated browser profiles, generated assets and the real single-file build."""

import base64
import io
import json
import os
import re
import wave
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = "http://localhost:41725/"
ACTIVE = ".slide.active "
TIMER = ACTIVE + ".countdown-timer"
ERRORS = []


def open_app(browser, width=1366, height=768, file=None):
    p = browser.new_page(viewport={"width": width, "height": height})
    p.set_default_timeout(5000)
    if not file:
        p.route(
            "http://localhost:41725/**",
            lambda r: r.fulfill(
                path=ROOT / ("index.html" if r.request.url == URL else "favicon-32.png")
            ),
        )
    p.on("pageerror", lambda e: ERRORS.append(str(e)))
    p.goto(file.as_uri() if file else URL)
    p.wait_for_selector("body:not(.boot)", state="attached")
    return p


def button(p, action, parent=""):
    p.locator(f'{parent} [data-do="{action}"]:visible').first.click()


def menu(p, name, action):
    button(p, name)
    button(p, action, "#menu")


def submit(p):
    p.locator("#modal .primary").click()
    expect(p.locator("#modal")).not_to_be_visible()


def saved(p):
    expect(p.locator("#project-status")).to_contain_text("本机已保存")


def text(p, content):
    button(p, "addText")
    p.keyboard.insert_text(content)
    p.keyboard.press("Escape")


def filedata(name, kind, data):
    return {"name": name, "mimeType": kind, "buffer": data}


def image(name, color="navy"):
    return filedata(
        name,
        "image/svg+xml",
        f'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="340"><rect width="600" height="340" fill="{color}"/></svg>'.encode(),
    )


def audio(seconds):
    data = io.BytesIO()
    with wave.open(data, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(8000)
        f.writeframes(b"\x00\x00" * seconds * 8000)
    return filedata(f"{seconds}s.wav", "audio/wav", data.getvalue())


def video(p, frames=18):
    data = p.evaluate(
        """async frames => {
        const canvas = Object.assign(document.createElement('canvas'), {width:320, height:180});
        const ctx = canvas.getContext('2d'), stream = canvas.captureStream(12);
        const recorder = new MediaRecorder(stream, {mimeType:'video/webm'}), chunks = [];
        recorder.ondataavailable = e => chunks.push(e.data);
        const done = new Promise(resolve => recorder.onstop = resolve);
        recorder.start(250);
        for(let i=0;i<frames;i++) {
          ctx.fillStyle = `rgb(${i*10},100,140)`;ctx.fillRect(0,0,320,180);
          await new Promise(resolve=>setTimeout(resolve,90));
        }
        recorder.stop();await done;stream.getTracks().forEach(t=>t.stop());
        const reader=new FileReader();reader.readAsDataURL(new Blob(chunks));
        return await new Promise(resolve=>reader.onload=()=>resolve(reader.result.split(',')[1]));
    }""",
        frames,
    )
    return filedata("sample.webm", "video/webm", base64.b64decode(data))


def upload(p, kind, data):
    p.locator(f"#inputs [data-type={kind}]").set_input_files(data)


def export(p, folder, mode):
    p.evaluate("window.showSaveFilePicker=undefined")
    with p.expect_download() as event:
        menu(p, "exports", mode)
    target = folder / (mode + ".html")
    event.value.save_as(target)
    return target


def field(p, key, value):
    el = p.locator(f"#inspector [data-field={key}]")
    el.fill(str(value))
    el.press("Tab")


def test_editor(browser):
    p = open_app(browser)
    p.add_script_tag(path=ROOT / "tests" / "browser-regression.js")
    result = p.evaluate("pptTestDrag()")
    assert (
        result["visible"] and result["moved"] and result["before"] == result["after"]
    ), result
    result = p.evaluate("pptTestRenumber()")
    assert result["pass"] and result["sameOrder"] and result["preserved"], result
    p.close()
    p = open_app(browser)
    upload(p, "img", image("sample.svg"))
    button(p, "fill")
    expect(p.locator(ACTIVE + ".fullscreen-cover")).to_have_count(1)
    p.keyboard.press("Control+z")
    expect(p.locator(ACTIVE + ".custom-img")).to_have_count(1)
    p.keyboard.press("Control+Shift+z")
    expect(p.locator(ACTIVE + ".fullscreen-cover")).to_have_count(1)
    p.keyboard.press("Control+z")
    p.locator(ACTIVE + "img").hover()
    p.mouse.wheel(0, -100)
    expect(p.locator(ACTIVE + "img")).to_have_css("width", "630px")
    saved(p)
    p.reload()
    expect(p.locator(ACTIVE + "img")).to_have_css("width", "630px")
    button(p, "add")
    saved(p)
    button(p, "undo")
    saved(p)
    p.reload()
    expect(p.locator(".slide")).to_have_count(1)
    p.locator(ACTIVE + "img").click()
    p.keyboard.press("Control+d")
    ids = p.locator(ACTIVE + "img").evaluate_all("a=>a.map(n=>n.dataset.assetId)")
    assert len(set(ids)) == 2
    p.keyboard.press("Control+a")
    button(p, "group")
    p.keyboard.press("Escape")
    p.locator(ACTIVE + "img").last.click()
    expect(p.locator(".asset-row.selected")).to_have_count(2)
    button(p, "ungroup")
    button(p, "lock", "#asset-list")
    expect(p.locator("#inspector")).to_contain_text("图层已锁定")
    button(p, "lock", "#asset-list")
    button(p, "visibility", "#asset-list")
    expect(p.locator(ACTIVE + "img:visible")).to_have_count(1)
    button(p, "visibility", "#asset-list")
    expect(p.locator(ACTIVE + "img:visible")).to_have_count(2)
    text(p, "第一组")
    p.locator(ACTIVE + ".custom-text").click()
    field(p, "order", 1)
    text(p, "第二组")
    p.locator(ACTIVE + ".custom-text").last.click()
    field(p, "order", 2)
    for width in (1920, 1366, 1280, 1024, 960, 768, 390):
        p.set_viewport_size({"width": width, "height": max(720, int(width * 9 / 16))})
        p.wait_for_timeout(90)
        layout = p.evaluate(
            """()=>{const stage=document.querySelector('#stage');return [document.querySelector('#top').scrollWidth,stage.scrollWidth-stage.clientWidth,stage.scrollHeight-stage.clientHeight]}"""
        )
        assert layout[0] <= width and max(layout[1:]) < 3, (width, layout)
    p.set_viewport_size({"width": 1280, "height": 720})
    button(p, "play")
    expect(p.locator(ACTIVE + ".custom-text").first).to_be_visible()
    expect(p.locator(ACTIVE + ".custom-text").last).not_to_be_visible()
    p.keyboard.press("ArrowRight")
    expect(p.locator(ACTIVE + ".custom-text").last).to_be_visible()
    p.keyboard.press("ArrowLeft")
    expect(p.locator(ACTIVE + ".custom-text").last).not_to_be_visible()
    p.keyboard.press("b")
    expect(p.locator("#shade")).to_be_visible()
    p.keyboard.press("w")
    expect(p.locator("#shade")).to_have_css("background-color", "rgb(255, 255, 255)")
    p.keyboard.press("Escape")
    expect(p.locator("#top")).to_be_visible()
    p.close()


def test_timers(browser):
    p = open_app(browser)
    button(p, "timer")
    p.locator(".seg label").last.click()
    submit(p)
    expect(p.locator(TIMER)).to_have_text("00:00")
    field(p, "scale", 260)
    n = p.locator(TIMER)
    assert n.evaluate(
        'n=>parseFloat(n.style.fontSize)>450 && n.style.transform==="none"'
    )
    n.dblclick()
    expect(p.locator("#modal")).to_contain_text("编辑计时器")
    submit(p)
    expect(p.locator("#scale-input")).to_have_value("260")
    p.keyboard.press("Control+c")
    button(p, "add")
    p.keyboard.press("Control+v")
    expect(n).to_have_text("00:00")
    p.keyboard.press("Control+v")
    expect(n).to_have_count(1)
    button(p, "play")
    p.keyboard.press("Space")
    expect(n).to_have_text("00:01")
    n.click()
    expect(n).to_have_attribute("data-timer-state", "paused")
    p.wait_for_timeout(1100)
    expect(n).to_have_text("00:01")
    n.click()
    expect(n).to_have_text("00:02")
    n.hover()
    n.locator(".timer-reset").click()
    expect(n).to_have_text("00:00")
    expect(n).to_have_attribute("data-timer-state", "ready")
    n.click()
    p.keyboard.press("r")
    expect(n).to_have_text("00:00")
    p.keyboard.press("Escape")
    n.dblclick()
    p.locator(".seg label").first.click()
    p.locator("[name=t1]").fill("0")
    p.locator("[name=t2]").fill("2")
    p.locator("[name=warn]").check()
    submit(p)
    button(p, "play")
    n.click()
    expect(n).to_have_class(re.compile("warn"))
    expect(n).to_have_attribute("data-timer-state", "done")
    expect(n).to_have_text("00:00")
    n.hover()
    n.locator(".timer-reset").click()
    expect(n).to_have_text("00:02")
    expect(n).to_have_attribute("data-timer-state", "ready")
    p.keyboard.press("1")
    p.keyboard.press("Enter")
    expect(n).to_have_text("00:00")
    p.keyboard.press("ArrowRight")
    p.keyboard.press("ArrowRight")
    p.keyboard.press("ArrowRight")
    expect(n).to_have_text("00:02")
    p.keyboard.press("Escape")
    expect(n).to_have_text("00:02")
    p.close()


def test_timer_up_reset(browser):
    p = open_app(browser)
    key = p.keyboard.press
    timer = p.locator(TIMER)
    slide = p.locator(".slide.active")
    button(p, "add")
    p.locator("#inspector [data-field=skip]").check()
    button(p, "add")
    for order in (1, 2):
        text(p, f"步骤 {order}")
        p.locator(ACTIVE + ".custom-text").last.click()
        field(p, "order", order)
    button(p, "timer")
    p.locator("#modal [data-min='1']").click()
    submit(p)
    button(p, "add")
    button(p, "timer")
    p.locator("#modal .seg label").last.click()
    submit(p)
    button(p, "add")
    p.evaluate("() => {window.ms=0; performance.now=()=>window.ms}")
    button(p, "play")
    # No timer: return as usual. A stopwatch started less than a second ago
    # also reads 00:00, but must reset rather than navigate.
    key("ArrowUp")
    expect(slide).to_have_attribute("data-page-name", "第 4 页")
    key("ArrowDown")
    expect(timer).to_have_text("00:00")
    expect(timer).to_have_attribute("data-timer-state", "running")
    key("ArrowUp")
    expect(timer).to_have_attribute("data-timer-state", "ready")
    expect(slide).to_have_attribute("data-page-name", "第 4 页")
    key("ArrowDown")
    p.evaluate("ms+=5400")
    key("ArrowDown")
    expect(timer).to_have_attribute("data-timer-state", "paused")
    expect(timer).to_have_text("00:05")
    key("ArrowUp")
    expect(timer).to_have_text("00:00")
    key("ArrowUp")
    expect(timer).to_have_text("01:00")
    # Reset must leave revealed steps intact. The next ↑ skips the hidden
    # slide instead of rewinding the animation on this one.
    key("ArrowRight")
    key("ArrowDown")
    p.evaluate("ms+=61000;document.dispatchEvent(new Event('visibilitychange'))")
    expect(timer).to_have_attribute("data-timer-state", "done")
    key("ArrowUp")
    expect(timer).to_have_attribute("data-timer-state", "ready")
    expect(timer).to_have_text("01:00")
    expect(slide.get_by_text("步骤 2")).to_be_visible()
    key("ArrowUp")
    expect(slide).to_have_attribute("data-page-name", "第 1 页")
    key("ArrowRight")
    expect(timer).to_have_text("01:00")
    key("ArrowUp")
    expect(slide).to_have_attribute("data-page-name", "第 1 页")
    p.close()


def test_timer_controls(browser):
    p = open_app(browser, 1024, 600)
    timer = p.locator(TIMER)
    digits = timer.locator(".countdown-display")
    bar = timer.locator(".timer-controls")
    toggle = bar.locator("[data-do=clock]")
    reset = bar.get_by_role("button", name="重置计时器")
    switch = p.locator("#modal [name=showControls]")
    preview = p.locator("#timer-control-preview")
    panel = p.locator("#inspector [data-field=showControls]")
    button(p, "timer")
    expect(switch).not_to_be_checked()
    expect(preview).to_be_hidden()
    switch.check()
    expect(preview).to_be_visible()
    assert p.locator("#modal .content").evaluate("n=>n.scrollHeight===n.clientHeight")
    p.locator(".seg label").last.click()
    expect(switch).to_be_checked()
    submit(p)
    expect(panel).to_be_checked()
    expect(bar).to_have_count(0)
    expect(p.locator("#page-list .timer-controls")).to_have_count(0)
    # Editing an existing timer offers the same choice. Cancel must not apply it.
    timer.dblclick()
    expect(switch).to_be_checked()
    switch.uncheck()
    expect(preview).to_be_hidden()
    button(p, "close", "#modal")
    expect(panel).to_be_checked()
    panel.uncheck()
    button(p, "play")
    expect(bar).to_have_count(0)
    expect(timer.locator(".timer-reset")).to_have_count(1)
    p.keyboard.press("Escape")
    timer.click()
    panel.check()
    field(p, "scale", 210)
    saved(p)
    p.reload()
    timer.click()
    expect(panel).to_be_checked()
    button(p, "add")
    button(p, "timer")
    expect(switch).not_to_be_checked()
    p.locator("[name=t1]").fill("0")
    p.locator("[name=t2]").fill("2")
    p.locator("[name=warn]").check()
    switch.check()
    submit(p)
    field(p, "scale", 55)
    field(p, "rot", 17)
    field(p, "x", 1450)
    field(p, "y", 790)
    button(p, "prev", "#page-controls")
    button(p, "play")
    p.mouse.move(5, 10)
    expect(bar).to_be_visible()
    expect(bar).to_have_css("opacity", "1")
    expect(timer.locator(".timer-reset")).to_have_count(0)
    expect(toggle).to_have_text("开始")
    toggle.click()
    expect(toggle).to_have_text("暂停")
    expect(digits).to_have_text("00:01")
    toggle.click()
    expect(timer).to_have_attribute("data-timer-state", "paused")
    expect(toggle).to_have_text("继续")
    toggle.click()
    expect(digits).to_have_text("00:02")
    reset.click()
    expect(digits).to_have_text("00:00")
    expect(toggle).to_have_text("开始")
    # Keyboard activation must not also trigger the slide's advance action.
    toggle.press("Enter")
    expect(toggle).to_have_text("暂停")
    toggle.press("Space")
    expect(toggle).to_have_text("继续")
    p.keyboard.press("r")
    expect(toggle).to_have_text("开始")
    digits.click()
    expect(toggle).to_have_text("暂停")
    p.keyboard.press("ArrowDown")
    expect(toggle).to_have_text("继续")
    p.keyboard.press("ArrowDown")
    expect(digits).to_have_text("00:02")
    # Keep the buttons upright, clear of the countdown and within the slide.
    for w, h in [(960, 540), (1920, 1080), (768, 600)]:
        p.set_viewport_size({"width": w, "height": h})
        expect(p.locator("#surface")).to_have_css("width", f"{w}px")
        bounds = bar.bounding_box()
        assert 170 < bounds["width"] < 174 and 45 < bounds["height"] < 47, bounds
        assert bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= w, bounds
        assert 0 <= bounds["y"] < digits.bounding_box()["y"] - bounds["height"], bounds
    toggle.click()
    expect(toggle).to_have_text("暂停")
    expect(timer).to_have_attribute("data-timer-state", "done")
    expect(digits).to_have_text("00:00")
    expect(toggle).to_have_text("开始")
    toggle.click()
    expect(toggle).to_have_text("暂停")
    reset.click()
    expect(timer).to_have_attribute("data-timer-state", "ready")
    expect(digits).to_have_text("00:02")
    p.keyboard.press("Escape")
    expect(bar).to_have_count(0)
    button(p, "prev", "#page-controls")
    with TemporaryDirectory() as folder:
        for mode in ["saveAs", "share"]:
            q = open_app(browser, file=export(p, Path(folder), mode))
            button(q, "play", "#welcome" if mode == "share" else "#primary")
            controls = q.locator(TIMER + " .timer-controls")
            controls.get_by_role("button", name="开始计时").click()
            controls.get_by_role("button", name="暂停计时").click()
            expect(controls.get_by_role("button", name="继续计时")).to_be_visible()
            controls.get_by_role("button", name="重置计时器").click()
            expect(q.locator(TIMER)).to_have_attribute("data-timer-state", "ready")
            q.close()
    p.close()


def test_timer_colors(browser):
    p = open_app(browser, 1024, 600)
    dialog = p.locator("#modal")
    toggle = dialog.locator("[data-do=toggleTimerColors]")
    switch = dialog.locator("[name=showControls]")
    preview = dialog.locator(".timer-controls")
    edit = p.locator("#inspector [data-do=editTimerColors]")
    bar = p.locator(TIMER + " .timer-controls")

    def check_colors(group):
        for part, bg, text_color, icon_color in [
            (
                "clock",
                "rgba(17, 34, 51, 0.8)",
                "rgb(255, 255, 238)",
                "rgb(102, 255, 204)",
            ),
            ("reset", "rgb(204, 221, 238)", "rgb(34, 51, 68)", "rgb(0, 85, 153)"),
        ]:
            control = group.locator(f"[data-do={part}]")
            expect(control).to_have_css("background-color", bg)
            expect(control.locator("span")).to_have_css("color", text_color)
            expect(control.locator("svg")).to_have_css("stroke", icon_color)
        expect(group).to_have_css("background-color", "rgba(51, 102, 153, 0)")
        expect(group).to_have_css("box-shadow", "none")
        expect(group).to_have_css("backdrop-filter", "none")

    button(p, "timer")
    expect(toggle).to_be_hidden()
    dialog.locator("[data-min='3']").click()
    switch.check()
    toggle.click()
    assert dialog.locator(".content").evaluate(
        "n=>n.scrollHeight===n.clientHeight && n.scrollWidth===n.clientWidth"
    )
    dialog.locator('[data-theme="薄荷绿"]').click()
    expect(preview.locator("button").first).to_have_css(
        "background-color", "rgb(0, 121, 100)"
    )
    dialog.get_by_role("button", name="恢复默认配色").click()
    expect(dialog.locator("[name=resetAlpha]")).to_have_value("0")
    for key, value in {
        "clockBg": "#112233",
        "clockText": "#ffffee",
        "clockIcon": "#66ffcc",
        "clockAlpha": "80",
        "resetBg": "#ccddee",
        "resetText": "#223344",
        "resetIcon": "#005599",
        "plateBg": "#336699",
        "plateAlpha": "40",
    }.items():
        dialog.locator(f"[name={key}]").fill(value)
    expect(dialog.locator("[name=resetAlpha]")).to_have_value("100")
    expect(preview).to_have_css("background-color", "rgba(51, 102, 153, 0.4)")
    dialog.locator("[name=plateAlpha]").press("Home")
    check_colors(preview)
    dialog.locator(".seg label").last.click()
    dialog.locator(".seg label").first.click()
    expect(dialog.locator("#timer-preview")).to_have_text("03:00")
    switch.uncheck()
    switch.check()
    check_colors(preview)
    submit(p)
    saved(p)
    p.reload()
    p.locator(TIMER).click()
    panel_switch = p.locator("#inspector [data-field=showControls]")
    panel_switch.uncheck()
    expect(edit).to_be_hidden()
    panel_switch.check()
    edit.click()
    expect(dialog.locator("#timer-colors")).to_be_visible()
    expect(dialog.locator("[name=plateBg]")).to_have_value("#336699")
    check_colors(preview)
    dialog.get_by_role("button", name="恢复默认配色").click()
    expect(preview.locator("button").first).to_have_css(
        "background-color", "rgb(8, 105, 220)"
    )
    button(p, "close", "#modal")
    button(p, "play")
    check_colors(bar)
    clock = bar.locator("[data-do=clock]")
    for state in ["暂停", "继续", "暂停"]:
        clock.click()
        expect(clock).to_have_text(state)
        check_colors(bar)
    bar.locator("[data-do=reset]").click()
    check_colors(bar)
    p.keyboard.press("Escape")
    button(p, "add")
    button(p, "timer")
    switch.check()
    toggle.click()
    dialog.locator('[data-theme="午夜蓝"]').click()
    dialog.locator(".seg label").last.click()
    submit(p)
    button(p, "prev", "#page-controls")
    with TemporaryDirectory() as folder:
        for mode in ["saveAs", "share"]:
            path = export(p, Path(folder), mode)
            q = open_app(browser, file=path)
            button(q, "play", "#welcome" if mode == "share" else "#primary")
            controls = q.locator(TIMER + " .timer-controls")
            check_colors(controls)
            q.keyboard.press("End")
            expect(controls.locator("button").first).to_have_css(
                "background-color", "rgb(147, 197, 255)"
            )
            q.close()
    p.close()


def test_group_mode(browser):
    p = open_app(browser, 1024, 600)
    dialog = p.locator("#modal")
    switch = dialog.get_by_role("checkbox", name="分组计时", exact=True)
    music = dialog.locator("[name=groupMusic]")
    board = p.locator("#group-board")
    timer = p.locator(TIMER)
    key = p.keyboard.press
    button(p, "timer")
    expect(switch).not_to_be_checked()
    expect(music).to_be_hidden()
    expect(dialog.locator("#timer-hint")).to_contain_text("普通计时")
    dialog.get_by_text("分组计时", exact=True).click()
    expect(switch).to_be_checked()
    expect(dialog.locator("#timer-hint")).to_contain_text("停表记录")
    music.select_option("rotate")
    submit(p)
    expect(board).to_be_visible()
    p.evaluate("() => {window.ms=0; performance.now=()=>window.ms}")
    button(p, "play")
    key("ArrowDown")
    p.evaluate("ms+=2340")
    key("ArrowDown")
    expect(timer).to_have_attribute("data-timer-state", "recorded")
    key("Escape")
    # A cancelled edit leaves the board intact. Saving the change hides it.
    timer.dblclick()
    switch.uncheck()
    expect(music).to_be_hidden()
    expect(dialog.locator("#timer-hint")).to_contain_text("保留 1 组成绩")
    button(p, "close", "#modal")
    expect(board.locator(".group-list b")).to_have_text("00:02.34")
    timer.dblclick()
    expect(switch).to_be_checked()
    switch.uncheck()
    submit(p)
    expect(board).to_be_hidden()
    expect(p.locator("#inspector [data-field=groupMusic]")).to_be_hidden()
    saved(p)
    p.reload()
    expect(board).to_be_hidden()
    # A normal timer pauses on its second Down, including in both HTML exports.
    with TemporaryDirectory() as folder:
        for mode in ("saveAs", "share"):
            q = open_app(browser, file=export(p, Path(folder), mode))
            button(q, "play", "#welcome" if mode == "share" else "#primary")
            q.keyboard.press("ArrowDown")
            q.keyboard.press("ArrowDown")
            expect(q.locator(TIMER)).to_have_attribute("data-timer-state", "paused")
            expect(q.locator("#group-board")).to_be_hidden()
            if mode == "saveAs":
                q.keyboard.press("Escape")
                q.locator(TIMER).click()
                enable = q.locator("#inspector").get_by_role(
                    "checkbox", name="分组计时", exact=True
                )
                expect(enable).not_to_be_checked()
                enable.check()
                expect(q.locator("#inspector [data-field=groupMusic]")).to_have_value(
                    "rotate"
                )
                expect(q.locator("#group-board .group-list b")).to_have_text(
                    ["00:02.34"]
                )
                button(q, "play")
                q.keyboard.press("ArrowDown")
                q.keyboard.press("ArrowDown")
                expect(q.locator("#group-board .group-list b")).to_have_count(2)
            q.close()
    p.close()


def test_group_preview(browser):
    p = open_app(browser, 1024, 600)
    board = p.locator("#group-board")
    rows = board.locator(".group-list b")
    button(p, "timer")
    p.locator("#modal .seg label").last.click()
    submit(p)
    expect(board).to_be_hidden()
    p.locator("#inspector [data-field=showGroups]").check()
    expect(board.locator(".group-empty")).to_be_visible()
    expect(board.locator("[data-do=recordGroup], .group-hint")).to_have_count(0)
    # Folding and dragging an editing aid must not select layers or alter the show.
    header = board.locator(".group-head b").bounding_box()
    p.mouse.move(header["x"] + 5, header["y"] + 5)
    p.mouse.down()
    p.mouse.move(header["x"] - 180, header["y"] + 5, steps=5)
    p.mouse.up()
    expect(p.locator("#asset-list .selected")).to_have_count(1)
    assert board.bounding_box()["x"] < header["x"] - 150
    button(p, "toggleGroups", "#group-board")
    expect(board.locator("[aria-expanded=false]")).to_be_visible()
    p.evaluate("() => {window.ms=0; performance.now=()=>window.ms}")
    button(p, "play")
    expect(board.locator("[data-do=recordGroup]")).to_be_visible()
    assert board.bounding_box()["x"] > 700
    for ms in [12340, 4210, 3570, 9900]:
        p.keyboard.press("ArrowDown")
        p.evaluate("x => {ms+=x}", ms)
        p.keyboard.press("ArrowDown")
        p.keyboard.press("ArrowUp")
    p.keyboard.press("Escape")
    expect(board.locator("[aria-expanded=false]")).to_be_visible()
    button(p, "toggleGroups", "#group-board")
    expect(rows).to_have_text(["00:12.34", "00:04.21", "00:03.57", "00:09.90"])
    expect(rows.last).to_be_in_viewport()
    expect(p.locator("#asset-list .selected")).to_have_count(0)
    button(p, "manageGroups", "#group-board")
    button(p, "undoGroup", "#modal")
    expect(rows).to_have_count(3)
    button(p, "add")
    expect(board).to_be_hidden()
    button(p, "prev", "#page-controls")
    expect(rows.last).to_have_text("00:03.57")
    button(p, "visibility", "#asset-list")
    expect(board).to_be_hidden()
    button(p, "visibility", "#asset-list")
    expect(board).to_be_visible()
    expect(p.locator(".slide #group-board, .mini #group-board")).to_have_count(0)
    with TemporaryDirectory() as folder:
        q = open_app(browser, 1024, 600, file=export(p, Path(folder), "saveAs"))
        preview = q.locator("#group-board")
        expect(preview.locator(".group-list b")).to_have_text(
            ["00:12.34", "00:04.21", "00:03.57"]
        )
        assert preview.evaluate(
            "n=>{const l=n.querySelector('.group-list');return l.scrollTop + l.clientHeight >= l.scrollHeight - 1}"
        )
        for w, h in [(1024, 600), (1440, 900), (390, 780)]:
            q.set_viewport_size({"width": w, "height": h})
            q.wait_for_function("""() => {
                const board=document.querySelector('#group-board').getBoundingClientRect();
                const surface=document.querySelector('#surface').getBoundingClientRect();
                const timer=document.querySelector('.slide.active .countdown-timer').getBoundingClientRect();
                return board.left>=surface.left && board.top>=surface.top && board.right<=surface.right && board.bottom<=surface.bottom && board.bottom<=timer.top;
            }""")
        q.close()
    # Turning off a count-up timer's group mode hides even a folded board,
    # without discarding the results or making them inaccessible.
    button(p, "toggleGroups", "#group-board")
    p.locator(TIMER).click()
    switch = p.locator("#inspector [data-field=showGroups]")
    switch.uncheck()
    expect(board).to_be_hidden()
    expect(p.locator("#inspector [data-do=manageGroups]")).to_contain_text("3 组")
    button(p, "play")
    expect(board).to_be_hidden()
    p.keyboard.press("Escape")
    expect(board).to_be_hidden()
    p.locator(TIMER).click()
    switch.check()
    expect(rows.last).to_be_visible()
    expect(rows.last).to_have_text("00:03.57")
    switch.uncheck()
    button(p, "manageGroups", "#inspector")
    expect(p.locator("#group-text")).to_have_value(re.compile(r"第 3 组　00:03\.57"))
    button(p, "clearGroups", "#modal")
    submit(p)
    expect(board).to_be_hidden()
    p.close()


def test_group_times(browser):
    p = open_app(browser, 1024, 600)
    timer = p.locator(TIMER)
    digits = timer.locator(".countdown-display")
    board = p.locator("#group-board")
    groups = board.get_by_role("listitem")
    record = board.locator("[data-do=recordGroup]")
    switch = p.locator("#modal [name=showGroups]")
    note = p.locator(ACTIVE + ".custom-text:not(.countdown-timer)")
    button(p, "timer")
    expect(switch).not_to_be_checked()
    switch.check()
    p.locator("#modal [name=showControls]").check()
    assert p.locator("#modal .content").evaluate("n=>n.scrollHeight===n.clientHeight")
    p.locator(".seg label").last.click()
    submit(p)
    expect(board).to_be_visible()
    expect(board.locator(".group-empty")).to_have_text("暂无记录")
    # Use an exact monotonic clock, independent of CI/browser input latency.
    p.evaluate("() => {window.ms=0; performance.now=()=>window.ms}")
    button(p, "play")
    expect(record).to_be_disabled()
    button(p, "clock", TIMER)
    p.evaluate("ms+=12340")
    button(p, "clock", TIMER)
    p.evaluate("ms+=30000")
    button(p, "clock", TIMER)
    p.evaluate("ms+=1120")
    record.click()
    expect(groups).to_have_count(1)
    expect(groups.first.locator("b")).to_have_text("00:13.46")
    expect(digits).to_have_text("00:00")
    expect(record).to_be_disabled()
    p.keyboard.press("g")
    expect(groups).to_have_count(1)
    # Dragging, clicking a result and resetting cannot advance or erase scores.
    header = board.locator(".group-head b").bounding_box()
    p.mouse.move(header["x"] + 5, header["y"] + 5)
    p.mouse.down()
    p.mouse.move(95, 110, steps=6)
    p.mouse.up()
    assert board.bounding_box()["x"] < 100
    groups.first.click()
    expect(timer).to_have_attribute("data-timer-state", "ready")
    digits.click()
    p.keyboard.press("r")
    expect(groups).to_have_count(1)
    digits.click()
    p.evaluate("ms+=3600010")
    digits.click()
    p.evaluate("ms+=60000")
    p.keyboard.press("g")
    expect(groups.last.locator("b")).to_have_text("01:00:00.01")
    expect(record).to_have_text("记录第 3 组")
    assert board.bounding_box()["x"] < 100
    p.keyboard.press("Escape")
    saved(p)
    p.reload()
    timer.click()
    expect(p.locator("#inspector [data-field=showGroups]")).to_be_checked()
    button(p, "manageGroups", "#inspector")
    expect(p.locator("#group-text")).to_have_value(
        "第 1 组　00:13.46\n第 2 组　01:00:00.01"
    )
    p.evaluate(
        "() => {navigator.clipboard.writeText = async text => {window.copied = text}}"
    )
    button(p, "copyGroups", "#modal")
    assert p.evaluate("window.copied") == p.locator("#group-text").input_value()
    button(p, "close", "#modal")
    menu(p, "pageMenu", "duplicate")
    button(p, "timer")
    expect(switch).to_be_checked()
    switch.uncheck()
    p.locator("#modal [name=showControls]").uncheck()
    p.locator(".seg label").first.click()
    p.locator("#modal [name=t1]").fill("1")
    submit(p)
    expect(p.locator("#inspector [data-do=manageGroups]")).to_have_count(0)
    p.evaluate("() => {window.ms=0; performance.now=()=>window.ms}")
    button(p, "play")
    expect(board).to_be_hidden()
    expect(digits).to_have_text("01:00")
    digits.click()
    p.evaluate("ms+=12340")
    p.locator("#show-toggle").click()
    button(p, "recordGroup", "#playbar")
    expect(groups).to_have_count(1)
    expect(groups.first.locator("b")).to_have_text("00:12.34")
    expect(digits).to_have_text("01:00")
    digits.click()
    p.evaluate("ms+=67000;document.dispatchEvent(new Event('visibilitychange'))")
    expect(timer).to_have_attribute("data-timer-state", "done")
    record.click()
    expect(groups.last.locator("b")).to_have_text("01:00.00")
    button(p, "toggleGroups", "#group-board")
    expect(board).to_be_hidden()
    p.locator("#show-toggle").click()
    button(p, "toggleGroups", "#playbar")
    button(p, "manageGroups", "#group-board")
    button(p, "undoGroup", "#modal")
    expect(groups).to_have_count(1)
    p.keyboard.press("Home")
    expect(groups).to_have_count(2)
    p.keyboard.press("End")
    expect(groups).to_have_count(1)
    button(p, "manageGroups", "#group-board")
    button(p, "clearGroups", "#modal")
    button(p, "close", "#modal")
    expect(groups).to_have_count(1)
    button(p, "manageGroups", "#group-board")
    button(p, "clearGroups", "#modal")
    submit(p)
    expect(groups).to_have_count(0)
    p.keyboard.press("Home")
    expect(groups).to_have_count(2)
    p.keyboard.press("Escape")
    with TemporaryDirectory() as folder:
        for mode in ["saveAs", "share"]:
            q = open_app(browser, file=export(p, Path(folder), mode))
            button(q, "play", "#welcome" if mode == "share" else "#primary")
            expect(q.locator("#group-board .group-list b")).to_have_text(
                ["00:13.46", "01:00:00.01"]
            )
            button(q, "clock", TIMER)
            q.keyboard.press("g")
            expect(q.locator("#group-board [role=listitem]")).to_have_count(3)
            button(q, "manageGroups", "#group-board")
            expect(q.locator("#modal button[type=submit]")).to_have_count(
                0 if mode == "share" else 1
            )
            q.close()
    button(p, "play")
    button(p, "manageGroups", "#group-board")
    submit(p)
    expect(board).to_be_hidden()
    expect(note).to_contain_text("01:00:00.01")
    digits.click()
    p.evaluate("ms+=3000")
    p.keyboard.press("g")
    result = note.bounding_box()
    assert board.bounding_box()["y"] >= result["y"] + result["height"]
    p.keyboard.press("Escape")
    timer.click()
    button(p, "manageGroups", "#inspector")
    expect(p.locator("#modal .primary")).to_have_text("更新本页记录")
    submit(p)
    expect(note).to_have_count(1)
    expect(note).to_contain_text("00:03.00")
    expect(p.locator("#page-list .page-thumb.active")).to_contain_text("00:03.00")
    note.dblclick()
    p.keyboard.insert_text("手动修改的分组结果")
    p.keyboard.press("Escape")
    timer.click()
    button(p, "manageGroups", "#inspector")
    expect(p.locator("#modal .primary")).to_have_text("写入本页")
    button(p, "clearGroups", "#modal")
    submit(p)
    expect(note).to_have_text("手动修改的分组结果")
    p.close()


def test_group_keys(browser):
    p = open_app(browser, 1024, 600)
    timer = p.locator(TIMER)
    digits = timer.locator(".countdown-display")
    rows = p.locator("#group-board .group-list b")

    def down():
        p.keyboard.press("ArrowDown")

    button(p, "timer")
    p.locator("#modal [name=showControls]").check()
    p.locator("#modal [name=showGroups]").check()
    p.locator("#modal [data-min='1']").click()
    expect(p.locator("#modal [name=groupMusic] option")).to_have_text(
        ["独立播放", "同步启停", "每组换歌"]
    )
    submit(p)
    button(p, "add")
    button(p, "timer")
    p.locator("#modal .seg label").last.click()
    submit(p)
    p.locator("#inspector [data-field=showGroups]").check()
    expect(p.locator("#inspector [data-field=groupMusic]")).to_be_visible()
    button(p, "prev", "#page-controls")
    p.evaluate("() => {window.ms=0; performance.now=()=>window.ms}")
    button(p, "play")
    p.keyboard.down("ArrowDown")
    p.keyboard.down("ArrowDown")
    p.keyboard.up("ArrowDown")
    expect(timer).to_have_attribute("data-timer-state", "running")
    p.evaluate("ms+=12340")
    down()
    expect(timer).to_have_attribute("data-timer-state", "recorded")
    expect(rows).to_have_text(["00:12.34"])
    expect(digits).to_have_text("00:48")
    p.evaluate("ms+=30000;document.dispatchEvent(new Event('visibilitychange'))")
    expect(digits).to_have_text("00:48")
    p.keyboard.press("g")
    expect(rows).to_have_count(1)
    button(p, "reset", TIMER)
    expect(digits).to_have_text("01:00")
    expect(rows).to_have_count(1)
    p.keyboard.press("PageDown")
    p.evaluate("ms+=2880")
    p.keyboard.press("PageDown")
    expect(rows).to_have_text(["00:12.34", "00:02.88"])
    hint = p.locator("#group-board .group-hint")
    expect(hint).to_contain_text("↓ 下一页")
    p.keyboard.press("PageDown")
    expect(digits).to_have_text("00:00")
    expect(timer).to_have_attribute("data-timer-state", "ready")
    expect(rows).to_have_count(0)
    p.keyboard.press("ArrowUp")
    expect(rows).to_have_text(["00:12.34", "00:02.88"])
    down()
    expect(digits).to_have_text("01:00")
    p.evaluate("ms+=68000;document.dispatchEvent(new Event('visibilitychange'))")
    expect(digits).to_have_text("00:00")
    down()
    expect(rows.last).to_have_text("01:00.00")
    down()
    expect(rows).to_have_count(0)
    down()
    p.evaluate("ms+=7321")
    digits.click()
    p.evaluate("ms+=9100")
    down()
    expect(rows).to_have_text(["00:07.32"])
    expect(digits).to_have_text("00:07")
    # On the final slide ↓ cannot start a new group, even after writing
    # results to the slide and collapsing the board.
    down()
    expect(rows).to_have_text(["00:07.32"])
    expect(digits).to_have_text("00:07")
    button(p, "manageGroups", "#group-board")
    submit(p)
    down()
    expect(timer).to_have_attribute("data-timer-state", "recorded")
    expect(digits).to_have_text("00:07")
    p.keyboard.press("ArrowUp")
    expect(digits).to_have_text("00:00")
    down()
    expect(timer).to_have_attribute("data-timer-state", "running")
    p.evaluate("ms+=3800")
    down()
    expect(rows).to_have_text(["00:07.32", "00:03.80"])
    expect(hint).to_contain_text("↑ 重置")
    p.keyboard.down("ArrowUp")
    p.keyboard.down("ArrowUp")
    p.keyboard.up("ArrowUp")
    expect(timer).to_have_attribute("data-timer-state", "ready")
    expect(digits).to_have_text("00:00")
    expect(rows).to_have_text(["00:07.32", "00:03.80"])
    expect(hint).to_contain_text("↑ 上一页")
    p.keyboard.press("ArrowUp")
    expect(rows).to_have_count(3)
    down()
    p.keyboard.press("ArrowUp")
    expect(digits).to_have_text("01:00")
    expect(rows).to_have_count(3)
    p.keyboard.press("ArrowUp")
    expect(rows).to_have_count(3)
    p.close()


def test_group_down_next(browser):
    p = open_app(browser)
    # The third ↓ goes to the next visible slide even with pending animations.
    for order in (1, 2):
        text(p, f"步骤 {order}")
        p.locator(ACTIVE + ".custom-text").last.click()
        field(p, "order", order)
    button(p, "timer")
    p.locator("#modal .seg label").last.click()
    p.locator("#modal [name=showGroups]").check()
    submit(p)
    button(p, "add")
    p.locator("#inspector [data-field=skip]").check()
    button(p, "add")
    button(p, "prev", "#page-controls")
    button(p, "prev", "#page-controls")
    with TemporaryDirectory() as folder:
        for mode in ("saveAs", "share"):
            q = open_app(browser, file=export(p, Path(folder), mode))
            q.evaluate("() => {window.ms=0; performance.now=()=>window.ms}")
            button(q, "play", "#welcome" if mode == "share" else "#primary")
            rows = q.locator("#group-board .group-list b")
            key = q.keyboard.press
            key("ArrowDown")
            q.evaluate("ms+=4250")
            q.keyboard.down("ArrowDown")
            q.keyboard.down("ArrowDown")
            q.keyboard.up("ArrowDown")
            expect(rows).to_have_text(["00:04.25"])
            expect(q.locator(TIMER)).to_have_attribute("data-timer-state", "recorded")
            expect(q.locator(TIMER + " .countdown-display")).to_have_text("00:04")
            key("ArrowDown")
            expect(q.locator(".slide.active")).to_have_attribute(
                "data-page-name", "第 3 页"
            )
            key("ArrowUp")
            expect(rows).to_have_text(["00:04.25"])
            expect(q.locator(TIMER)).to_have_attribute("data-timer-state", "ready")
            q.close()
    # A temporary board can be closed between recording and pressing ↓.
    button(p, "timer")
    p.locator("#modal [name=showGroups]").uncheck()
    submit(p)
    button(p, "play")
    p.locator("#show-toggle").click()
    p.locator("#playbar").get_by_role("button", name="临时分组计时").click()
    p.keyboard.press("ArrowDown")
    p.keyboard.press("ArrowDown")
    expect(p.locator("#group-board .group-list b")).to_have_count(1)
    button(p, "toggleGroups", "#group-board")
    p.keyboard.press("ArrowDown")
    expect(p.locator(".slide.active")).to_have_attribute("data-page-name", "第 3 页")
    p.close()


def test_group_music(browser):
    p = open_app(browser)
    timer = p.locator(TIMER)
    rows = p.locator("#group-board .group-list b")
    mode = p.locator("#modal [name=mode]")
    key = p.keyboard.press

    def check_song(count, seconds):
        p.wait_for_function(
            f"tracks.length==={count} && !tracks.at(-1).paused && tracks.at(-1).duration==={seconds} && tracks.at(-1).currentTime>0"
        )
        assert p.evaluate("tracks.slice(0,-1).every(a=>a.paused)")

    upload(p, "audio", [audio(12), audio(13)])
    saved(p)
    button(p, "music", "#inspector")
    mode.select_option("steps")
    p.locator("[name=ending]").select_option("sequence")
    submit(p)
    button(p, "timer")
    p.locator("#modal .seg label").last.click()
    p.locator("#modal [name=showGroups]").check()
    p.locator("#modal [name=showControls]").check()
    expect(p.locator("#modal [name=groupMusic]")).to_have_value("independent")
    submit(p)
    button(p, "add")
    button(p, "prev", "#page-controls")
    saved(p)
    p.reload()
    watch_music(p)
    # An already playing local playlist cannot steal ↓ from the timer.
    button(p, "play")
    check_song(1, 12)
    expect(timer).to_have_attribute("data-timer-state", "ready")
    key("ArrowDown")
    key("ArrowDown")
    expect(rows).to_have_count(1)
    key("ArrowUp")
    expect(timer).to_have_attribute("data-timer-state", "ready")
    check_song(1, 12)
    key("ArrowRight")
    expect(timer).to_have_count(0)
    assert p.evaluate("tracks[0].paused")
    key("Escape")
    button(p, "prev", "#page-controls")
    button(p, "music", "#inspector")
    expect(mode).to_have_value("independent")
    expect(p.locator("#songs [data-do=toggleSongCue]")).to_have_count(0)
    p.locator("#modal [name=groupManual]").check()
    submit(p)
    button(p, "play")
    assert p.evaluate("tracks.length===1")
    p.locator("#show-toggle").click()
    button(p, "toggleMusic", "#playbar")
    check_song(2, 12)
    key("ArrowDown")
    key("ArrowDown")
    check_song(2, 12)
    key("ArrowDown")
    expect(timer).to_have_count(0)
    assert p.evaluate("tracks.length===2 && tracks.at(-1).paused")
    key("ArrowUp")
    expect(rows).to_have_count(2)
    key("Escape")
    # Sync starts on cue and always returns to the first song.
    button(p, "music", "#inspector")
    mode.select_option("sync")
    submit(p)
    timer.click()
    select = p.locator("#inspector [data-field=groupMusic]")
    expect(select).to_have_value("sync")
    button(p, "play")
    assert p.evaluate("tracks.length===2")
    key("ArrowDown")
    check_song(3, 12)
    button(p, "clock", TIMER)
    assert p.evaluate("tracks.at(-1).paused")
    button(p, "clock", TIMER)
    check_song(3, 12)
    key("ArrowDown")
    assert p.evaluate("tracks.at(-1).paused")
    key("ArrowUp")
    key("ArrowDown")
    check_song(4, 12)
    key("ArrowDown")
    expect(rows).to_have_count(4)
    key("ArrowUp")
    key("ArrowDown")
    check_song(5, 12)
    key("ArrowUp")
    assert p.evaluate("tracks.at(-1).paused")
    expect(rows).to_have_count(4)
    key("Escape")
    # Rotation follows the recorded group count, not the number of starts.
    timer.click()
    select.select_option("rotate")
    saved(p)
    p.reload()
    button(p, "music", "#inspector")
    expect(mode).to_have_value("rotate")
    expect(p.locator("[name=ending] option[value=sequence]")).to_have_count(0)
    button(p, "close", "#modal")
    with TemporaryDirectory() as temp:
        show = export(p, Path(temp), "share")
        q = open_app(browser, file=show)
        watch_music(q)
        button(q, "play", "#welcome")
        q.keyboard.press("ArrowDown")
        q.wait_for_function("tracks.length===1 && !tracks[0].paused")
        q.keyboard.press("ArrowDown")
        q.keyboard.press("ArrowDown")
        expect(q.locator(TIMER)).to_have_count(0)
        assert q.evaluate("tracks.length===1 && tracks[0].paused")
        q.keyboard.press("ArrowUp")
        expect(q.locator("#group-board .group-list b")).to_have_count(5)
        q.keyboard.press("ArrowDown")
        q.wait_for_function(
            "tracks.length===2 && tracks[0].paused && tracks[1].duration===13 && !tracks[1].paused"
        )
        q.close()
    watch_music(p)
    button(p, "play")
    key("ArrowDown")
    check_song(1, 12)
    key("ArrowUp")
    expect(timer).to_have_attribute("data-timer-state", "ready")
    assert p.evaluate("tracks.at(-1).paused")
    key("ArrowDown")
    check_song(2, 12)
    key("ArrowDown")
    key("ArrowUp")
    key("ArrowDown")
    check_song(3, 13)
    key("ArrowDown")
    key("ArrowUp")
    key("ArrowDown")
    check_song(4, 12)
    p.evaluate('tracks.at(-1).dispatchEvent(new Event("ended"))')
    assert p.evaluate("tracks.length===4 && tracks.at(-1).paused")
    expect(timer).to_have_attribute("data-timer-state", "running")
    key("ArrowDown")
    button(p, "manageGroups", "#group-board")
    button(p, "undoGroup", "#modal")
    key("ArrowUp")
    key("ArrowDown")
    check_song(5, 12)
    key("Escape")
    timer.click()
    p.locator("#inspector [data-field=showGroups]").uncheck()
    key("Escape")
    button(p, "music", "#inspector")
    expect(mode).to_have_value("steps")
    expect(p.locator("#songs [data-do=toggleSongCue]")).to_have_count(2)
    p.close()


def test_library(browser):
    p = open_app(browser)
    upload(p, "batch", [image("10.svg"), image("2.svg"), image("1.svg")])
    submit(p)
    expect(p.locator("#page-list .pname")).to_have_text(["1", "2", "10"])
    menu(p, "projectMenu", "rename")
    p.locator("[name=val]").fill("Studio 测试")
    submit(p)
    menu(p, "projectMenu", "backup")
    expect(p.locator("#toast")).to_contain_text("备份")
    menu(p, "pageMenu", "template")
    expect(p.locator("#toast")).to_contain_text("个人模板")
    menu(p, "tools", "templates")
    button(p, "openEntry")
    expect(p.locator(".slide")).to_have_count(4)
    menu(p, "projectMenu", "versions")
    button(p, "openEntry")
    expect(p.locator(".slide")).to_have_count(3)
    expect(p.locator("#name")).to_contain_text("恢复版")
    menu(p, "projectMenu", "projects")
    expect(p.locator(".library article")).to_have_count(2)
    p.locator("[data-do=openEntry]").last.click()
    expect(p.locator(".slide")).to_have_count(4)
    menu(p, "pageMenu", "skip")
    menu(p, "playMenu", "playFirst")
    expect(p.locator(".slide.active")).to_have_attribute("data-page-name", "1")
    p.keyboard.press("ArrowRight")
    expect(p.locator(".slide.active")).to_have_attribute("data-page-name", "2")
    p.keyboard.press("Escape")
    p.close()


def check_media(p):
    expect(p.locator(ACTIVE + "video")).to_have_js_property("videoWidth", 320)
    expect(p.locator(ACTIVE + "img")).to_have_js_property("naturalWidth", 600)
    expect(p.frame_locator(ACTIVE + "iframe").locator("#text")).to_have_text(
        "HTML 测试"
    )
    expect(p.locator(".trackBtn")).to_contain_text("2 首 · 1s.wav")
    expect(p.locator("#page-list .media-badge.note")).to_have_count(1)
    expect(p.locator("#page-list .media-badge.video")).to_have_count(1)
    expect(p.locator("#page-list .preview .media-badge")).to_have_count(0)
    expect(p.locator(ACTIVE + ".custom-text")).to_have_text("Hello </script> & 你好")


def test_media(browser, second, folder):
    p = open_app(browser)
    upload(p, "img", image("sample.svg"))
    upload(
        p,
        "html",
        filedata(
            "sample.html",
            "text/html",
            '<!doctype html><meta charset="utf-8"><button id="text" style="position:fixed;inset:25%" onclick="this.innerText=42">HTML 测试</button>'.encode(),
        ),
    )
    p.locator(ACTIVE + ".frame-shield").dblclick()
    expect(p.frame_locator(ACTIVE + "iframe").locator("#text")).to_be_visible()
    p.locator(ACTIVE + "iframe").click()
    expect(p.frame_locator(ACTIVE + "iframe").locator("#text")).to_have_text("42")
    button(p, "reloadFrame")
    button(p, "interact")
    upload(p, "video", video(p))
    button(p, "fill")
    expect(p.locator(ACTIVE + "video")).to_have_css("object-fit", "contain")
    upload(p, "audio", audio(1))
    saved(p)
    upload(p, "audio", audio(2))
    saved(p)
    text(p, "Hello </script> & 你好")
    saved(p)
    p.reload()
    check_media(p)
    menu(p, "tools", "check")
    expect(p.locator("#modal")).to_contain_text("0 项提示")
    button(p, "close", "#modal")
    watch_music(p)
    button(p, "play")
    expect(p.locator(ACTIVE + "video")).to_have_js_property("paused", False)
    p.wait_for_function("tracks.length===1 && tracks[0].volume < .2")
    p.locator(ACTIVE + "video").evaluate("v=>v.muted=true")
    p.wait_for_function("tracks[0].volume > .8")
    p.keyboard.press("Escape")
    expect(p.locator(ACTIVE + "video")).to_have_js_property("paused", True)
    edit = export(p, folder, "saveAs")
    show = export(p, folder, "share")
    p.close()
    q = open_app(second)
    upload(q, "project", edit)
    saved(q)
    q.reload()
    check_media(q)
    q.close()
    q = open_app(second, file=edit)
    check_media(q)
    reexport = export(q, folder, "saveAs")
    q.close()
    q = open_app(browser, file=reexport)
    check_media(q)
    q.close()
    q = open_app(second, file=show)
    expect(q.locator("#top")).not_to_be_visible()
    button(q, "play", "#welcome")
    expect(q.locator(ACTIVE + "video")).to_have_js_property("paused", False)
    expect(q.locator(ACTIVE + "video")).to_have_js_property("controls", False)
    expect(q.locator("#video-preview")).to_have_count(0)
    q.keyboard.press("Escape")
    expect(q.locator("#welcome")).to_be_visible()
    q.close()


def test_first_frame(browser):
    p = open_app(browser)
    button(p, "add")
    upload(p, "video", video(p))
    button(p, "fill")
    field(p, "start", 0.8)
    saved(p)
    button(p, "prev", "#page-controls")
    # Cold start on slide one: no live player has ever visited the second page.
    p.reload()
    expect(p.locator(".slide.active")).to_have_attribute("data-page-name", "第 1 页")
    expect(p.locator("video")).to_have_count(0)
    selector = '[data-page="1"] .preview img.fullscreen-video'
    thumb = p.locator("#page-list " + selector)
    expect(thumb).to_have_attribute("src", re.compile("^data:image/jpeg;"))
    first = thumb.get_attribute("src")

    def pixel(node):
        return node.evaluate("""async n=>{
          if(n.decode) await n.decode();
          const g=document.createElement('canvas').getContext('2d');
          g.drawImage(n,0,0,1,1);return Array.from(g.getImageData(0,0,1,1).data).slice(0,3);
        }""")

    color = pixel(thumb)
    assert color[0] < 42 and 85 < color[1] < 115 and 125 < color[2] < 155, color
    button(p, "overview")
    expect(p.locator(".overview " + selector)).to_have_attribute("src", first)
    button(p, "close", "#modal")
    button(p, "next", "#page-controls")
    v = p.locator(ACTIVE + "video")
    v.click()
    expect(p.locator("#seek-video")).to_be_enabled()
    v.evaluate("v=>{v.currentTime=1.1}")
    expect(v).to_have_js_property("seeking", False)
    assert pixel(v)[0] > color[0] + 45
    expect(thumb).to_have_attribute("src", first)
    upload(p, "poster", image("poster.svg", "orange"))
    expect(thumb).to_have_attribute("src", re.compile("^blob:"))
    assert pixel(thumb)[0] > 245
    button(p, "firstFrame")
    expect(thumb).to_have_attribute("src", first)
    button(p, "undo")
    expect(thumb).to_have_attribute("src", re.compile("^blob:"))
    button(p, "redo")
    expect(thumb).to_have_attribute("src", first)
    p.close()


def test_video_preview(browser):
    p = open_app(browser)
    upload(p, "video", video(p, frames=39))
    saved(p)
    v = p.locator(ACTIVE + "video")
    bar = p.locator("#video-preview")
    seek = bar.locator("input[type=range]")
    play = bar.locator("button")
    expect(seek).to_be_enabled()
    expect(v).to_have_js_property("controls", False)
    duration = v.evaluate(
        "v=>Number.isFinite(v.duration)?v.duration:v.buffered.end(v.buffered.length-1)"
    )
    assert 0 < float(seek.get_attribute("max")) <= duration
    before = v.bounding_box()

    def drag_to(fraction):
        rect = seek.bounding_box()
        y = rect["y"] + rect["height"] / 2
        left = rect["x"] + 7
        width = rect["width"] - 14
        pos = seek.evaluate("s=>(s.value-s.min)/(s.max-s.min)")
        p.mouse.move(left + width * pos, y)
        p.mouse.down()
        p.mouse.move(left + width * fraction, y, steps=8)
        expect(v).to_have_js_property("paused", True)
        expect(v).to_have_js_property("seeking", False)
        assert (
            abs(
                v.evaluate("v=>v.currentTime")
                - (
                    float(seek.get_attribute("min")) * (1 - fraction)
                    + float(seek.get_attribute("max")) * fraction
                )
            )
            < 0.08
        )
        p.mouse.up()

    # The editor can scrub without starting, moving or changing the video.
    drag_to(0.65)
    expect(v).to_have_js_property("paused", True)
    assert v.bounding_box() == before
    expect(p.locator("[data-field=start]")).to_have_value("0")
    expect(p.locator("[data-field=end]")).to_have_value("0")
    expect(p.locator("#project-status")).to_contain_text("本机已保存")
    play.click()
    expect(play).to_have_attribute("aria-label", "暂停预览")
    expect(v).to_have_js_property("paused", False)
    drag_to(0.16)
    expect(v).to_have_js_property("paused", False)
    p.wait_for_function(
        "document.querySelector('.slide.active video').currentTime > .85"
    )
    button(p, "testVideo", "#inspector")
    expect(v).to_have_js_property("paused", True)
    expect(play).to_have_attribute("aria-label", "播放预览")
    field(p, "start", 0.3)
    field(p, "end", 2.4)
    p.locator("[data-field=resume]").check()
    expect(seek).to_have_attribute("min", "0.3")
    expect(seek).to_have_attribute("max", "2.4")
    drag_to(0.7)
    expect(v).to_have_js_property("paused", True)
    # Even with resume enabled a new show starts at the authored start point.
    button(p, "play")
    expect(bar).to_have_count(0)
    expect(v).to_have_js_property("controls", False)
    expect(v).to_have_js_property("paused", True)
    assert abs(v.evaluate("v=>v.currentTime") - 0.3) < 0.02
    v.evaluate(
        "v=>{v.play=()=>Promise.reject(new DOMException('blocked','NotAllowedError'))}"
    )
    v.click()
    expect(p.locator("#toast")).to_contain_text("请点一下视频")
    expect(v).to_have_js_property("paused", True)
    v.evaluate("v=>{delete v.play}")
    v.click()
    expect(v).to_have_js_property("paused", False)
    v.hover()
    expect(bar).to_have_count(0)
    p.keyboard.press("Escape")
    expect(bar).to_have_count(0)
    v.dblclick()
    expect(play).to_have_attribute("aria-label", "暂停预览")
    drag_to(1)
    expect(play).to_have_attribute("aria-label", "播放预览")
    play.click()
    expect(v).to_have_js_property("paused", False)
    assert v.evaluate("v=>v.currentTime") < 1.3
    p.locator("#stage").click(position={"x": 8, "y": 8})
    expect(bar).to_have_count(0)
    expect(v).to_have_js_property("paused", True)
    v.click()
    button(p, "fill")
    p.set_viewport_size({"width": 390, "height": 780})
    expect(bar).to_be_in_viewport(ratio=0.99)
    drag_to(0.4)
    touch = p.context.new_cdp_session(p)
    touch.send("Emulation.setTouchEmulationEnabled", {"enabled": True})
    rect = seek.bounding_box()
    for i in range(6):
        touch.send(
            "Input.dispatchTouchEvent",
            {
                "type": "touchMove" if i else "touchStart",
                "touchPoints": [
                    {
                        "x": rect["x"] + 7 + (rect["width"] - 14) * (0.4 + i * 0.07),
                        "y": rect["y"] + rect["height"] / 2,
                    }
                ],
            },
        )
    touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    expect(v).to_have_js_property("paused", True)
    assert abs(v.evaluate("v=>v.currentTime") - 1.875) < 0.09
    button(p, "play")
    expect(v).to_have_js_property("controls", False)
    expect(bar).to_have_count(0)
    expect(v).to_have_js_property("paused", False)
    p.close()


def test_pages(browser):
    p = open_app(browser, 1600, 900)
    p.locator("#inspector [data-field=ratio]").select_option("900:1600")
    rect = p.locator("#surface").bounding_box()
    assert abs(rect["width"] / rect["height"] - 9 / 16) < 0.01
    p.locator("#inspector [data-field=ratio]").select_option("1600:900")
    p.locator("[data-field=safe]").check()
    expect(p.locator("#surface")).to_have_class("safe")
    menu(p, "shape", "addShape")
    expect(p.locator("#handles [data-h]")).to_have_count(9)
    field(p, "x", 1280)
    field(p, "y", 700)
    button(p, "add")
    button(p, "add")
    button(p, "overview")
    button(p, "pickPages")
    p.locator('.overview [data-page="1"]').click()
    button(p, "hidePages")
    expect(p.locator(".overview .skipped")).to_have_count(1)
    p.locator('.overview [data-page="0"]').click()
    p.locator(ACTIVE + ".shape").click()
    p.locator("[data-field=action]").select_option("jump")
    p.locator("[data-field=target]").select_option(index=3)
    # Resize the playback viewport without changing the native full-screen window.
    # Other cases use real full screen; Chromium headless disallows resizing it.
    p.evaluate("document.documentElement.requestFullscreen = undefined")
    button(p, "play")
    for w, h in [(1920, 1080), (1280, 720), (1024, 768)]:
        p.set_viewport_size({"width": w, "height": h})
        p.wait_for_timeout(120)
        stage = p.locator("#surface").bounding_box()
        box = p.locator(ACTIVE + ".shape").bounding_box()
        assert (
            abs((box["x"] + box["width"] / 2 - stage["x"]) / stage["width"] - 0.8)
            < 0.001
        )
        assert box["x"] + box["width"] <= w + 1 and box["y"] + box["height"] <= h + 1
    p.locator(ACTIVE + ".shape").click()
    expect(p.locator(".slide.active")).to_have_attribute("data-page-name", "第 3 页")
    p.keyboard.press("l")
    expect(p.locator("#laser")).to_be_visible()
    p.keyboard.press("p")
    p.mouse.move(250, 240)
    p.mouse.down()
    p.mouse.move(300, 280, steps=5)
    p.mouse.up()
    ink = 'document.querySelector("#ink").getContext("2d").getImageData(275,260,1,1).data[3]'
    assert p.evaluate(ink) > 0
    p.keyboard.press("e")
    assert p.evaluate(ink) == 0
    p.keyboard.press("p")
    p.keyboard.press("Escape")
    expect(p.locator("#top")).to_be_visible()
    field(p, "secs", 1)
    p.keyboard.press("Escape")
    button(p, "prev", "#page-controls")
    button(p, "prev", "#page-controls")
    field(p, "secs", 1)
    menu(p, "playMenu", "loop")
    expect(p.locator(".slide.active")).to_have_attribute("data-page-name", "第 3 页")
    expect(p.locator(".slide.active")).to_have_attribute("data-page-name", "第 1 页")
    p.close()


def test_file(browser):
    p = open_app(browser)
    p.evaluate("""() => {
      window.picks=0; window.showSaveFilePicker=async()=>{window.picks++;return {createWritable:async()=>{
      const parts=[];return {write:s=>parts.push(s),close:()=>{window.result=parts.join('')}}}}}
    }""")
    text(p, "first")
    p.keyboard.press("Control+s")
    p.wait_for_function("""window.result?.includes('"text":"first"')""")
    text(p, "second")
    p.keyboard.press("Control+s")
    p.wait_for_function("""window.result?.includes('"text":"second"')""")
    assert p.evaluate("window.picks") == 1
    p.keyboard.press("Control+Shift+s")
    p.wait_for_function("window.picks===2")
    p.close()


def watch_music(p):
    p.evaluate(
        """()=>{window.tracks=[];window.Audio=class extends Audio {constructor(url){super(url);tracks.push(this)}}}"""
    )


def test_music(browser):
    p = open_app(browser)
    watch_music(p)
    upload(p, "audio", audio(6))
    button(p, "music", "#inspector")
    p.locator("[name=scope]").select_option("global")
    submit(p)
    button(p, "add")
    button(p, "prev", "#page-controls")
    assert not p.evaluate("tracks.length")
    button(p, "play")
    p.wait_for_function("tracks.length===1 && tracks[0].currentTime>0")
    p.keyboard.press("ArrowRight")
    assert p.evaluate("tracks.length===1&&!tracks[0].paused")
    p.keyboard.press("m")
    assert p.evaluate("tracks[0].muted")
    p.keyboard.press("Escape")
    assert p.evaluate("tracks[0].paused")
    button(p, "prev", "#page-controls")
    button(p, "music", "#inspector")
    p.locator("[name=scope]").select_option("page")
    p.locator("[name=mode]").select_option("timer")
    submit(p)
    button(p, "timer")
    submit(p)
    button(p, "play")
    assert p.evaluate("tracks.length===1")
    p.keyboard.press("Space")
    p.wait_for_function("tracks.length===2 && tracks[1].currentTime>0")
    p.locator(TIMER).click()
    assert p.evaluate("tracks[1].paused")
    p.locator(TIMER).click()
    assert p.evaluate("!tracks[1].paused")
    p.keyboard.press("r")
    assert p.evaluate("tracks[1].paused")
    # The optional buttons must follow the same timer-linked music settings.
    p.keyboard.press("Escape")
    p.locator(TIMER).click()
    p.locator("#inspector [data-field=showControls]").check()
    button(p, "play")
    bar = p.locator(TIMER + " .timer-controls")
    bar.get_by_role("button", name="开始计时").click()
    p.wait_for_function("tracks.length===3 && tracks[2].currentTime>0")
    bar.get_by_role("button", name="暂停计时").click()
    assert p.evaluate("tracks[2].paused")
    bar.get_by_role("button", name="继续计时").click()
    assert p.evaluate("tracks.length===3 && !tracks[2].paused")
    bar.get_by_role("button", name="重置计时器").click()
    assert p.evaluate("tracks[2].paused")
    bar.get_by_role("button", name="开始计时").click()
    p.wait_for_function("tracks.length===4 && tracks[3].currentTime>0")
    p.keyboard.press("g")
    assert p.evaluate("tracks[3].paused")
    expect(p.locator("#group-board [role=listitem]")).to_have_count(1)
    p.close()


def test_music_steps(browser):
    p = open_app(browser)
    upload(p, "audio", audio(12))
    expect(p.locator("#page-list .media-badge.note")).to_be_visible()
    button(p, "add")
    button(p, "prev", "#page-controls")
    button(p, "music", "#inspector")
    scope = p.locator("[name=scope]")
    mode = p.locator("[name=mode]")
    end = p.locator("[name=ending]")
    expect(p.locator("#music-time")).to_contain_text("00:12")
    p.locator("[name=offset]").fill("12")
    assert not p.locator("[name=offset]").evaluate("e => e.checkValidity()")
    p.locator("[name=offset]").fill("1.5")
    p.locator("#audition").click()
    expect(p.locator("#audition")).to_have_attribute("aria-label", "暂停试听")
    p.locator("#audition").click()
    expect(p.locator("#audition")).to_have_attribute("aria-label", "试听")
    mode.select_option("steps")
    expect(end.locator("option[value=next]")).to_have_js_property("disabled", True)
    expect(p.locator("[name=stopOnDown]")).to_be_hidden()
    scope.select_option("range")
    expect(p.locator("[name=to]")).to_be_visible()
    expect(mode).to_have_value("auto")
    scope.select_option("page")
    expect(mode).to_have_value("steps")
    submit(p)
    saved(p)
    p.reload()
    expect(p.locator("#page-list .media-badge.note")).to_have_attribute(
        "title", re.compile("点击播放")
    )
    watch_music(p)
    button(p, "play")
    slide = p.locator(".slide.active")
    assert not p.evaluate("tracks.length")
    p.mouse.click(320, 300)
    p.wait_for_function("tracks.length===1 && tracks[0].currentTime>1.5")
    expect(slide).to_have_attribute("data-page-name", "第 1 页")
    p.mouse.click(320, 300)
    assert p.evaluate("tracks[0].paused")
    expect(slide).to_have_attribute("data-page-name", "第 1 页")
    p.mouse.click(320, 300)
    expect(slide).to_have_attribute("data-page-name", "第 2 页")
    p.keyboard.press("ArrowUp")
    assert p.evaluate("tracks.length===1")
    p.keyboard.press("m")
    p.keyboard.press("PageDown")
    p.wait_for_function("tracks.length===2 && !tracks[1].paused && tracks[1].muted")
    p.keyboard.press("m")
    p.keyboard.down("ArrowDown")
    p.keyboard.down("ArrowDown")
    p.keyboard.up("ArrowDown")
    assert p.evaluate("tracks[1].paused")
    expect(slide).to_have_attribute("data-page-name", "第 1 页")
    p.keyboard.press("Space")
    expect(slide).to_have_attribute("data-page-name", "第 2 页")
    p.keyboard.press("Escape")
    with TemporaryDirectory() as temp:
        show = export(p, Path(temp), "share")
        q = open_app(browser, file=show)
        watch_music(q)
        button(q, "play", "#welcome")
        assert not q.evaluate("tracks.length")
        q.keyboard.press("ArrowRight")
        q.wait_for_function("tracks.length===1 && !tracks[0].paused")
        q.keyboard.press("ArrowRight")
        assert q.evaluate("tracks[0].paused")
        expect(q.locator(".slide.active")).to_have_attribute(
            "data-page-name", "第 1 页"
        )
        q.keyboard.press("ArrowRight")
        expect(q.locator(".slide.active")).to_have_attribute(
            "data-page-name", "第 2 页"
        )
        q.close()
    p.close()


def test_music_endings(browser):
    p = open_app(browser)
    upload(p, "audio", audio(10))
    saved(p)
    button(p, "add")
    button(p, "prev", "#page-controls")
    watch_music(p)
    slide = p.locator(".slide.active")
    button(p, "music", "#inspector")
    p.locator("[name=stopOnDown]").check()
    submit(p)
    button(p, "play")
    p.wait_for_function("tracks.length===1 && tracks[0].currentTime>0")
    p.keyboard.down("ArrowDown")
    p.keyboard.down("ArrowDown")
    p.keyboard.up("ArrowDown")
    assert p.evaluate("tracks[0].paused")
    expect(slide).to_have_attribute("data-page-name", "第 1 页")
    p.keyboard.press("ArrowDown")
    expect(slide).to_have_attribute("data-page-name", "第 2 页")
    p.keyboard.press("ArrowUp")
    p.wait_for_function("tracks.length===2 && tracks[1].currentTime>0")
    p.keyboard.press("Escape")
    # A completed song takes no extra stop click. The other mode pages on end.
    for mode, ending in [("steps", "stay"), ("click", "next"), ("auto", "next")]:
        button(p, "music", "#inspector")
        p.locator("[name=mode]").select_option(mode)
        p.locator("[name=ending]").select_option(ending)
        submit(p)
        p.evaluate("tracks.length=0")
        button(p, "play")
        if mode != "auto":
            assert not p.evaluate("tracks.length")
            p.mouse.click(160, 140)
        p.wait_for_function("tracks.length===1 && tracks[0].currentTime>0")
        p.evaluate("tracks[0].currentTime=tracks[0].duration-0.25")
        p.wait_for_function("tracks[0].ended")
        if mode == "steps":
            expect(slide).to_have_attribute("data-page-name", "第 1 页")
            p.mouse.click(160, 140)
        expect(slide).to_have_attribute("data-page-name", "第 2 页")
        p.keyboard.press("Escape")
        button(p, "prev", "#page-controls")
    button(p, "music", "#inspector")
    button(p, "deleteAudio", "#modal")
    expect(p.locator("#page-list .media-badge.note")).to_have_count(0)
    p.close()


def test_music_range(browser):
    p = open_app(browser)
    for _ in range(3):
        button(p, "add")
    p.locator('#page-list [data-page="1"]').click()
    upload(p, "audio", audio(12))
    saved(p)
    button(p, "music", "#inspector")
    p.locator("[name=scope]").select_option("range")
    p.locator("[name=to]").select_option(index=1)
    submit(p)
    expect(p.locator("#page-list .media-badge.note")).to_have_count(1)
    watch_music(p)
    menu(p, "playMenu", "playFirst")
    assert not p.evaluate("tracks.length")
    p.keyboard.press("ArrowRight")
    p.wait_for_function("tracks.length===1 && tracks[0].currentTime>0")
    p.keyboard.press("ArrowRight")
    assert p.evaluate("tracks.length===1 && !tracks[0].paused")
    p.keyboard.press("ArrowRight")
    assert p.evaluate("tracks[0].paused")
    p.keyboard.press("ArrowLeft")
    p.wait_for_function("tracks.length===2 && tracks[1].currentTime>0")
    p.locator("#show-toggle").click()
    button(p, "stopMusic", "#playbar")
    p.keyboard.press("ArrowLeft")
    assert p.evaluate("tracks.length===2 && tracks[1].paused")
    p.close()


def test_playlist(browser):
    p = open_app(browser)
    upload(p, "audio", [audio(12), audio(13)])
    saved(p)
    upload(p, "audio", audio(14))
    saved(p)
    expect(p.locator(".page-thumb")).to_have_count(1)
    text(p, "开场")
    button(p, "add")
    text(p, "结束")
    button(p, "prev", "#page-controls")
    button(p, "music", "#inspector")
    rows = p.locator("#songs [data-do=selectSong]")
    titles = rows.locator("span")
    cues = p.locator("#songs [data-do=toggleSongCue]")
    remove = p.locator("#songs [data-do=deleteAudio]")
    preview = p.locator("#audition")
    expect(p.locator("[data-do=songUp],[data-do=songDown],[name=down]")).to_have_count(
        0
    )
    expect(remove).to_have_count(3)
    expect(titles).to_have_text(["12s.wav", "13s.wav", "14s.wav"])
    expect(cues).to_have_text(["直切", "直切", "先停"])
    expect(p.locator("#music-time")).to_contain_text("00:12")
    p.locator("[name=offset]").fill("1.5")
    cues.first.click()
    preview.click()
    expect(preview).to_have_attribute("aria-label", "暂停试听")
    rows.last.drag_to(rows.nth(1))
    expect(titles).to_have_text(["12s.wav", "14s.wav", "13s.wav"])
    expect(cues).to_have_text(["先停", "先停", "翻页"])
    cues.nth(1).click()
    expect(cues).to_have_text(["先停", "直切", "翻页"])
    expect(p.locator("#song-name")).to_have_text("12s.wav")
    expect(preview).to_have_attribute("aria-label", "暂停试听")
    expect(p.locator("[name=offset]")).to_have_value("1.5")
    rows.nth(1).click()
    expect(preview).to_have_attribute("aria-label", "试听")
    with p.expect_file_chooser() as picker:
        button(p, "replaceAudio", "#modal")
    assert not picker.value.is_multiple()
    picker.value.set_files(audio(15))
    expect(p.locator("#music-time")).to_contain_text("00:15")
    p.locator("[name=offset]").fill("2")
    remove.last.click()
    expect(p.locator("#song-name")).to_have_text("15s.wav")
    expect(cues).to_have_text(["先停", "翻页"])
    with p.expect_file_chooser() as picker:
        button(p, "addSongs", "#modal")
    assert picker.value.is_multiple()
    picker.value.set_files([audio(16), audio(17)])
    rows.last.click()
    remove.last.click()
    expect(titles).to_have_text(["12s.wav", "15s.wav", "16s.wav"])
    expect(p.locator("#song-name")).to_have_text("16s.wav")
    expect(cues).to_have_text(["先停", "直切", "先停"])
    p.locator("[name=ending]").select_option("stay")
    submit(p)
    saved(p)
    p.reload()
    expect(p.locator("#page-list .media-badge.note")).to_have_attribute(
        "title", re.compile("3 首")
    )
    button(p, "music", "#inspector")
    expect(titles).to_have_text(["12s.wav", "15s.wav", "16s.wav"])
    expect(cues).to_have_text(["先停", "直切", "先停"])
    remove.first.click()
    expect(titles).to_have_text(["15s.wav", "16s.wav"])
    remove.first.click()
    expect(titles).to_have_text(["16s.wav"])
    expect(cues).to_have_count(0)
    expect(p.locator("[name=stopOnDown]")).to_be_checked()
    button(p, "close", "#modal")  # Cancel draft deletion.
    menu(p, "tools", "check")
    expect(p.locator("#modal")).to_contain_text("3 个媒体引用 · 0 项提示")
    button(p, "close", "#modal")
    with TemporaryDirectory() as temp:
        show = export(p, Path(temp), "share")
        edit = export(p, Path(temp), "saveAs")
        p.close()
        q = open_app(browser)
        upload(q, "project", edit)
        saved(q)
        q.reload()
        for tab, viewer in [(q, False), (open_app(browser, file=show), True)]:
            watch_music(tab)
            button(tab, "play", "#welcome" if viewer else "#top")
            slide = tab.locator(".slide.active")
            tab.wait_for_function(
                "tracks.length===1 && tracks[0].duration===12 && tracks[0].currentTime>1.5"
            )
            tab.keyboard.down("ArrowDown")
            tab.keyboard.down("ArrowDown")
            tab.keyboard.up("ArrowDown")
            assert tab.evaluate("tracks.length===1 && tracks[0].paused")
            expect(slide).to_have_attribute("data-page-name", "第 1 页")
            tab.keyboard.press("ArrowDown")
            tab.wait_for_function(
                "tracks.length===2 && tracks[1].duration===15 && tracks[1].currentTime>2"
            )
            tab.keyboard.press("PageDown")
            tab.wait_for_function(
                "tracks.length===3 && tracks[1].paused && tracks[2].duration===16 && tracks[2].currentTime>0"
            )
            expect(slide).to_have_attribute("data-page-name", "第 1 页")
            tab.keyboard.press("ArrowDown")
            assert tab.evaluate("tracks[2].paused")
            expect(slide).to_have_attribute("data-page-name", "第 1 页")
            tab.keyboard.press("ArrowDown")
            expect(slide).to_have_attribute("data-page-name", "第 2 页")
            tab.keyboard.press("ArrowUp")
            tab.wait_for_function(
                "tracks.length===4 && tracks[3].duration===12 && tracks[3].currentTime>1.5"
            )
            tab.close()


def test_playlist_sorting(browser):
    p = open_app(browser)
    files = [audio(i) for i in range(19, 31)]
    files[0]["name"] = "开场乐曲 · " + "现场版" * 18 + ".wav"
    names = [file["name"] for file in files]
    upload(p, "audio", files)
    saved(p)
    button(p, "music", "#inspector")
    queue = p.locator("#songs")
    grips = queue.locator(".song-grip")
    rows = queue.locator("[data-do=selectSong]")
    cues = queue.locator("[data-do=toggleSongCue]")
    remove = queue.locator("[data-do=deleteAudio]")
    titles = rows.locator("span")
    expect(titles).to_have_text(names)
    expect(p.locator("#music-time")).to_contain_text("00:19")
    p.locator("[name=offset]").fill("3.5")
    cues.first.click()
    p.locator("#audition").click()
    box = queue.bounding_box()
    x = box["x"] + 22
    top, bottom = box["y"] + 4, box["y"] + box["height"] - 4
    # Hold at either edge: the list scrolls and tracks a stationary pointer.
    for start, y, at_limit, order in [
        (
            grips.first,
            bottom,
            "s.scrollTop+s.clientHeight>=s.scrollHeight-1",
            names[1:] + names[:1],
        ),
        (grips.last, top, "s.scrollTop<1", names),
    ]:
        start.hover()
        p.mouse.down()
        p.mouse.move(x, y, steps=6)
        p.wait_for_function(
            "()=>{const s=document.querySelector('#songs');return " + at_limit + "}"
        )
        expect(p.locator(".music-queue")).to_have_attribute("data-drag-label", names[0])
        p.mouse.up()
        expect(titles).to_have_text(order)
        expect(queue.locator(".current span")).to_have_text(names[0])
        expect(queue.locator(".current [data-do=toggleSongCue]")).to_have_text("先停")
        expect(p.locator("#audition")).to_have_attribute("aria-label", "暂停试听")
    # Neither Escape nor a release outside of the list should commit a drag.
    grips.nth(1).hover()
    p.mouse.down()
    p.mouse.move(x, top + 15, steps=5)
    expect(queue.locator(".before")).to_have_count(1)
    p.keyboard.press("Escape")
    p.mouse.up()
    expect(queue).to_be_visible()
    expect(queue.locator(".dragging, .before, .after")).to_have_count(0)
    rows.nth(1).drag_to(p.locator("#audition"))
    expect(titles).to_have_text(names)
    expect(p.locator("#song-name")).to_have_text(names[0])
    rows.first.press("Alt+ArrowDown")
    expect(titles.nth(1)).to_have_text(names[0])
    expect(rows.nth(1)).to_be_focused()
    p.keyboard.press("Alt+ArrowUp")
    expect(titles).to_have_text(names)
    rows.first.drag_to(remove.nth(2))
    expect(titles).to_have_text(names[1:3] + names[:1] + names[3:])
    remove.first.click()
    expect(titles).to_have_text(names[2:3] + names[:1] + names[3:])
    expect(p.locator("#audition")).to_have_attribute("aria-label", "暂停试听")
    expect(rows.nth(1)).to_have_attribute("aria-pressed", "true")
    expect(p.locator("[name=offset]")).to_have_value("3.5")
    p.locator("[name=scope]").select_option("range")
    expect(cues).to_have_count(0)
    expect(remove).to_have_count(11)
    p.locator("[name=scope]").select_option("page")
    expect(cues.nth(1)).to_have_text("先停")
    submit(p)
    saved(p)
    p.reload()
    button(p, "music", "#inspector")
    expect(titles).to_have_text(names[2:3] + names[:1] + names[3:])
    rows.nth(1).click()
    expect(p.locator("[name=offset]")).to_have_value("3.5")
    expect(cues.nth(1)).to_have_text("先停")
    # Narrow layout and real touch gestures: only the grip should reorder.
    p.set_viewport_size({"width": 390, "height": 780})
    touch = p.context.new_cdp_session(p)
    touch.send("Emulation.setTouchEmulationEnabled", {"enabled": True})

    def swipe(item, delta):
        rect = item.bounding_box()
        tx, ty = rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2
        for step in range(6):
            touch.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchMove" if step else "touchStart",
                    "touchPoints": [{"x": tx, "y": ty + delta * step / 5}],
                },
            )
        touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

    assert queue.evaluate("s=>s.scrollWidth===s.clientWidth")
    swipe(grips.nth(1), -42)
    expect(titles.first).to_have_text(names[0])
    swipe(titles.nth(2), -68)
    p.wait_for_function("document.querySelector('#songs').scrollTop>0")
    expect(titles).to_have_text(names[:1] + names[2:])
    p.close()


def test_playlist_controls(browser):
    p = open_app(browser)
    upload(p, "audio", [audio(24), audio(25)])
    saved(p)
    button(p, "add")
    button(p, "prev", "#page-controls")
    watch_music(p)
    slide = p.locator(".slide.active")
    button(p, "music", "#inspector")
    p.locator("[name=mode]").select_option("steps")
    p.locator("[name=ending]").select_option("stay")
    cues = p.locator("#songs [data-do=toggleSongCue]")
    expect(cues).to_have_text(["先停", "先停"])
    cues.last.click()
    expect(cues).to_have_text(["先停", "翻页"])
    submit(p)
    button(p, "play")
    assert not p.evaluate("tracks.length")
    p.keyboard.press("ArrowDown")
    p.wait_for_function("tracks.length===1 && tracks[0].currentTime>0")
    # Natural end already counts as the stop; the next click plays song 2.
    p.evaluate("tracks[0].currentTime=23.8")
    p.wait_for_function("tracks[0].ended")
    p.mouse.click(190, 180)
    p.wait_for_function(
        "tracks.length===2 && tracks[1].duration===25 && !tracks[1].paused"
    )
    p.locator("#show-toggle").click()
    bar = p.locator(".show-music")
    expect(bar).to_contain_text("2/2 · 25s.wav")
    expect(bar.locator("[data-do=nextSong]")).to_be_disabled()
    bar.locator("input[type=range]").fill("39")
    button(p, "prevSong", "#playbar")
    p.wait_for_function(
        "tracks.length===3 && tracks[1].paused && tracks[2].duration===24 && tracks[2].volume===0.39"
    )
    expect(bar.locator("[data-do=prevSong]")).to_be_disabled()
    button(p, "nextSong", "#playbar")
    p.wait_for_function(
        "tracks.length===4 && tracks[2].paused && tracks[3].duration===25"
    )
    p.mouse.click(190, 180)
    p.mouse.click(190, 180)
    expect(slide).to_have_attribute("data-page-name", "第 2 页")
    assert p.evaluate("tracks.every(a=>a.paused)")
    p.keyboard.press("Escape")
    button(p, "prev", "#page-controls")
    for ending in ["next", "repeat", "sequence"]:
        button(p, "music", "#inspector")
        p.locator("[name=mode]").select_option("auto")
        p.locator("[name=ending]").select_option(ending)
        submit(p)
        p.evaluate("tracks.length=0")
        button(p, "play")
        p.wait_for_function("tracks.length===1 && tracks[0].currentTime>0")
        p.evaluate("tracks[0].currentTime=23.8")
        p.wait_for_function(
            "tracks.length===2 && tracks[1].currentTime>0 && tracks[1].duration===25"
        )
        expect(slide).to_have_attribute("data-page-name", "第 1 页")
        p.evaluate("tracks[1].currentTime=24.8")
        p.wait_for_function("tracks[1].ended")
        if ending == "next":
            expect(slide).to_have_attribute("data-page-name", "第 2 页")
        else:
            expect(slide).to_have_attribute("data-page-name", "第 1 页")
            if ending == "repeat":
                p.wait_for_function(
                    "tracks.length===3 && tracks[2].duration===24 && tracks[2].currentTime>0"
                )
            else:
                assert p.evaluate("tracks.length===2 && tracks.every(a=>a.paused)")
        p.keyboard.press("Escape")
        if ending == "next":
            button(p, "prev", "#page-controls")
    # Global lists keep their cursor across pages, without eating navigation.
    button(p, "music", "#inspector")
    p.locator("[name=scope]").select_option("global")
    expect(cues).to_have_count(0)
    submit(p)
    p.evaluate("tracks.length=0")
    button(p, "play")
    p.locator("#show-toggle").click()
    button(p, "nextSong", "#playbar")
    p.wait_for_function("tracks.length===2 && tracks[1].currentTime>0")
    p.keyboard.press("ArrowDown")
    expect(slide).to_have_attribute("data-page-name", "第 2 页")
    assert p.evaluate("tracks.length===2 && !tracks[1].paused && tracks[0].paused")
    p.close()


def test_mouse_reset(browser):
    p = open_app(browser)
    button(p, "timer")
    submit(p)
    field(p, "scale", 260)
    expect(p.locator(".timer-reset")).to_have_count(0)
    upload(p, "audio", [audio(18), audio(21)])
    saved(p)
    watch_music(p)
    button(p, "play")
    t = p.locator(TIMER)
    reset = t.get_by_role("button", name="复位计时器")
    p.mouse.move(12, 15)
    expect(reset).to_have_css("opacity", "0")
    t.click()
    expect(t).to_have_text("04:59")
    p.keyboard.press("ArrowDown")
    p.wait_for_function(
        "tracks.length===2 && tracks[0].paused && tracks[1].duration===21 && tracks[1].currentTime>0"
    )
    for w, h in [(1366, 768), (940, 600), (1024, 450)]:
        p.set_viewport_size({"width": w, "height": h})
        t.hover()
        reset.hover()
        expect(reset).to_have_css("opacity", "1")
        r = reset.bounding_box()
        assert 35 < r["width"] < 37 and 0 < r["x"] < w - 35 and 0 < r["y"] < h - 35, r
    reset.click()
    expect(t).to_have_attribute("data-timer-state", "ready")
    expect(t).to_have_text("05:00")
    assert p.evaluate("tracks.length===2 && tracks[1].paused")
    t.click()
    p.wait_for_function(
        "tracks.length===3 && tracks[2].duration===18 && tracks[2].currentTime>0"
    )
    p.keyboard.press("r")
    expect(t).to_have_attribute("data-timer-state", "ready")
    p.keyboard.press("Escape")
    expect(p.locator(".timer-reset")).to_have_count(0)
    p.close()


def test_show_tools(browser):
    p = open_app(browser)
    upload(p, "audio", audio(15))
    saved(p)
    button(p, "music", "#inspector")
    p.locator("[name=scope]").select_option("global")
    p.locator("[name=duckMusic]").check()
    submit(p)
    button(p, "add")
    upload(p, "audio", audio(12))
    saved(p)
    button(p, "music", "#inspector")
    p.locator("[name=mode]").select_option("manual")
    submit(p)
    button(p, "add")
    button(p, "prev", "#page-controls")
    watch_music(p)
    button(p, "play")
    p.wait_for_function("tracks.length===1 && tracks[0].currentTime>0")
    menu_button = p.locator("#show-toggle")
    bar = p.locator("#playbar")
    expect(bar).to_be_hidden()
    p.mouse.move(600, 766)
    expect(menu_button).to_have_class(re.compile("hinted"))
    expect(bar).to_be_hidden()
    expect(menu_button).to_have_css("opacity", "0")
    menu_button.click()
    expect(menu_button).to_have_attribute("aria-expanded", "true")
    expect(bar).to_be_visible()
    expect(bar.locator(".show-music")).to_have_count(2)
    local = bar.locator(".show-music").filter(has_text="本页")
    control = local.locator('[data-do="toggleMusic"]')
    control.click()
    p.wait_for_function(
        "tracks.length===2 && tracks[1].currentTime>0 && tracks[0].volume<0.2"
    )
    slider = local.locator("input[type=range]")
    slider.fill("42")
    slider.press("ArrowRight")
    expect(local.locator("output")).to_have_text("43%")
    assert p.evaluate("Math.abs(tracks[1].volume - .43) < .001")
    control.click()
    assert p.evaluate("tracks[1].paused && tracks[0].volume>0.8")
    control.click()
    assert p.evaluate("!tracks[1].paused && tracks.length===2")
    local.locator('[data-do="stopMusic"]').click()
    assert p.evaluate("tracks[1].paused && tracks[0].volume>0.8")
    p.mouse.click(160, 180)
    expect(bar).to_be_hidden()
    expect(p.locator(".slide.active")).to_have_attribute("data-page-name", "第 2 页")
    menu_button.click()
    button(p, "next", "#playbar")
    expect(p.locator(".slide.active")).to_have_attribute("data-page-name", "第 3 页")
    expect(bar).to_be_hidden()
    assert p.evaluate("!tracks[0].paused && tracks.length===2")
    menu_button.click()
    button(p, "exit", "#playbar")
    assert p.evaluate("tracks[0].paused")
    button(p, "prev", "#page-controls")
    button(p, "play")
    menu_button.click()
    expect(local.locator("output")).to_have_text("85%")
    p.close()


def test_drag_scroll(browser):
    p = open_app(browser, 1280, 720)
    names = ["起点", "第一百页", "第 3 页"] + [""] * 12 + ["终点"]
    slides = "".join(f'<div class="slide" data-page-name="{n}"></div>' for n in names)
    html = f'<main id="presentation-container">{slides}</main>'
    upload(p, "project", filedata("names.html", "text/html", html.encode()))
    saved(p)
    rail = p.locator("#page-list")
    expect(rail.locator(".pname")).to_have_text(["起点", "终点"])
    expect(rail.locator(".page-meta small")).to_have_count(len(names))
    box = rail.bounding_box()
    x = box["x"] + box["width"] * 0.53
    top = box["y"]
    bottom = top + box["height"]
    p.mouse.move(x, top + 38)
    p.mouse.down()
    p.mouse.move(x, top + 60, steps=4)
    p.mouse.move(x, bottom - 12, steps=8)
    p.mouse.move(x, bottom - 9)
    p.wait_for_function("document.querySelector('#page-list').scrollTop>150")
    p.mouse.move(x, (top + bottom) / 2, steps=4)
    p.wait_for_timeout(100)
    pos = rail.evaluate("e=>e.scrollTop")
    p.wait_for_timeout(180)
    assert pos == rail.evaluate("e=>e.scrollTop")
    p.mouse.move(x, bottom - 9, steps=5)
    p.mouse.move(x, bottom - 7)
    p.wait_for_function(
        "()=>{const s=document.querySelector('#page-list');return s.scrollTop+s.clientHeight>=s.scrollHeight-1}"
    )
    p.mouse.up()
    expect(rail.locator(".page-thumb").last.locator(".pname")).to_have_text("起点")
    p.mouse.move(x, bottom - 68)
    p.mouse.down()
    p.mouse.move(x, bottom - 92, steps=4)
    p.mouse.move(x, top + 11, steps=8)
    p.mouse.move(x, top + 8)
    p.wait_for_function("document.querySelector('#page-list').scrollTop<=1")
    p.mouse.up()
    expect(rail.locator(".page-thumb").first.locator(".pname")).to_have_text("起点")
    expect(rail.locator(".before, .after")).to_have_count(0)
    p.close()


def test_edits(browser):
    p = open_app(browser)
    p.locator("#surface").dblclick()
    p.keyboard.insert_text("改动前")
    p.keyboard.press("Escape")
    p.locator(ACTIVE + ".custom-text").dblclick()
    p.keyboard.insert_text("改动后")
    p.keyboard.press("Escape")
    expect(p.locator(ACTIVE + ".custom-text")).to_have_text("改动后")
    p.locator(ACTIVE + ".custom-text").click()
    button(p, "bold")
    field(p, "size", 72)
    field(p, "x", 400)
    text(p, "文字二")
    p.locator(ACTIVE + ".custom-text").first.click()
    button(p, "brush")
    p.locator(ACTIVE + ".custom-text").last.click()
    expect(p.locator(ACTIVE + ".custom-text").last).to_have_css("font-weight", "700")
    upload(p, "img", image("图1.svg"))
    button(p, "crop")
    p.locator("[name=v0]").fill("10")
    submit(p)
    field(p, "alpha", 65)
    field(p, "radius", 25)
    with p.expect_file_chooser() as chooser:
        button(p, "replace")
    chooser.value.set_files(image("图2.svg", "red"))
    expect(p.locator(".asset-row").first).to_contain_text("图2")
    img = p.locator(ACTIVE + "img")
    expect(img).to_have_css("opacity", "0.65")
    expect(img).to_have_css("border-radius", "25px")
    assert "10%" in img.evaluate("n=>n.style.clipPath")
    p.evaluate(
        """()=>{let dt=new DataTransfer();dt.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>'],'screen.svg',{type:'image/svg+xml'}));document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true}))}"""
    )
    expect(p.locator(ACTIVE + "img")).to_have_count(2)
    p.evaluate(
        """()=>{let dt=new DataTransfer();dt.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>'],'drag.svg',{type:'image/svg+xml'}));document.querySelector('#stage').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true}))}"""
    )
    expect(p.locator(ACTIVE + "img")).to_have_count(3)
    p.close()


def test_imports(browser):
    p = open_app(browser)
    svg = image("source.svg")["buffer"]
    uri = "data:image/svg+xml;base64," + base64.b64encode(svg).decode()
    file = f'''<!doctype html><main id="presentation-container">
      <div class="slide" data-page-name="兼容测试">
        <div class="custom-text countdown-timer" data-total-ms="83000" data-remaining-ms="4300" data-scale="1.5" data-layer-order="2"></div>
        <img class="custom-img" src="{uri}" data-layer-order="1">
      </div></main>'''
    upload(p, "project", filedata("v1.html", "text/html", file.encode()))
    saved(p)
    p.reload()
    expect(p.locator(TIMER)).to_have_text("01:23")
    expect(p.locator(ACTIVE + "img")).to_have_js_property("naturalWidth", 600)
    assert p.locator(ACTIVE + ".item").first.evaluate("e=>e.tagName") == "IMG"
    upload(
        p,
        "project",
        filedata("unrelated.html", "text/html", b"<!doctype html><h1>Blank</h1>"),
    )
    expect(p.locator("#project-status")).to_contain_text("导入失败")
    expect(p.locator(TIMER)).to_have_text("01:23")
    p.close()


def test_restored_canvas(browser):
    # Upgrade a real saved record from a viewport shorter than the screen.
    p = open_app(browser, 1920, 918)
    expect(p.locator("#project-menu")).to_have_text("PPT Studio")
    expect(p.locator("#name")).to_be_hidden()
    p.locator("#project-menu img").evaluate("i => i.decode()")
    svg = b"""<svg xmlns="http://www.w3.org/2000/svg" width="3200" height="1800">
      <rect width="100%" height="100%" fill="white"/>
      <rect width="100%" height="32" fill="red"/>
      <rect y="1768" width="100%" height="32" fill="blue"/></svg>"""
    uri = "data:image/svg+xml;base64," + base64.b64encode(svg).decode()
    v1 = f'''<main id="presentation-container"><div class="slide">
        <img class="fullscreen-cover" src="{uri}"></div></main>'''
    upload(p, "project", filedata("v1.html", "text/html", v1.encode()))
    saved(p)
    ratio = p.locator("#inspector [data-field=ratio]")
    cover = p.locator(ACTIVE + "img.fullscreen-cover")
    expect(ratio).to_have_value("1600:900")
    expect(cover).to_have_css("object-fit", "contain")
    # Recreate the output of the old importer, retaining the real media ID.
    p.evaluate("""async () => {
      const db = await new Promise(resolve => {
        const r = indexedDB.open('PPTStudio2'); r.onsuccess = () => resolve(r.result);
      });
      const tx = db.transaction('docs','readwrite'), store = tx.objectStore('docs');
      const req = store.getAll();
      req.onsuccess = () => {
        const [r] = req.result;
        Object.assign(r.doc, {w:1920,h:918,legacy:true,name:'旧版演示 · 已迁移'});
        Object.assign(r.doc.pages[0].items[0], {fill:'cover',x:960,y:459});
        store.put(r, r.doc.id);
      };
      await new Promise((ok,fail) => {tx.oncomplete=ok;tx.onabort=fail;});db.close();
    }""")
    p.reload()
    expect(ratio).to_have_value("1600:900")
    expect(p.locator("#name")).to_be_hidden()
    expect(p).to_have_title("PPT Studio")
    expect(cover).to_have_css("object-fit", "contain")
    expect(cover).to_have_js_property("naturalWidth", 3200)
    button(p, "play")
    p.set_viewport_size({"width": 1920, "height": 1080})
    expect(p.locator("#surface")).to_have_css("height", "1080px")
    assert {k: round(v, 2) for k, v in cover.bounding_box().items()} == {
        "x": 0,
        "y": 0,
        "width": 1920,
        "height": 1080,
    }
    p.keyboard.press("Escape")
    menu(p, "projectMenu", "rename")
    p.locator("[name=val]").fill("自定义标题")
    submit(p)
    saved(p)
    p.reload()
    expect(p.locator("#name")).to_have_text("自定义标题")
    expect(ratio).to_have_value("1600:900")
    expect(cover).to_have_attribute("data-tx", "0")
    expect(cover).to_have_attribute("data-ty", "0")
    ratio.select_option("1200:900")
    cover.click()
    p.locator("#inspector [data-field=fill]").select_option("cover")
    saved(p)
    p.reload()
    expect(ratio).to_have_value("1200:900")
    expect(cover).to_have_css("object-fit", "cover")
    p.close()


def test_complete_media(browser):
    p = open_app(browser, 1440, 900)
    upload(p, "img", image("slide.svg"))
    button(p, "fill")
    expect(p.locator(ACTIVE + "img")).to_have_css("object-fit", "contain")
    button(p, "fill")
    button(p, "background")
    expect(p.locator(ACTIVE + "img")).to_have_css("object-fit", "contain")
    # Matching full-page legacy images can also identify standard and portrait slides.
    for w, h in [(1200, 900), (900, 1600)]:
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}"/>'.encode()
        uri = "data:image/svg+xml;base64," + base64.b64encode(svg).decode()
        file = f'<main id="presentation-container"><div class="slide"><img class="fullscreen-cover" src="{uri}"></div></main>'
        upload(p, "project", filedata("test.html", "text/html", file.encode()))
        expect(p.locator("#inspector [data-field=ratio]")).to_have_value(f"{w}:{h}")
        saved(p)
    p.close()


def test_conflicts(browser):
    context = browser.new_context()
    p = context.new_page()
    context.route(URL, lambda r: r.fulfill(path=ROOT / "index.html"))
    p.goto(URL)
    p.wait_for_selector("body:not(.boot)")
    text(p, "共享起点")
    saved(p)
    q = p.context.new_page()
    q.route(URL, lambda r: r.fulfill(path=ROOT / "index.html"))
    q.goto(URL)
    expect(q.locator(ACTIVE + ".custom-text")).to_have_text("共享起点")
    text(p, "先保存的修改")
    saved(p)
    text(q, "较旧窗口的修改")
    expect(q.locator("#project-status")).to_contain_text("保存失败")
    p.reload()
    expect(p.locator(ACTIVE + ".custom-text")).to_have_text(
        ["共享起点", "先保存的修改"]
    )
    q.close()
    context.close()


def pdf_pictures(p, count, box="1200 675"):
    with p.expect_download(timeout=20000) as event:
        submit(p)
    download = event.value
    assert download.suggested_filename.endswith(".pdf")
    data = download.path().read_bytes()
    assert data.startswith(b"%PDF-1.4") and data.endswith(b"%%EOF\n")
    assert data.count(f"/MediaBox [0 0 {box}]".encode()) == count
    start = int(data.split(b"startxref\n")[-1].splitlines()[0])
    table = data[start:].splitlines()
    assert table[:2] == [b"xref", f"0 {4 + 2 * count}".encode()]
    pictures = []
    for i, row in enumerate(table[3 : 6 + 2 * count], 1):
        pos = int(row[:10])
        assert data.startswith(f"{i} 0 obj\n".encode(), pos)
        header = data[pos : pos + 256].split(b"\nstream\n")[0]
        if b"/DCTDecode" not in header:
            continue
        offset = pos + len(header) + len(b"\nstream\n")
        length = int(re.search(rb"/Length (\d+)", header)[1])
        assert data.startswith(b"\nendstream", offset + length)
        pictures.append(base64.b64encode(data[offset : offset + length]).decode())
    assert len(pictures) == count
    # Inspect the actual images in the download without another PDF dependency.
    return p.evaluate(
        """async pages => Promise.all(pages.map(async data => {
      const im = new Image(); im.src = 'data:image/jpeg;base64,'+data; await im.decode();
      const c = document.createElement('canvas'); c.width=im.width; c.height=im.height;
      const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);
      const pixel=(x,y)=>Array.from(g.getImageData(x*im.width,y*im.height,1,1).data).slice(0,3);
      const mid = g.getImageData(im.width*.38,im.height*.43,im.width*.24,im.height*.14).data;
      let ink=0;for(let i=0;i<mid.length;i+=4) if(mid[i]<90 && mid[i+1]<90) ink++;
      return {size:[im.width,im.height],middle:pixel(.5,.5),badge:pixel(.927,.05),
        left:pixel(.25,.25),right:pixel(.75,.75),ink};
    }))""",
        pictures,
    )


def test_pdf(browser):
    p = open_app(browser)
    upload(p, "img", image("背景.svg", "skyblue"))
    button(p, "fill")
    text(p, "测试 <PDF> & A")
    button(p, "add")
    p.locator("#inspector [data-field=skip]").check()
    p.locator("#inspector [data-field=bgType]").select_option("gradient")
    button(p, "timer")
    p.locator("#modal [name=showControls]").check()
    submit(p)
    button(p, "add")
    clip = video(p)
    upload(p, "video", clip)
    button(p, "fill")
    button(p, "add")
    upload(p, "video", clip)
    upload(p, "poster", image("自选封面.svg", "orange"))
    saved(p)
    v = p.locator(ACTIVE + "video")
    v.evaluate("v=>{ v.currentTime=.4 }")
    expect(v).to_have_js_property("seeking", False)
    before = v.evaluate("v=>[v.currentTime,v.paused,v.controls,v.poster]")
    menu(p, "exports", "pdf")
    scope = p.locator("#modal [name=scope]")
    expect(scope).to_have_value("shown")
    expect(p.locator("#modal output")).to_contain_text("3 页 · 2 页含视频")
    scope.select_option("all")
    pictures = pdf_pictures(p, 4)
    first, timer, frame, poster = pictures
    assert all(pic["size"] == [3200, 1800] for pic in pictures)
    assert first["ink"] > 1000 and first["badge"][2] > 210
    assert (
        timer["ink"] > 10000
        and timer["left"] != timer["right"]
        and min(timer["badge"]) > 160
    )
    assert 85 < frame["middle"][1] < 115 and 125 < frame["middle"][2] < 155
    assert max(frame["badge"]) < 82 and max(poster["badge"]) < 105
    assert poster["middle"][0] > 240 and poster["middle"][2] < 20
    assert v.evaluate("v=>[v.currentTime,v.paused,v.controls,v.poster]") == before
    expect(p.locator("#video-preview")).to_be_visible()
    saved(p)
    button(p, "visibility", "#asset-list")
    menu(p, "exports", "pdf")
    expect(p.locator("#modal output")).to_contain_text("3 页 · 1 页含视频")
    p.locator("#modal [name=quality]").select_option("1920")
    pics = pdf_pictures(p, 3)
    assert pics[-1]["size"] == [1920, 1080] and min(pics[-1]["badge"]) > 248
    # A cancelled render must not initiate any download, even after closing.
    downloads = []
    p.on("download", lambda d: downloads.append(d))
    menu(p, "exports", "pdf")
    p.evaluate(
        "() => {const m=document.querySelector('#modal'); m.querySelector('form').requestSubmit(); m.close()}"
    )
    button(p, "add")
    p.locator("#inspector [data-field=ratio]").select_option("900:1600")
    menu(p, "shape", "addShape")
    menu(p, "exports", "pdf")
    scope.select_option("one")
    expect(p.locator("#modal output")).not_to_contain_text("含视频")
    single = pdf_pictures(p, 1, "675 1200")[0]
    assert single["size"] == [1800, 3200] and single["middle"] != single["left"]
    assert len(downloads) == 1 and "第 5 页" in downloads[0].suggested_filename
    # Even an unsupported video must be represented, not silently omitted.
    button(p, "add")
    p.locator("#inspector [data-field=ratio]").select_option("1200:900")
    upload(p, "video", filedata("broken.mp4", "video/mp4", b"not a movie"))
    button(p, "fill")
    menu(p, "exports", "pdf")
    scope.select_option("one")
    fallback = pdf_pictures(p, 1, "900 675")[0]
    expect(p.locator("#toast")).to_contain_text("第 6 页无法提取视频画面")
    assert fallback["size"] == [3200, 2400] and fallback["ink"] > 1000
    p.close()


def test_online_web(browser):
    # Return a scrollable, independent site, not the app's document or a srcdoc.
    site = "https://slides.test/"
    address = site + "guide?q=x&view=long#intro"
    selector = ACTIVE + ".web-frame iframe"
    requests = []

    def serve(route):
        req = route.request
        requests.append((req.url, req.headers.get("referer")))
        route.fulfill(
            content_type="text/html; charset=utf-8",
            body="""<!doctype html>
          <meta charset="utf-8"><body style="margin:0;min-height:6500px">
          <div id="intro">Web page</div>
          <button style="position:fixed;inset:40% 20%" onclick="this.textContent='Clicked'">Click</button>
          <input style="position:fixed;top:8%;height:12%;width:60%;left:20%" onclick="this.value='Clicked'">
          <script>addEventListener('keydown',e=>{e.preventDefault();document.title='Key caught'})</script>""",
        )

    def check_keys(q):
        frame = q.frame_locator(selector)
        expect(frame.locator("#intro")).to_have_text("Web page")
        f = q.locator(selector).element_handle().content_frame()
        assert f.url == address, f.url
        expect(q.locator(selector)).to_have_attribute("tabindex", "-1")
        frame.locator("button").hover()
        q.mouse.wheel(0, 600)
        f.wait_for_function("scrollY > 120")
        q.mouse.wheel(0, -300)
        f.wait_for_function("scrollY < 500")
        frame.locator("button").click()
        expect(frame.locator("button")).to_have_text("Clicked")
        expect(q.locator("#stage")).to_be_focused()
        frame.locator("input").click()
        expect(frame.locator("input")).to_have_value("Clicked")
        expect(q.locator("#stage")).to_be_focused()
        expect(q.locator(".slide.active")).to_have_attribute(
            "data-page-name", "第 2 页"
        )
        q.keyboard.press("ArrowDown")
        expect(q.locator(".slide.active")).to_have_attribute(
            "data-page-name", "第 3 页"
        )
        expect(q.locator("iframe")).to_have_count(0)
        q.keyboard.press("ArrowUp")
        expect(frame.locator("#intro")).to_be_visible()
        q.locator(selector).click()
        expect(q.locator("#stage")).to_be_focused()
        q.keyboard.press("ArrowUp")
        expect(q.locator(".slide.active")).to_have_attribute(
            "data-page-name", "第 1 页"
        )

    p = open_app(browser)
    p.route(site + "**", serve)
    button(p, "add")
    menu(p, "mediaMenu", "web")
    for invalid in (
        "file:///notes.html",
        "javascript:alert(1)",
        "not a url",
        "https://user:pass@slides.test/",
    ):
        p.locator("#web-url").fill(invalid)
        p.locator("#modal .primary").click()
        expect(p.locator("#modal .warning")).to_be_visible()
        expect(p.locator("iframe")).to_have_count(0)
    p.locator("#web-url").fill("slides.test/start")
    submit(p)
    expect(p.locator("#page-list .media-badge.web")).to_have_count(1)
    expect(p.locator(selector)).to_have_attribute("src", site + "start")
    expect(p.locator("#page-list .web-frame")).to_have_text("slides.test")
    expect(p.frame_locator(selector).locator("#intro")).to_be_visible()
    button(p, "editWeb")
    p.locator("#web-url").fill(address)
    submit(p)
    expect(p.locator(selector)).to_have_attribute("src", address)
    button(p, "undo")
    expect(p.locator(selector)).to_have_attribute("src", site + "start")
    button(p, "redo")
    expect(p.locator(selector)).to_have_attribute("src", address)
    expect(p.locator(ACTIVE + ".frame-shield")).to_have_count(0)
    expect(p.frame_locator(selector).locator("button")).to_be_visible()
    p.locator(selector).click()
    expect(p.frame_locator(selector).locator("button")).to_have_text("Clicked")
    button(p, "reloadFrame")
    expect(p.frame_locator(selector).locator("#intro")).to_be_visible()
    button(p, "fill")
    p.locator('[data-section="web-layout"]').click()
    expect(p.locator("#element-toolbar")).to_be_visible()
    button(p, "fill")
    saved(p)
    p.reload()
    expect(p.locator(selector)).to_have_attribute("src", address)
    button(p, "add")
    button(p, "prev", "#page-controls")
    button(p, "prev", "#page-controls")
    saved(p)
    menu(p, "tools", "check")
    expect(p.locator("#modal")).to_contain_text("slides.test · 在线网页需要联网")
    button(p, "close", "#modal")
    before = len(requests)
    menu(p, "exports", "pdf")
    expect(p.locator("#modal")).to_contain_text("在线网页仅显示网站域名")
    pics = pdf_pictures(p, 3)
    assert pics[1]["left"] != pics[0]["left"] and len(requests) == before
    with TemporaryDirectory() as folder:
        docs = [export(p, Path(folder), m) for m in ("saveAs", "share")]
        button(p, "play")
        p.keyboard.press("ArrowDown")
        check_keys(p)
        p.close()
        for i, doc in enumerate(docs):
            requests.clear()
            q = open_app(browser, file=doc)
            q.route(site + "**", serve)
            button(q, "play", "#welcome" if i else "#primary")
            assert not requests
            q.context.set_offline(True)
            q.wait_for_function("!navigator.onLine")
            q.keyboard.press("ArrowDown")
            expect(q.locator(ACTIVE + ".web-status")).to_contain_text("网页需要联网")
            button(q, "retryWeb")
            expect(q.locator(ACTIVE + ".web-status")).to_be_visible()
            assert not requests
            q.context.set_offline(False)
            expect(q.frame_locator(selector).locator("#intro")).to_be_visible()
            assert requests == [(address.split("#")[0], None)], requests
            q.locator("#show-toggle").click()
            button(q, "refreshWeb", "#playbar")
            expect(q.frame_locator(selector).locator("#intro")).to_be_visible()
            assert len(requests) == 2
            check_keys(q)
            q.close()


def test_web_editor(browser):
    # Long hosts must not widen the inspector. URL paths and queries stay intact.
    site = "https://" + "a" * 55 + ".long-subdomain.slides.test/"
    url = site + "guide/" + "b" * 600 + "?x=1&mode=full#intro"
    selector = ACTIVE + ".web-frame iframe"

    def serve(route):
        route.fulfill(path=ROOT / "web-check.html")

    def browse(p):
        web = p.locator(selector)
        frame = web.element_handle().content_frame()
        expect(frame.locator("h1")).to_be_visible()
        assert frame.url == url
        box = web.bounding_box()
        # Use the real wheel, without clicking or activating the frame first.
        p.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        p.mouse.wheel(0, 1800)
        frame.wait_for_function("scrollY >= innerHeight - 3")
        p.mouse.wheel(0, -1800)
        frame.wait_for_function("scrollY < 3")
        assert web.bounding_box() == box
        expect(p.locator("#stage")).to_have_js_property("scrollTop", 0)
        return frame

    def fits(p):
        panel = p.locator("#inspector")
        assert panel.evaluate(
            "n => n.clientWidth === n.scrollWidth && n.clientHeight === n.scrollHeight"
        )
        host = panel.locator(".web-host span")
        expect(host).to_have_css("text-overflow", "ellipsis")
        assert host.evaluate("n => n.scrollWidth > n.clientWidth && n.clientWidth > 90")
        for action in ["editWeb", "reloadFrame", "openWeb", "fill"]:
            button = panel.locator(f'[data-do="{action}"]')
            expect(button).to_be_in_viewport(ratio=1)
            assert button.evaluate("n => n.scrollWidth <= n.clientWidth")

    p = open_app(browser, 1024, 720)
    p.route(site + "**", serve)
    button(p, "add")
    menu(p, "mediaMenu", "web")
    p.locator("#web-url").fill(url)
    submit(p)
    fits(p)
    browse(p)
    button(p, "editWeb")
    expect(p.locator("#web-url")).to_have_value(url)
    submit(p)
    button(p, "fill")
    for width, height in [(1024, 720), (1280, 600), (1440, 900)]:
        p.set_viewport_size({"width": width, "height": height})
        fits(p)
    frame = browse(p)
    p.keyboard.press("Escape")
    expect(p.locator("#web-move")).to_have_count(0)
    browse(p)
    p.locator(selector).click()
    expect(p.locator(selector)).to_be_focused()
    expect(p.locator("#web-move")).to_be_visible()

    # Dragging over the embedded document should neither lose mouseup nor reload it.
    def drag(handle, dx, dy):
        handle.hover()
        rect = handle.bounding_box()
        p.mouse.down()
        p.mouse.move(
            rect["x"] + rect["width"] / 2 + dx,
            rect["y"] + rect["height"] / 2 + dy,
            steps=5,
        )
        p.mouse.up()
        expect(p.locator("#stage.dragging")).to_have_count(0)
        assert not frame.is_detached()
        return p.locator(selector).bounding_box()

    before = p.locator(selector).bounding_box()
    moved = drag(p.locator("#web-move"), 42, 30)
    assert (
        abs(moved["x"] - before["x"] - 42) < 1
        and abs(moved["y"] - before["y"] - 30) < 1
    )
    reduced = drag(p.locator('[data-h="se"]'), -90, -45)
    assert reduced["width"] < moved["width"] - 70
    browse(p)
    button(p, "prev", "#page-controls")
    button(p, "next", "#page-controls")
    browse(p)
    expect(p.locator("#web-move")).to_have_count(0)
    p.locator(selector).click()
    expect(p.locator("#web-move")).to_be_visible()
    expect(p.locator(selector)).to_be_focused()
    button(p, "prev", "#page-controls")
    expect(p.locator(selector)).to_have_count(0)
    with TemporaryDirectory() as folder:
        doc = export(p, Path(folder), "saveAs")
        q = open_app(browser, file=doc)
        q.route(site + "**", serve)
        button(q, "next", "#page-controls")
        browse(q)
        q.close()
    p.close()


def test_web_input(browser):
    # A cross-origin site with its own form and composition events. Do not use
    # fill() here: it would silently refocus the field after a stolen click.
    site = "https://typing.test/search"
    selector = ACTIVE + ".web-frame iframe"
    html = """<!doctype html><meta charset='utf-8'>
        <body style='min-height:3000px;margin:0'>
        <form onsubmit="event.preventDefault();document.title='Submitted'">
          <input style='position:fixed;inset:32% 20%;width:60%;height:36%'>
          <textarea style='position:fixed;inset:75% 20%;width:60%;height:20%'></textarea>
        </form>
        <script>document.addEventListener('compositionend',e=>document.title=e.data);</script>"""

    def route(p):
        p.route(
            site,
            lambda r: r.fulfill(content_type="text/html; charset=utf-8", body=html),
        )

    def check_input(p):
        frame = p.frame_locator(selector)
        el = frame.locator("input")
        expect(el).to_be_visible()
        p.locator(selector).click()
        expect(el).to_be_focused()
        p.keyboard.type("bwrm1 ")
        p.keyboard.press("Backspace")
        expect(el).to_have_value("bwrm1")
        # Ask Chromium to start a real composition, update the preedit text and
        # commit a Chinese candidate. No dependency on the machine's IME.
        session = p.context.new_cdp_session(p)
        for value in ["zhong", "zhongwen"]:
            session.send(
                "Input.imeSetComposition",
                {
                    "text": value,
                    "selectionStart": len(value),
                    "selectionEnd": len(value),
                },
            )
            expect(el).to_have_value("bwrm1" + value)
        session.send("Input.insertText", {"text": "中文"})
        session.detach()
        expect(el).to_have_value("bwrm1中文")
        assert el.evaluate("n=>n.ownerDocument.title") == "中文"
        p.keyboard.press("Enter")
        assert el.evaluate("n=>n.ownerDocument.title") == "Submitted"
        p.keyboard.press("Tab")
        notes = frame.locator("textarea")
        expect(notes).to_be_focused()
        p.keyboard.insert_text("第一行")
        p.keyboard.press("Enter")
        p.keyboard.insert_text("第二行")
        p.keyboard.press("ArrowUp")
        p.keyboard.press("ArrowDown")
        expect(notes).to_be_focused()
        expect(notes).to_have_value("第一行\n第二行")
        expect(p.locator("#shade")).to_be_hidden()
        expect(p.locator("#jump")).to_be_empty()
        expect(p.locator("#web-move")).to_be_visible()

    def check_show(p, value):
        # Even an input click must leave both arrows available for the show.
        el = p.frame_locator(selector).locator("input")
        expect(el).to_have_value(value)
        p.locator(selector).click()
        expect(p.locator("#stage")).to_be_focused()
        p.keyboard.press("ArrowDown")
        expect(p.locator(".slide.active")).to_have_attribute(
            "data-page-name", "第 3 页"
        )
        p.keyboard.press("ArrowUp")
        expect(el).to_have_value("")
        p.locator(selector).click()
        expect(p.locator("#stage")).to_be_focused()
        p.keyboard.press("ArrowUp")
        expect(p.locator(".slide.active")).to_have_attribute(
            "data-page-name", "第 1 页"
        )

    p = open_app(browser, 1280, 720)
    route(p)
    button(p, "add")
    menu(p, "mediaMenu", "web")
    p.locator("#web-url").fill(site)
    p.locator("#modal select[name=size]").select_option("box")
    submit(p)
    button(p, "add")
    button(p, "prev", "#page-controls")
    check_input(p)
    with TemporaryDirectory() as folder:
        files = [export(p, Path(folder), kind) for kind in ("saveAs", "share")]
        button(p, "play", "#primary")
        check_show(p, "bwrm1中文")
        p.close()
        for i, file in enumerate(files):
            q = open_app(browser, 1920, 1080, file=file)
            route(q)
            if i == 0:
                button(q, "next", "#page-controls")
                check_input(q)
                button(q, "play", "#primary")
                check_show(q, "bwrm1中文")
                q.keyboard.press("ArrowDown")
                q.keyboard.press("Escape")
                expect(q.locator("body.present")).to_have_count(0)
                check_input(q)
            else:
                button(q, "play", "#welcome")
                q.keyboard.press("ArrowDown")
                check_show(q, "")
            q.close()


def test_sharp_output(browser):
    # A responsive web app should keep its original layout but draw at the
    # projected pixel density, even when the slide is opened on another screen.
    content = """<!doctype html><body style="margin:0;min-height:3000px">
        <canvas style="width:500px;height:160px"></canvas>
        <button style="position:fixed;inset:40% 30%" onclick="this.textContent=6*7">6 x 7</button>
        <script>
          function draw(){document.querySelector('canvas').width=Math.round(500*devicePixelRatio)}
          requestAnimationFrame(draw);
          addEventListener('resize',draw);
        </script>"""
    p = open_app(browser, width=1920, height=1080)
    address = "https://density.test/calc"
    p.route(address, lambda r: r.fulfill(content_type="text/html", body=content))
    menu(p, "mediaMenu", "web")
    p.locator("#web-url").fill(address)
    submit(p)
    button(p, "play")
    frame = p.locator(ACTIVE + "iframe")
    inside = p.frame_locator(ACTIVE + "iframe")
    expect(inside.locator("canvas")).to_have_js_property("width", 600)
    web = frame.element_handle().content_frame()

    def check_density(f, width, height, fraction=1):
        f.wait_for_function("d=>Math.abs(devicePixelRatio-d)<0.001", arg=width / 1600)
        box = frame.bounding_box()
        w, h, d = f.evaluate("[innerWidth,innerHeight,devicePixelRatio]")
        for size, actual, logical, screen in [
            (w, box["width"], 1600, width),
            (h, box["height"], 900, height),
        ]:
            assert abs(size - logical * fraction) <= 1, (size, logical)
            assert abs(actual - screen * fraction) <= 1, box
            assert abs(size * d - actual) <= 2, (size, d, actual)

    check_density(web, 1920, 1080)
    frame.click()
    expect(inside.locator("button")).to_have_text("42")
    p.mouse.wheel(0, 500)
    web.wait_for_function("scrollY>100")
    for w, h in [(3840, 2160), (1280, 720), (2560, 1440)]:
        p.set_viewport_size({"width": w, "height": h})
        check_density(web, w, h)
        assert web.evaluate("scrollY>100")
        expect(inside.locator("button")).to_have_text("42")
    p.keyboard.press("Escape")

    # A local interactive HTML widget uses the same resolution treatment inside
    # its own resize/drag box. Keep its progress across slides and allow reload.
    button(p, "add")
    upload(p, "html", filedata("calc.html", "text/html", content.encode()))
    expect(inside.locator("button")).to_be_visible()
    p.locator("#inspector [data-field=keep]").check()
    button(p, "play")
    local = frame.element_handle().content_frame()
    check_density(local, 2560, 1440, 0.5)
    frame.click()
    expect(inside.locator("button")).to_have_text("42")
    p.locator("#stage").focus()
    p.keyboard.press("ArrowUp")
    expect(frame).to_have_attribute("src", address)
    p.keyboard.press("ArrowDown")
    expect(inside.locator("button")).to_have_text("42")
    p.locator("#show-toggle").click()
    button(p, "refreshWeb", "#playbar")
    expect(inside.locator("button")).to_have_text("6 x 7")
    expect(inside.locator("canvas")).to_have_js_property("width", 800)
    p.keyboard.press("Escape")

    button(p, "add")
    button(p, "timer")
    submit(p)
    field(p, "scale", 260)
    button(p, "play")
    n = p.locator(TIMER)
    n.click()
    expect(n).to_have_attribute("data-timer-state", "running")
    for w, h in [(2560, 1440), (3840, 2160), (1920, 1080)]:
        p.set_viewport_size({"width": w, "height": h})
        expect(p.locator("#surface")).to_have_css("width", f"{w}px")
        assert n.evaluate("""n=>{
            const s=getComputedStyle(n.querySelector('.countdown-display'));
            const k=n.getBoundingClientRect().width/parseFloat(getComputedStyle(n).width);
            const stroke=parseFloat(s.webkitTextStrokeWidth)*k;
            const blur=parseFloat(s.textShadow.split(' ').at(-1))*k;
            return parseFloat(s.fontSize)>450 && s.paintOrder.startsWith('stroke') &&
              stroke>0 && stroke<=1.01 && blur>0 && blur<=1.01;
        }""")
        expect(n).to_have_attribute("data-timer-state", "running")
    expect(n).not_to_have_text("05:00")
    p.close()


def test_web_fallback(browser):
    p = open_app(browser)
    url = "https://blocked.test/data"
    p.context.route(
        url,
        lambda r: r.fulfill(
            content_type="text/html",
            body="<h1>Separate window</h1>",
            headers={"X-Frame-Options": "DENY"},
        ),
    )
    menu(p, "mediaMenu", "web")
    p.locator("#web-url").fill(url)
    submit(p)
    button(p, "play")
    p.locator("#show-toggle").click()
    with p.expect_popup() as event:
        button(p, "openWeb", "#playbar")
    popup = event.value
    expect(popup.locator("h1")).to_have_text("Separate window")
    assert popup.evaluate("!window.opener && !document.referrer")
    popup.close()
    p.close()


def test_large_file(browser):
    # Cross both the raw media and Base64 block boundaries with generated assets.
    p = open_app(browser)
    data = audio(212)
    pic = image("测试.svg")
    upload(p, "audio", data)
    saved(p)
    button(p, "add")
    upload(p, "img", pic)
    saved(p)
    marker = '<script id="package" type="application/json">'

    def inspect(path):
        prefix, rest = path.read_text(encoding="utf-8").split(marker, 1)
        header, rest = rest.split("</script>", 1)
        payload = json.loads(header)
        chunks = re.findall(
            r'<script type="application/octet-stream" data-ppt-part="(\d+)">([^<]*)</script>',
            rest,
        )
        assert [i for i, _ in chunks] == ["0", "1", "2"]
        assert all(len(block) <= 4194304 for _, block in chunks)
        assert len(payload["doc"]["pages"]) == 2
        assert [part[2] for part in payload["parts"]] == [
            len(pic["buffer"]),
            len(data["buffer"]),
        ]
        assert base64.b64decode(chunks[0][1]) == pic["buffer"]
        assert base64.b64decode(chunks[1][1] + chunks[2][1]) == data["buffer"]
        return prefix, payload, rest

    with TemporaryDirectory() as tmp:
        folder = Path(tmp)
        doc = export(p, folder, "saveAs")
        prefix, payload, rest = inspect(doc)
        show = export(p, folder, "share")
        assert inspect(show)[1]["mode"] == "show"
        p.close()
        for path in (doc, show):
            q = open_app(browser, file=path)
            if path == show:
                button(q, "play", "#welcome")
            expect(q.locator(".slide")).to_have_count(2)
            expect(q.locator("script[data-ppt-part]")).to_have_count(0)
            if path == doc:
                expect(q.locator("#page-list .media-badge.note")).to_have_count(1)
                button(q, "next", "#page-controls")
                q.locator(ACTIVE + "img").evaluate("i=>i.decode()")
                inspect(export(q, folder, "saveAs"))
            q.close()
        # Broken parts must not masquerade as an editable blank project.
        broken = folder / "broken.html"
        broken.write_bytes(
            doc.read_bytes().replace(b'data-ppt-part="1"', b'data-ppt-part="8"', 1)
        )
        q = browser.new_page()
        q.goto(broken.as_uri())
        expect(q.locator("#loading")).to_contain_text("保留原文件")
        expect(q.locator("#project-save-btn")).not_to_be_visible()
        q.close()
        # Rebuild the old monolithic export to exercise the recovery reader, too.
        old = folder / "old.html"
        payload["assets"] = {
            part[0]: "data:"
            + part[1]
            + ";base64,"
            + base64.b64encode(file["buffer"]).decode()
            for part, file in zip(payload.pop("parts"), [pic, data])
        }
        old.write_text(
            prefix
            + marker
            + json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
            + "</script>"
            + rest[rest.index('<script id="studio-code">') :],
            encoding="utf-8",
        )
        for path in (doc, old):
            q = open_app(browser)
            upload(q, "project", path)
            saved(q)
            q.reload()
            expect(q.locator(".slide")).to_have_count(2)
            upload(q, "project", broken)
            expect(q.locator("#project-status")).to_contain_text("导入失败")
            expect(q.locator(".slide")).to_have_count(2)
            inspect(export(q, folder, "saveAs"))
            q.close()


if __name__ == "__main__":
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER") or None)
        other = pw.chromium.launch(channel=os.getenv("SECOND_BROWSER") or None)
        for test in [
            test_editor,
            test_timers,
            test_timer_up_reset,
            test_timer_controls,
            test_timer_colors,
            test_group_mode,
            test_group_preview,
            test_group_times,
            test_group_keys,
            test_group_down_next,
            test_group_music,
            test_library,
            test_media,
            test_online_web,
            test_web_editor,
            test_web_input,
            test_sharp_output,
            test_web_fallback,
            test_video_preview,
            test_first_frame,
            test_pages,
            test_file,
            test_music,
            test_music_steps,
            test_music_endings,
            test_music_range,
            test_playlist,
            test_playlist_controls,
            test_playlist_sorting,
            test_mouse_reset,
            test_show_tools,
            test_drag_scroll,
            test_edits,
            test_imports,
            test_restored_canvas,
            test_complete_media,
            test_conflicts,
            test_large_file,
            test_pdf,
        ]:
            if os.getenv("ONLY") and test.__name__ not in os.getenv("ONLY").split(","):
                continue
            print(test.__name__, flush=True)
            if test is test_media:
                test(browser, other, Path(tmp))
            else:
                test(browser)
            assert not ERRORS, ERRORS
            print("OK", flush=True)
        other.close()
        browser.close()
