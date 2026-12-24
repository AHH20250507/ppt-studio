"""Build the offline-capable page using only the Python standard library."""

import sys
from base64 import b64encode
from pathlib import Path

root = Path(__file__).resolve().parent
src = root / "src"


def read(name):
    return (src / name).read_text(encoding="utf-8")


js = "\n".join(
    read(name + ".js")
    for name in [
        "core",
        "storage",
        "canvas",
        "inspector",
        "editing",
        "media",
        "web",
        "music",
        "playlist",
        "show",
        "groups",
        "pdf",
        "app",
    ]
)
assert "</script" not in js.lower()
page = (
    read("shell.html")
    .replace(
        "{{MARK}}",
        "data:image/svg+xml;base64," + b64encode(read("mark.svg").encode()).decode(),
    )
    .replace("/* STYLES */", read("studio.css"))
    .replace("/* APP */", js)
)
out = root / "index.html"
if "--check" in sys.argv:
    assert out.read_text(encoding="utf-8") == page, "Run python build.py"
else:
    out.write_text(page, encoding="utf-8", newline="\n")
