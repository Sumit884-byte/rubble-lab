"""Video -> 3D mesh -> site file for the Rubble robot test. Everything runs on this Mac.
Usage: python3 video_to_site.py my_video.mov my_site.json"""
import base64, json, subprocess, sys, tempfile
from pathlib import Path
import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
SIDE = 320  # raw height map: cells along the long side


class ScanError(Exception):
    """A problem to show to the person in plain words."""


def frames(video, out, want=90, edge=1920):
    """Save the sharpest frame from each short stretch of the video."""
    cap = cv2.VideoCapture(str(video))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    if not cap.isOpened() or total < 2:
        raise ScanError("This file could not be read as a video. Try an MP4 or MOV.")
    if total < 20:
        raise ScanError("The video is too short. Walk slowly all the way around the site.")
    step, best, saved, n = max(1, total / want), None, 0, 0
    def flush():
        nonlocal best, saved
        if best is not None:
            cv2.imwrite(str(out / f"{saved:04d}.jpg"), best[1], [cv2.IMWRITE_JPEG_QUALITY, 96]); saved += 1; best = None
    while True:
        ok, im = cap.read()
        if not ok:
            break
        if int(n / step) != int((n - 1) / step) and n:
            flush()
        small = cv2.cvtColor(cv2.resize(im, None, fx=640 / max(im.shape[:2]), fy=640 / max(im.shape[:2])), cv2.COLOR_BGR2GRAY)
        s = cv2.Laplacian(small, cv2.CV_64F).var()
        if best is None or s > best[0]:
            k = edge / max(im.shape[:2]); best = (s, cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else im)
        n += 1
    flush(); cap.release()
    return saved


def tool():
    """The Swift helper: ready-made in the app, or compiled once."""
    if (HERE / "reconstruct").exists():
        return HERE / "reconstruct"
    src, exe = HERE / "reconstruct.swift", HERE / ".build" / "reconstruct"
    if not exe.exists() or exe.stat().st_mtime < src.stat().st_mtime:
        exe.parent.mkdir(exist_ok=True)
        r = subprocess.run(["swiftc", "-O", "-parse-as-library", "-o", str(exe), str(src)], capture_output=True, text=True)
        if r.returncode:
            raise ScanError("The 3D helper could not be built. Xcode is needed.\n" + r.stderr[-600:])
    return exe


def reconstruct(folder, out, progress=lambda f: None):
    p = subprocess.Popen([str(tool()), str(folder), str(out)], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    err = ""
    try:
        for line in p.stdout:
            if line.startswith("PROGRESS"):
                progress(float(line.split()[1]))
            elif line.startswith("ERROR"):
                err = line[6:].strip()
        p.wait()
    finally:
        if p.poll() is None:
            p.kill()
    if p.returncode or not list((out / "model").glob("*.obj")):
        raise ScanError("No 3D model could be made. Film more slowly, in good light, with lots of overlap between views." + (f" ({err})" if err else ""))


def load(out):
    """Read the OBJ: triangles, and a colour lookup from its texture."""
    obj = next((out / "model").glob("*.obj")); v, vt, f, ft = [], [], [], []
    for l in obj.read_text().splitlines():
        if l.startswith("v "): v.append(l.split()[1:4])
        elif l.startswith("vt "): vt.append(l.split()[1:3])
        elif l.startswith("f "):
            q = [t.split("/") for t in l.split()[1:]]
            for k in range(1, len(q) - 1):
                tri = (q[0], q[k], q[k + 1]); f.append([int(t[0]) - 1 for t in tri]); ft.append([int(t[1]) - 1 if len(t) > 1 and t[1] else 0 for t in tri])
    if not f:
        raise ScanError("The 3D model came out empty. Film more slowly and closer to the site.")
    pic = next((p for p in sorted((out / "model").iterdir()) if p.suffix.lower() in (".png", ".jpg", ".jpeg") and not any(w in p.stem.lower() for w in ("norm", "ao", "rough", "disp"))), None)
    return np.array(v, float), np.array(vt or [[0, 0]], float), np.array(f), np.array(ft), cv2.imread(str(pic)) if pic else None


def sample(v, vt, f, ft, n, rng):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]; area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    i = rng.choice(len(f), n, p=area / area.sum()); r1, r2 = np.sqrt(rng.random(n)), rng.random(n); w = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], 1)
    return (v[f[i]] * w[..., None]).sum(1), (vt[ft[i]] * w[..., None]).sum(1)


def ground(pts, cams, rng):
    """The largest flat surface with the cameras above it. Returns a rotation (z up) and the ground height."""
    size = np.linalg.norm(np.percentile(pts, 95, 0) - np.percentile(pts, 5, 0)); tol = size * 0.008; P = pts[rng.choice(len(pts), min(8000, len(pts)), False)]; best = (0, None, None)
    for _ in range(600):
        a, b, c = P[rng.choice(len(P), 3, False)]; n = np.cross(b - a, c - a); m = np.linalg.norm(n)
        if m < 1e-9: continue
        n = n / m; d = n @ a; side = cams @ n - d
        if np.mean(side) < 0: n, d, side = -n, -d, -side
        if np.mean(side > 0) < 0.95: continue
        k = np.sum(np.abs(P @ n - d) < tol)
        if k > best[0]: best = (k, n, d)
    if best[1] is None or best[0] < 0.12 * len(P):
        raise ScanError("No flat ground was found. Keep some of the ground around the rubble in view.")
    q = P[np.abs(P @ best[1] - best[2]) < tol]; m = q.mean(0); n = np.linalg.svd(q - m, full_matrices=False)[2][2]; n = n if n @ best[1] > 0 else -n
    x = np.cross([0, 1, 0] if abs(n[1]) < 0.9 else [1, 0, 0], n); x /= np.linalg.norm(x); R = np.stack([x, np.cross(n, x), n])
    return R, float(n @ m)


def floating(v, f, R, z0):
    """Small loose pieces hanging in the air with nothing touching them: a common scan error. Returns faces to keep, pieces dropped."""
    g = np.unique(np.round(v, 5), axis=0, return_inverse=True)[1].ravel()[f]; lab = np.arange(g.max() + 1)
    while True:  # every corner takes the smallest label among its triangles, until nothing changes
        m = lab[g].min(1); new = lab.copy(); np.minimum.at(new, g.ravel(), np.repeat(m, 3)); new = new[new]
        if (new == lab).all(): break
        lab = new
    part = lab[g[:, 0]]; area = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1); q = v @ R.T; q[:, 2] -= z0
    ids, inv = np.unique(part, return_inverse=True); share = np.bincount(inv, area) / area.sum(); keep = np.ones(len(f), bool); main = q[f[inv == share.argmax()]].mean(1); size = np.linalg.norm(np.ptp(main[:, :2], axis=0)); gone = 0
    for k in np.flatnonzero(share < 0.05):
        p = q[f[inv == k]].reshape(-1, 3); lo, hi = p.min(0), p.max(0); pad = size * 0.01
        under = main[(main[:, 0] > lo[0] - pad) & (main[:, 0] < hi[0] + pad) & (main[:, 1] > lo[1] - pad) & (main[:, 1] < hi[1] + pad), 2]
        if lo[2] > max(0, under.max() if len(under) else 0) + size * 0.02: keep &= inv != k; gone += 1
    return keep, gone


def save_mesh(path, v, vt, f, ft, pic, R, z0, mid, ax, lo):
    """The full 3D model with its photo texture, in the same coordinates as the site file (before scaling)."""
    p = v @ R.T; xy = (p[:, :2] - mid) @ ax.T - lo; P = np.column_stack([xy, p[:, 2] - z0])
    key, idx = np.unique(np.column_stack([f.ravel(), ft.ravel()]), axis=0, return_inverse=True); V = np.column_stack([P[key[:, 0]], vt[key[:, 1]]]).astype("<f4"); F = idx.reshape(-1, 3).astype("<i4")
    path.with_suffix(".mesh").write_bytes(np.array([len(V), len(F)], "<i4").tobytes() + V.tobytes() + F.tobytes()); cv2.imwrite(str(path.with_suffix(".jpg")), pic, [cv2.IMWRITE_JPEG_QUALITY, 93])


def to_site(out, name="My scan", mesh=None):
    rng = np.random.default_rng(1); v, vt, f, ft, pic = load(out)
    poses = json.loads((out / "poses.json").read_text()) if (out / "poses.json").exists() else []; cams = np.array([p["t"] for p in poses], float)
    if len(cams) < 10:
        raise ScanError("Too few frames could be matched together. Film more slowly, with lots of overlap.")
    p, uv = sample(v, vt, f, ft, 1_500_000, rng); R, z0 = ground(p, cams, rng)
    keep, gone = floating(v, f, R, z0)
    if gone: p, uv = sample(v, vt, f[keep], ft[keep], 1_500_000, rng)
    p = p @ R.T; p[:, 2] -= z0
    core = p[rng.choice(len(p), 20000)][:, :2]; mid = np.median(core, 0); ax = np.linalg.svd(core - mid, full_matrices=False)[2]; ax[1] = [-ax[0][1], ax[0][0]] # long side along x, not mirrored
    xy = (p[:, :2] - mid) @ ax.T; lo, hi = np.percentile(xy, 0.5, 0), np.percentile(xy, 99.5, 0)
    cell = float(max(hi - lo) / SIDE); w, h = [max(8, int(np.ceil(s / cell))) for s in hi - lo]
    ij = np.floor((xy - lo) / cell).astype(int); ok = (ij >= 0).all(1) & (ij[:, 0] < w) & (ij[:, 1] < h); ij, z, uv = ij[ok], p[ok, 2], uv[ok]
    k = ij[:, 1] * w + ij[:, 0]; o = np.lexsort((z, k)); k, z, uv = k[o], z[o], uv[o]; last = np.r_[k[1:] != k[:-1], True]  # highest point in each cell
    H = np.full(w * h, np.nan); H[k[last]] = z[last]; col = np.full((w * h, 3), 150, np.uint8)
    if pic is not None:
        t = uv[last]; col[k[last]] = pic[np.clip(((1 - t[:, 1]) * pic.shape[0]).astype(int), 0, pic.shape[0] - 1), np.clip((t[:, 0] * pic.shape[1]).astype(int), 0, pic.shape[1] - 1)][:, ::-1]
    H = H.reshape(h, w); seen = np.isfinite(H)
    off = cv2.morphologyEx(np.pad(seen, 20).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((13, 13), np.uint8))[20:-20, 20:-20] == 0  # outside the scan
    bad = (~seen).astype(np.uint8); near = cv2.distanceTransformWithLabels(bad, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)[1]; look = np.zeros(near.max() + 1); look[near[seen]] = H[seen]; H = np.where(seen, H, look[near])
    if mesh is not None and pic is not None: save_mesh(mesh, v, vt, f[keep], ft[keep], pic, R, z0, mid, ax, lo)
    lo_z, hi_z = float(H.min()), float(H.max()); q = np.round((H - lo_z) / max(1e-9, hi_z - lo_z) * 65535).astype("<u2"); b = lambda a: base64.b64encode(a.tobytes()).decode()
    flags = (np.where(off, 2, np.where(seen, 0, 1))).astype(np.uint8)
    return {"format": "rubble-site-1", "name": name[:60], "w": w, "h": h, "cell": cell, "zmin": lo_z, "zmax": hi_z, "heights": b(q), "colors": b(col.reshape(h, w, 3)), "flags": b(flags), "frames": len(poses), "removed": gone}, (R, z0, mid, ax, lo)


def convert(video, name="My scan", status=lambda text, frac: None, mesh=None):
    with tempfile.TemporaryDirectory(prefix="rubble-") as t:
        t = Path(t); (t / "frames").mkdir(); status("Picking sharp frames", 0.02); frames(video, t / "frames")
        status("Building the 3D model", 0.1); reconstruct(t / "frames", t, lambda f: status("Building the 3D model", 0.1 + 0.8 * f))
        status("Measuring the ground", 0.93); return to_site(t, name, mesh)[0]


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    try:
        s = convert(sys.argv[1], Path(sys.argv[1]).stem, lambda t, f: print(f"{t}: {f:.0%}", flush=True))
    except ScanError as e:
        sys.exit(str(e))
    Path(sys.argv[2]).write_text(json.dumps(s)); print("Saved", sys.argv[2])
