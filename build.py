"""Build the offline-capable page using only the Python standard library."""

import sys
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
        "show",
        "app",
    ]
)
assert "</script" not in js.lower()
page = (
    read("shell.html")
    .replace("/* STYLES */", read("studio.css"))
    .replace("/* APP */", js)
)
out = root / "index.html"
if "--check" in sys.argv:
    assert out.read_text(encoding="utf-8") == page, "Run python build.py"
else:
    out.write_text(page, encoding="utf-8", newline="\n")
