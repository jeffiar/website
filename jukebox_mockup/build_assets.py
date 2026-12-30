"""Rebuild the preview's label atlas and original artwork with Pillow.
Run after pio run -e wokwi has installed the same Adafruit GFX fonts as firmware.
Only the labels used by the mockups are rendered. No system fonts are used.
"""

import base64
import json
import random
import re
from functools import lru_cache
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw

here = Path(__file__).resolve().parent
gfx_dir = here.parents[1] / ".pio/libdeps/wokwi/Adafruit GFX Library/src"

@lru_cache(None)
def gfx(f):
    data = (gfx_dir / "Fonts" / (f + ".h")).read_text()
    data = re.sub(r"/\*.*?\*/|//[^\n]*", "", data, flags=re.DOTALL)
    bm = bytes(
        int(a, 16)
        for a in re.findall(
            "0x([0-9a-fA-F]{2})", data.split("PROGMEM = {")[1].split("};")[0]
        )
    )
    metrics = re.findall(
        r"\{\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(-?\d+),\s*(-?\d+)\s*\}", data
    )
    assert len(metrics) >= 95, (f, len(metrics))
    return bm, [tuple(map(int, m)) for m in metrics]


@lru_cache(None)
def word(f, s):
    bm, g = gfx(f)
    img = Image.new("1", (900, 120))
    xx = 0
    for char in s:
        off, w, h, adv, xo, yo = g[ord(char) - 32]
        for j in range(w * h):
            if bm[off + j // 8] & (128 >> (j % 8)):
                img.putpixel((xx + xo + 5 + j % w, 60 + yo + j // w), 1)
        xx += adv
    return img.crop(img.getbbox())


def cover():
    im = Image.new("RGB", (120, 120))
    d = ImageDraw.Draw(im)
    r = random.Random(51)
    for y in range(120):
        t = min(y / 80, 1)
        d.line(
            (0, y, 119, y),
            fill=(int(217 + 35 * t), int(68 + 104 * t), int(55 + 47 * t)),
        )
    d.ellipse((45, 15, 103, 73), fill="#ffedaa")

    def ridge(points, c):
        d.polygon(points, fill=c)

    ridge(
        [
            (0, 44),
            (11, 43),
            (19, 47),
            (23, 46),
            (49, 60),
            (86, 70),
            (120, 54),
            (120, 82),
            (0, 82),
        ],
        "#c95c44",
    )
    ridge(
        [
            (0, 73),
            (12, 68),
            (41, 73),
            (65, 65),
            (73, 64),
            (100, 53),
            (108, 53),
            (120, 47),
            (120, 86),
            (0, 86),
        ],
        "#80516a",
    )
    ridge(
        [
            (0, 74),
            (17, 70),
            (25, 71),
            (44, 64),
            (56, 67),
            (70, 66),
            (86, 71),
            (104, 63),
            (120, 62),
            (120, 83),
            (0, 83),
        ],
        "#30475b",
    )
    d.rectangle((0, 76, 119, 119), fill="#327885")
    for y in range(76, 120):
        for _ in range(4):
            x = r.randrange(120)
            d.line(
                (x, y, x + r.randrange(3, 20), y),
                fill=r.choice(["#1d596a", "#518f8e", "#255365"]),
            )
        if y % 3:
            m = (120 - y) // 3
            x = 74 + r.randrange(-8, 7)
            d.line(
                (x - m, y, x + m, y),
                fill=r.choice(["#ffc381", "#ffc381", "#fa8959", "#ffedaa"]),
            )
    ink = "#10283d"
    ridge(
        [
            (0, 60),
            (8, 58),
            (17, 59),
            (22, 57),
            (32, 58),
            (38, 62),
            (39, 68),
            (50, 77),
            (55, 83),
            (44, 82),
            (50, 92),
            (33, 94),
            (29, 97),
            (14, 97),
            (0, 102),
        ],
        ink,
    )
    ridge(
        [(0, 108), (22, 99), (41, 98), (52, 104), (58, 104), (82, 119), (0, 119)], ink
    )
    ridge([(120, 91), (107, 92), (102, 95), (94, 95), (93, 97), (120, 98)], ink)
    ridge([(120, 104), (110, 103), (84, 117), (79, 120), (120, 120)], ink)
    ridge([(19, 58), (22, 32), (28, 32), (31, 58)], "#ffebbe")
    ridge([(25, 32), (28, 32), (31, 58), (27, 58)], "#c86a49")
    d.rectangle((21, 40, 28, 45), fill=ink)
    d.rectangle((19, 31, 30, 33), fill=ink)
    d.rectangle((21, 25, 28, 30), fill=ink)
    d.rectangle((23, 26, 26, 29), fill="#ffd572")
    ridge([(19, 25), (25, 20), (30, 25)], ink)
    d.line((25, 21, 25, 17), fill=ink)
    for x, y in [(47, 18), (53, 12), (42, 10)]:
        d.line((x - 3, y - 1, x, y + 1, x + 3, y - 1), fill=ink)
    return im


art = cover()


def png(img):
    buf = BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


# A second cover for album discovery.
a = Image.new("RGB", (80, 80), "#34234f")
d = ImageDraw.Draw(a)
for i in range(60):
    d.line((0, i, 79, i), fill=(58 + 3 * i, 36 + i, 90 + i))
d.ellipse((20, 10, 54, 44), fill="#ffdd99")
d.polygon([(0, 55), (20, 30), (30, 42), (47, 19), (78, 55)], "#714479")
d.polygon(
    [(0, 55), (27, 42), (44, 49), (70, 28), (80, 41), (80, 80), (0, 80)], "#212145"
)
d.rectangle((0, 54, 80, 80), fill="#5b537e")
for y in range(54, 80, 3):
    d.line((0, y, 80, y), fill="#383661")
    d.line((18 + y % 7, y, 46 - y % 5, y), fill="#e39d87")
d.polygon([(0, 58), (43, 80), (0, 80)], "#131831")
d.polygon([(79, 54), (54, 76), (29, 79), (80, 80)], "#131831")


# A third printed card, with a warm geometric record sleeve.
third = Image.new("RGB", (120, 120), "#f8e5b5")
d = ImageDraw.Draw(third)
for radius in range(76, 0, -6):
    color = ["#bc3a22", "#f79439", "#193938", "#267d76"][(radius // 6) % 4]
    d.ellipse((29-radius, 94-radius, 29+radius, 94+radius), fill=color)
d.ellipse((76, 9, 108, 41), fill="#b63826")

# Screen-printed city skyline and a botanical sleeve.
city = Image.new("RGB", (120, 120), "#14304c")
d = ImageDraw.Draw(city)
d.ellipse((14, 9, 86, 81), fill="#e75865")
for x, roof in enumerate([53, 76, 60, 82, 67, 41, 58, 29, 55, 76]):
    left = 12 * x
    d.rectangle((left, roof, left + 11, 119), fill=["#122536", "#244d69"][x % 2])
    for y in range(roof + 5, 115, 8):
        d.rectangle((left + 3, y, left + 5, y + 3), fill="#ffd274" if y % 3 else "#50bfcd")
for y in range(86, 120, 5):
    d.line((0, y, 119, y), fill="#34759a")
    d.line((y - 58, y, 165 - y, y), fill="#fc9563")

bloom = Image.new("RGB", (120, 120), "#135546")
d = ImageDraw.Draw(bloom)
for x, y, color in [(29, 32, "#f8ba45"), (96, 86, "#dd7352"), (61, 64, "#fff1cf")]:
    for dx, dy in [(0, -17), (17, 0), (0, 17), (-17, 0)]:
        d.ellipse((x+dx-15, y+dy-15, x+dx+15, y+dy+15), fill=color)
    d.ellipse((x-10, y-10, x+10, y+10), fill="#5d352f")

faces = {
    name: [name.replace(" ", "") + str(n) + "pt7b" for n in (9, 12)]
    for name in ("FreeSans", "FreeMono Bold", "FreeSans Bold")
}
albums = [
    {
        "title": "Tidelines", "artist": "June Harbor",
        "tracks": [
            ["North Pier", "3:26"], ["Sea Glass", "4:08"], ["Afterglow", "4:32"],
            ["Low Water (Live at the North Pier Sessions)", "3:15"], ["Radio Buoy", "5:21"], ["Last Ferry", "3:58"],
            ["West Wind", "4:25"], ["Breakwater", "2:57"], ["Salt Air", "3:34"],
            ["Beacon", "4:11"], ["High Tide", "5:03"], ["Homeward", "3:42"],
        ],
    },
    {
        "title": "Night Ferry", "artist": "Lena Moss",
        "tracks": [
            ["Blue Passage", "3:40"], ["Wake", "2:18"], ["Channel Lights", "4:35"],
            ["Still Water", "3:17"], ["Out to Sea", "5:12"], ["Moonrise", "4:14"],
            ["Crossing", "3:50"], ["Far Shore", "4:22"],
        ],
    },
    {
        "title": "Sun Dial", "artist": "Mira Vale",
        "tracks": [
            ["Daybreak", "3:16"], ["Slow Turn", "2:53"], ["Parasol", "4:07"],
            ["Southbound", "3:51"], ["Orchard", "3:12"], ["Long Shadows", "4:04"],
            ["Last Light", "4:30"], ["Embers", "2:47"], ["Dusk", "2:55"],
        ],
    },
    {
        "title": "Neon City", "artist": "The Viaducts",
        "tracks": [
            ["Red Line", "4:18"], ["Rush Hour", "3:09"], ["Underpass", "2:42"],
            ["Glass Towers", "3:55"], ["Night Bus", "3:21"], ["Rain Check", "4:07"],
            ["Streetlights", "2:57"], ["Midtown", "4:12"], ["Closing Time", "3:43"],
            ["Skyline", "5:14"],
        ],
    },
    {
        "title": "In Bloom", "artist": "Alma Reed",
        "tracks": [
            ["First Buds", "3:06"], ["Honeybee", "2:46"], ["Marigold", "4:12"],
            ["Greenhouse", "3:29"], ["Apricot", "3:14"], ["Wild Mint", "4:01"],
            ["Paper Petals", "2:34"], ["Garden Gate", "3:42"],
        ],
    },
]
small = [
    "PLAY", "PAUSE", "TRACKS", "MENU", "BACK", "UP", "DOWN", "YES", "NO",
    "Brightness", "Statistics", "STATISTICS", "BRIGHTNESS", "ABOUT", "BLUETOOTH", "Version 0.1.0",
    "Albums", "Artists", "Tracks", "Total duration", "Listening time",
    "Connected", "Saved", "Living room", "Headphones", "Search for devices...", "Studio speaker", "CONNECT", "FORGET",
    "OK", "RESTART", "Track", "Skipping this track.", "RETRY", "SKIP", "CANCEL", "READY", "Switch output to BT", "8%", "56%",
    "Place an album card on the reader",
    "Try another album card.",
    "Insert the microSD card and retry.",
    "Check the microSD card and retry.",
    "Retry or skip to the next track.",
    "Make your speaker discoverable.",
    "Connect power to keep listening.",
    "3x", "6x", "12x", "24x", "48x",
    *(f"{n}%" for n in range(10, 101, 10)),
    "SELECT", "STYLE", "Change style", "Vintage LCD",
    "Classic hi-fi", "Retro graphical", "Bluetooth", "About",
    *"0123456789:", *(f"{n:02}" for n in range(1, 13)),
]
big = ["jeffjar's music player", "Volume", "Play Album?", *(str(n) for n in range(101))]
big += [
    "Resume Album?", "Forget device?", "Album finished", "Bluetooth disconnected",
    "Choose an album", "Unknown album card", "No SD card", "SD card unreadable",
    "MP3 file missing", "Cannot decode MP3", "Searching...", "Pairing...",
    "Connection failed", "Low battery", "Charging", "Battery full",
]
for album in albums:
    metadata = [album["title"], album["artist"]]
    small.extend(metadata)
    big.extend(metadata)
    for title, duration in album["tracks"]:
        small.extend([title, duration])
        big.append(title)
atlas = Image.new("1", (2048, 2200))
x = y = height = 0
data = {}
for name, pair in faces.items():
    data[name] = []
    for i, face in enumerate(pair):
        obj = {}
        data[name].append(obj)
        for text in big if i else small:
            img = word(face, text)
            w, h = img.size
            if x + w >= atlas.width:
                x = 0
                y += height + 2
                height = 0
            assert y + h < atlas.height
            if text in ["TRACKS", "DOWN", "SELECT"]:
                assert w <= 86, (name, text, w)
            assert w <= 900 and h <= 40, (name, text, w, h)
            obj[text] = [x, y, w, h]
            atlas.paste(img, (x, y))
            height = max(height, h)
            x += w + 2
atlas = atlas.crop((0, 0, 2048, y + height))
mask = Image.new("P", atlas.size)
mask.putdata(list(atlas.get_flattened_data()))
mask.putpalette([0, 0, 0, 255, 255, 255])
mask.info["transparency"] = 0
assets = {
    "art": [png(art), png(a), png(third), png(city), png(bloom)],
    "albums": albums,
    "sprites": png(mask),
    "bounds": data,
}

(here / "assets.js").write_text(
    "// Generated by build_assets.py from Adafruit GFX labels and original illustrations.\nconst assets = "
    + json.dumps(assets, separators=(",", ":"))
    + ";\n"
)
