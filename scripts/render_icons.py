#!/usr/bin/env python3
"""把 design/ 下的 SVG 渲染为各平台所需的高分辨率 PNG。需要 playwright 与 Pillow。"""
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DESIGN = ROOT / "design"
PUBLIC = ROOT / "public"
ASSETS = ROOT / "assets"
ASSETS.mkdir(exist_ok=True)
(PUBLIC / "icons").mkdir(parents=True, exist_ok=True)


def render_svg(page, svg_path: Path, out_path: Path, width: int, height: int, transparent: bool = True):
    svg = svg_path.read_text(encoding="utf-8")
    html = f"""<!doctype html><html><head><style>
    *{{margin:0;padding:0;box-sizing:border-box}} html,body{{background:transparent;width:{width}px;height:{height}px;overflow:hidden}}
    svg{{display:block;width:{width}px;height:{height}px}}</style></head><body>{svg}</body></html>"""
    page.set_viewport_size({"width": width, "height": height})
    page.set_content(html)
    page.wait_for_timeout(80)
    page.screenshot(path=str(out_path), omit_background=transparent, clip={"x": 0, "y": 0, "width": width, "height": height})


def resize(src: Path, out: Path, size: int):
    img = Image.open(src).convert("RGBA")
    img = img.resize((size, size), Image.LANCZOS)
    img.save(out, "PNG", optimize=True)


def make_splash(page):
    """2732x2732 启动图：深色背景 + 居中图标。"""
    svg = (DESIGN / "icon-rounded.svg").read_text(encoding="utf-8")
    html = f"""<!doctype html><html><head><style>
    *{{margin:0;padding:0;box-sizing:border-box}}
    body{{width:2732px;height:2732px;background:#070a10;overflow:hidden;position:relative;
      font-family:'PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif}}
    .glow{{position:absolute;left:50%;top:46%;width:1700px;height:1700px;margin-left:-850px;margin-top:-850px;border-radius:50%;
      background:radial-gradient(circle,rgba(68,215,176,.20),rgba(68,215,176,.05) 45%,transparent 68%);}}
    .wrap{{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:center;gap:70px}}
    .icon{{width:520px;height:520px;filter:drop-shadow(0 40px 70px rgba(0,0,0,.45))}}
    .icon svg{{width:100%;height:100%;display:block}}
    .name{{font-size:150px;font-weight:700;letter-spacing:28px;color:#f3f6fa;padding-left:28px}}
    .sub{{font-size:42px;font-weight:600;letter-spacing:14px;color:#7f90a5;padding-left:14px;margin-top:-30px}}
    </style></head><body>
    <div class="glow"></div>
    <div class="wrap"><div class="icon">{svg}</div><div class="name">密令</div><div class="sub">离线 TOTP 验证器</div></div>
    </body></html>"""
    page.set_viewport_size({"width": 2732, "height": 2732})
    page.set_content(html)
    page.wait_for_timeout(120)
    page.screenshot(path=str(ASSETS / "splash.png"), clip={"x": 0, "y": 0, "width": 2732, "height": 2732})


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
        page = browser.new_page(device_scale_factor=1)

        render_svg(page, DESIGN / "icon-rounded.svg", DESIGN / "icon-rounded-1024.png", 1024, 1024, transparent=True)
        render_svg(page, DESIGN / "icon-full.svg", DESIGN / "icon-full-1024.png", 1024, 1024, transparent=False)
        render_svg(page, DESIGN / "icon-foreground.svg", DESIGN / "icon-foreground-1024.png", 1024, 1024, transparent=True)
        render_svg(page, DESIGN / "icon-background.svg", DESIGN / "icon-background-1024.png", 1024, 1024, transparent=False)

        # PWA / favicon
        resize(DESIGN / "icon-full-1024.png", PUBLIC / "icons" / "icon-512.png", 512)
        resize(DESIGN / "icon-full-1024.png", PUBLIC / "icons" / "icon-192.png", 192)
        resize(DESIGN / "icon-full-1024.png", PUBLIC / "icons" / "apple-touch-icon.png", 180)
        resize(DESIGN / "icon-full-1024.png", PUBLIC / "icons" / "icon-maskable-512.png", 512)

        # Capacitor assets 输入
        resize(DESIGN / "icon-full-1024.png", ASSETS / "icon-only.png", 1024)
        (ASSETS / "icon-foreground.png").write_bytes((DESIGN / "icon-foreground-1024.png").read_bytes())
        (ASSETS / "icon-background.png").write_bytes((DESIGN / "icon-background-1024.png").read_bytes())
        make_splash(page)
        # Android 12 启动图标（透明底）与 Windows 图标源文件
        resize(DESIGN / "icon-rounded-1024.png", DESIGN / "icon-rounded-512.png", 512)
        resize(DESIGN / "icon-rounded-1024.png", DESIGN / "icon-rounded-256.png", 256)
        for s in (128, 64, 48, 32, 24, 16):
            resize(DESIGN / "icon-rounded-1024.png", DESIGN / f"icon-rounded-{s}.png", s)
        browser.close()
    print("icons rendered")


if __name__ == "__main__":
    main()
