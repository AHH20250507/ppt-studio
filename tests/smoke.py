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


def video(p):
    data = p.evaluate("""async () => {
        const canvas = Object.assign(document.createElement('canvas'), {width:320, height:180});
        const ctx = canvas.getContext('2d'), stream = canvas.captureStream(12);
        const recorder = new MediaRecorder(stream, {mimeType:'video/webm'}), chunks = [];
        recorder.ondataavailable = e => chunks.push(e.data);
        const done = new Promise(resolve => recorder.onstop = resolve);
        recorder.start(250);
        for(let i=0;i<18;i++) {
          ctx.fillStyle = `rgb(${i*10},100,140)`;ctx.fillRect(0,0,320,180);
          await new Promise(resolve=>setTimeout(resolve,90));
        }
        recorder.stop();await done;stream.getTracks().forEach(t=>t.stop());
        const reader=new FileReader();reader.readAsDataURL(new Blob(chunks));
        return await new Promise(resolve=>reader.onload=()=>resolve(reader.result.split(',')[1]));
    }""")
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
    expect(p.locator(".trackBtn")).to_contain_text("2s.wav")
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
            '<!doctype html><meta charset="utf-8"><button id="text" onclick="this.innerText=42">HTML 测试</button>'.encode(),
        ),
    )
    p.locator(ACTIVE + ".frame-shield").dblclick()
    p.wait_for_timeout(300)
    p.locator(ACTIVE + "iframe").click(position={"x": 18, "y": 9})
    expect(p.frame_locator(ACTIVE + "iframe").locator("#text")).to_have_text("42")
    button(p, "reloadFrame")
    button(p, "interact")
    upload(p, "video", video(p))
    button(p, "fill")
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
    button(p, "play")
    expect(p.locator(ACTIVE + "video")).to_have_js_property("paused", False)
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
    q.keyboard.press("Escape")
    expect(q.locator("#welcome")).to_be_visible()
    q.close()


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


def test_music(browser):
    p = open_app(browser)
    p.evaluate(
        """()=>{window.tracks=[];window.Audio=class extends Audio {constructor(url){super(url);tracks.push(this)}}}"""
    )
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
    p.locator("[name=sync]").check()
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


def test_large_file(browser):
    p = open_app(browser)
    # Cross the base64 boundary without relying on codecs or external downloads.
    data = audio(212)
    upload(p, "audio", data)
    saved(p)
    with TemporaryDirectory() as tmp:
        doc = export(p, Path(tmp), "saveAs")
        q = open_app(browser)
        upload(q, "project", doc)
        saved(q)
        q.reload()
        second = export(q, Path(tmp), "saveAs")
        payload = json.loads(
            second.read_text(encoding="utf-8")
            .split('<script id="package" type="application/json">', 1)[1]
            .split("</script>", 1)[0]
        )
        assert (
            base64.b64decode(next(iter(payload["assets"].values())).split(",")[1])
            == data["buffer"]
        )
        q.close()
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER") or None)
        other = pw.chromium.launch(channel=os.getenv("SECOND_BROWSER") or None)
        for test in [
            test_editor,
            test_timers,
            test_library,
            test_media,
            test_pages,
            test_file,
            test_music,
            test_edits,
            test_imports,
            test_conflicts,
            test_large_file,
        ]:
            if os.getenv("ONLY") and test.__name__ not in os.getenv("ONLY"):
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
