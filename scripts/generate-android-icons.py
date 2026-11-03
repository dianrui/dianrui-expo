"""Generate Android launcher icons from assets/images/logo.png.

Outputs go to .tmp-icons/<density>/<name>.png so they can be inspected before
being copied into android/app/src/main/res.
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "images", "logo.png")
OUT = os.path.join(ROOT, ".tmp-icons")

DENSITIES = {
    "mdpi": 1.0,
    "hdpi": 1.5,
    "xhdpi": 2.0,
    "xxhdpi": 3.0,
    "xxxhdpi": 4.0,
}

BACKGROUND = "#E8F6EF"  # 与 app.config.js 的 adaptiveIcon.backgroundColor 一致
LEGACY_RATIO = 0.62     # 传统方形图标里 logo 占比（留白多一点更像系统图标）
ADAPTIVE_RATIO = 0.60   # 自适应图标 108dp 画布里的 logo 占比（落在 66dp 安全区内）


def load_logo():
    src = Image.open(SRC).convert("RGBA")
    bbox = src.getchannel("A").getbbox()
    return src.crop(bbox)


def fit(logo, canvas, ratio):
    size = int(round(canvas * ratio))
    w, h = logo.size
    scale = size / max(w, h)
    resized = logo.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    layer = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    layer.paste(resized, ((canvas - resized.width) // 2, (canvas - resized.height) // 2), resized)
    return layer


def square_icon(logo, size, ratio, round_mask=False):
    base = Image.new("RGBA", (size, size), BACKGROUND)
    base.alpha_composite(fit(logo, size, ratio))
    if round_mask:
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
        base.putalpha(mask)
    return base


def monochrome(logo, size, ratio):
    silhouette = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    shape = fit(logo, size, ratio)
    black = Image.new("RGBA", (size, size), (0, 0, 0, 255))
    silhouette.paste(black, (0, 0), shape)
    return silhouette


def main():
    logo = load_logo()
    for density, scale in DENSITIES.items():
        folder = os.path.join(OUT, density)
        os.makedirs(folder, exist_ok=True)

        legacy = round(48 * scale)
        square_icon(logo, legacy, LEGACY_RATIO).save(os.path.join(folder, "ic_launcher.png"))
        square_icon(logo, legacy, LEGACY_RATIO, round_mask=True).save(
            os.path.join(folder, "ic_launcher_round.png")
        )

        adaptive = round(108 * scale)
        fit(logo, adaptive, ADAPTIVE_RATIO).save(
            os.path.join(folder, "ic_launcher_foreground.png")
        )
        Image.new("RGBA", (adaptive, adaptive), BACKGROUND).save(
            os.path.join(folder, "ic_launcher_background.png")
        )
        monochrome(logo, adaptive, ADAPTIVE_RATIO).save(
            os.path.join(folder, "ic_launcher_monochrome.png")
        )

    # Expo 配置用的整张图标与 adaptive 图层（1024，供 prebuild 生成各密度）
    square_icon(logo, 1024, 0.72).convert("RGB").save(os.path.join(OUT, "icon.png"), optimize=True)
    fit(logo, 1024, ADAPTIVE_RATIO).save(os.path.join(OUT, "android-icon-foreground.png"))
    Image.new("RGBA", (1024, 1024), BACKGROUND).save(
        os.path.join(OUT, "android-icon-background.png")
    )
    monochrome(logo, 1024, ADAPTIVE_RATIO).save(os.path.join(OUT, "android-icon-monochrome.png"))

    print("generated into", OUT)


if __name__ == "__main__":
    main()
