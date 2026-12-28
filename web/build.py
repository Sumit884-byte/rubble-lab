"""Makes the files the browser version loads: small textures, packed 3D data and the shared engine.
Run after exporting from the desktop app ("Rubble Lab" --export web-raw):  python3 web/build.py"""
import gzip, json, shutil, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import cv2
import numpy as np
W = Path(__file__).resolve().parent; ROOT = W.parent; RES = ROOT / "rubble-desktop/RubbleLab/Assets/Resources"; RAW = ROOT / "web-raw"; JS = ROOT / "rubble-desktop/RubbleLab/Assets/StreamingAssets/js"
Q = [cv2.IMWRITE_WEBP_QUALITY, 82]
def tex(src, out, size=1024):
    def at(k):
        p = next(src.parent.glob(src.name + k + ".*[gp]"), None); im = cv2.imread(str(p), cv2.IMREAD_UNCHANGED) if p else None
        if im is None: return None
        s = size / max(im.shape[:2]); return cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else im
    d, n, m = at("_diff"), at("_nor_gl"), at("_mask")
    if d.shape[2] == 4: d = d[:, :, :3]
    cv2.imwrite(str(W / f"tex/{out}_d.webp"), d, Q); cv2.imwrite(str(W / f"tex/{out}_n.webp"), n[:, :, :3], Q)
    a = m[:, :, 3] if m.shape[2] == 4 else np.zeros(m.shape[:2], np.uint8); cv2.imwrite(str(W / f"tex/{out}_m.webp"), np.dstack([m[:, :, 2], a, m[:, :, 1]]), Q)  # red shade, green smoothness, blue metal
def sky():
    im = cv2.imread(str(RES / "Tex/kloofendal_overcast_puresky_4k.hdr"), cv2.IMREAD_UNCHANGED); cv2.imwrite(str(W / "tex/sky.hdr"), cv2.resize(im, (1024, 512), interpolation=cv2.INTER_AREA))
jobs = [(RES / "Tex" / t, t) for t in "concrete_wall_006 concrete_debris rusty_metal_02 broken_brick_wall concrete_layers damaged_plaster cracked_concrete dirt_floor brick_gravel grime".split()] + [(RES / "Models" / n / n, "P_" + n) for n in "cement_bag concrete_road_barrier covered_car metal_office_desk old_bed_frame old_tyre painted_wooden_chair_01 rusted_wheel_rim_01 steel_frame_shelves_01".split()]
for d in ("tex", "data", "js"): (W / d).mkdir(exist_ok=True)
with ThreadPoolExecutor(6) as p: list(p.map(lambda j: tex(*j, 1024 if not j[1].startswith("P_") else 512), jobs)); p.submit(sky).result()
for f in RAW.glob("*.bin"): (W / "data" / (f.name + ".gz")).write_bytes(gzip.compress(f.read_bytes(), 9, mtime=0)); shutil.copy(f.with_suffix(".json"), W / "data")
for f in ("engine.js", "live.js", "site.js", "robots.js", "bridge.js", "example.json"): shutil.copy(JS / f, W / "js")
ex = (JS / "example.mesh").read_bytes(); (W / "data/example.bin.gz").write_bytes(gzip.compress(ex, 9, mtime=0)); shutil.copy(JS / "example.jpg", W / "tex/example.jpg")
