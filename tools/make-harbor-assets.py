#!/usr/bin/env python3
"""Derive the small set of transparent harbor sprites from Kenney's CC0 tilemap.

Run from the repository root:
    python tools/make-harbor-assets.py

Only Pillow is needed, and only at development time. The build embeds the PNGs
from src/assets/harbor, so the classroom HTML never loads the original pack.
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SHEET = ROOT / "kenney_monochrome-pirates" / "Default" / "Tilemap" / "tilemap_packed.png"
OUT = ROOT / "src" / "assets" / "harbor"

PURPLE = (181, 176, 221, 255)   # B5B0DD
MID = (142, 139, 183, 255)      # 8E8BB7
DARK = (102, 99, 137, 255)      # 666389
DEEP = (68, 65, 93, 255)        # 44415D
INK = (45, 39, 76, 255)         # outline drawn by hand
GOLD = (240, 198, 102, 255)     # F0C666
FIRE = (232, 93, 84, 255)       # E85D54
BLUE_ACCENT = (75, 159, 216, 255)  # 4B9FD8

RED_MAP = {
    PURPLE: (244, 178, 168, 255),
    MID: (214, 123, 117, 255),
    DARK: (154, 58, 67, 255),
    DEEP: (87, 35, 50, 255),
}
BLUE_MAP = {
    PURPLE: (186, 229, 247, 255),
    MID: (108, 178, 219, 255),
    DARK: (46, 112, 155, 255),
    DEEP: (24, 62, 87, 255),
}


def remap_colors(image, mapping):
    """Swap the four-colour tile palette without introducing blur."""
    pixels = image.load()
    for y in range(image.height):
        for x in range(image.width):
            value = pixels[x, y]
            if value in mapping:
                pixels[x, y] = mapping[value]
    return image


def make_ship(sheet, kind):
    canvas = Image.new("RGBA", (112, 132), (0, 0, 0, 0))
    hull = sheet.crop((144, 64, 224, 128))
    mast = sheet.crop((224, 0, 240, 80))
    sail_left = sheet.crop((240, 0, 256, 96))
    sail_right = sheet.crop((256, 0, 272, 96))
    canvas.alpha_composite(hull, (16, 68))
    canvas.alpha_composite(mast, (48, 0))
    canvas.alpha_composite(sail_left, (16, 8))
    draw = ImageDraw.Draw(canvas)

    if kind == "steady":
        # One square sail, a redoubtable shield and a darker armoured keel.
        draw.rectangle((16, 118, 95, 122), fill=DEEP)
        draw.polygon([(34, 86), (48, 79), (62, 86), (60, 102), (48, 115), (36, 102)], fill=DARK, outline=DEEP)
        draw.polygon([(38, 89), (48, 84), (58, 89), (56, 100), (48, 109), (40, 100)], fill=PURPLE, outline=INK)
        draw.line((48, 85, 48, 108), fill=DARK, width=2)
        draw.line((38, 97, 58, 97), fill=DARK, width=2)
        # Bow shield plate on the port side.
        draw.rectangle((76, 88, 87, 105), fill=DEEP)
        draw.rectangle((78, 90, 85, 103), fill=PURPLE)
    elif kind == "assault":
        # Both sails make the fastest, tallest rig. Two speed cuts on the hull.
        canvas.alpha_composite(sail_right, (80, 22))
        draw = ImageDraw.Draw(canvas)
        draw.line((26, 113, 40, 113), fill=DEEP, width=2)
        draw.line((50, 114, 68, 114), fill=DEEP, width=2)
        draw.line((72, 113, 86, 113), fill=DEEP, width=2)
    elif kind == "raid":
        # Heavy ship: both sails, triple gun ports and a bow cannon.
        canvas.alpha_composite(sail_right, (80, 22))
        draw = ImageDraw.Draw(canvas)
        draw.rectangle((16, 117, 95, 123), fill=DEEP)
        for x in (34, 48, 62):
            draw.rectangle((x - 4, 102, x + 4, 109), fill=DEEP)
            draw.rectangle((x - 3, 103, x + 3, 108), fill=DARK)
            draw.ellipse((x - 2, 104, x + 2, 108), fill=GOLD)
        draw.rectangle((92, 95, 108, 103), fill=DEEP)
        draw.rectangle((98, 97, 110, 101), fill=DARK)
        draw.rectangle((108, 96, 111, 102), fill=GOLD)
        draw.rectangle((88, 88, 96, 112), fill=DARK)
        draw.rectangle((90, 90, 94, 110), fill=PURPLE)
    else:
        raise ValueError(kind)

    return canvas


def make_fort(sheet, side):
    canvas = Image.new("RGBA", (112, 128), (0, 0, 0, 0))
    deck = sheet.crop((144, 0, 224, 48))
    hull = sheet.crop((144, 64, 224, 128))
    flag = sheet.crop((32, 80, 48, 96))
    canvas.alpha_composite(deck, (16, 18))
    canvas.alpha_composite(hull, (16, 62))
    canvas.alpha_composite(flag, (48, 2))
    draw = ImageDraw.Draw(canvas)
    # A dark gunport line and gold rivets give the fort a strong silhouette.
    draw.rectangle((16, 112, 95, 127), fill=DEEP)
    for x in (28, 48, 68, 84):
        draw.rectangle((x, 117, x + 6, 122), fill=GOLD if x == 48 else DARK)
    # Square crenels along the deck edge.
    for x in (18, 43, 68, 89):
        draw.rectangle((x, 10, x + 6, 22), fill=PURPLE, outline=DEEP)
    canvas = remap_colors(canvas, RED_MAP if side == "red" else BLUE_MAP)
    return canvas


def main():
    sheet = Image.open(SHEET).convert("RGBA")
    OUT.mkdir(parents=True, exist_ok=True)
    outputs = {}
    for kind in ("steady", "assault", "raid"):
        outputs[f"ship-{kind}"] = make_ship(sheet, kind)
    for side in ("red", "blue"):
        outputs[f"fort-{side}"] = make_fort(sheet, side)
    island = sheet.crop((0, 32, 48, 64))
    bbox = island.getbbox()
    if bbox:
        island = island.crop(bbox)
    outputs["island-a"] = island
    palm = sheet.crop((48, 80, 64, 96))
    bbox = palm.getbbox()
    if bbox:
        palm = palm.crop(bbox)
    outputs["palm"] = palm

    expected = {"ship-steady", "ship-assault", "ship-raid", "fort-red", "fort-blue", "island-a", "palm"}
    assert set(outputs) == expected, set(outputs)
    for name, image in outputs.items():
        target = OUT / f"{name}.png"
        image.save(target, optimize=True)
        print(f"{target.name}: {image.width}x{image.height}, {target.stat().st_size} bytes")


if __name__ == "__main__":
    main()
