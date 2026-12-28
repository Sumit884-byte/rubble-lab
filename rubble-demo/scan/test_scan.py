"""Quick checks of the ground finder and site maker, without video. Run: python3 test_scan.py"""
import base64, json, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
sys.dont_write_bytecode = True
import video_to_site as V

def write(out, box=0.9, tilt=0.6, cams=20, extra=None):  # a 8 x 5 ground with one box, tilted and shifted like a real scan
    (out / "model").mkdir(); c, s = np.cos(tilt), np.sin(tilt); R = np.array([[1, 0, 0], [0, c, -s], [0, s, c]]); v, f = [], []
    def quad(*p): n = len(v); v.extend(p); f.extend([[n, n + 1, n + 2], [n, n + 2, n + 3]])
    quad((-4, -2.5, 0), (4, -2.5, 0), (4, 2.5, 0), (-4, 2.5, 0)); quad((1, 0, box), (2, 0, box), (2, 1, box), (1, 1, box))
    for a, b in (((1, 0), (2, 0)), ((2, 0), (2, 1)), ((2, 1), (1, 1)), ((1, 1), (1, 0))): quad((*a, 0), (*b, 0), (*b, box), (*a, box))
    if extra: quad((-2, -1, extra), (-1.5, -1, extra), (-1.5, -.5, extra), (-2, -.5, extra))
    P = np.array(v, float) @ R.T + 3; (out / "model" / "m.obj").write_text("\n".join("v %f %f %f" % tuple(p) for p in P) + "\n" + "\n".join("f %d %d %d" % tuple(i + 1 for i in t) for t in f))
    a = np.linspace(0, 6, cams); C = np.stack([5 * np.cos(a), 5 * np.sin(a), 2 + 0 * a], 1) @ R.T + 3; (out / "poses.json").write_text(json.dumps([{"file": "x", "t": list(t)} for t in C]))

with tempfile.TemporaryDirectory() as t:
    write(Path(t)); s, _ = V.to_site(Path(t)); H = np.frombuffer(base64.b64decode(s["heights"]), "<u2").reshape(s["h"], s["w"]) / 65535 * (s["zmax"] - s["zmin"]) + s["zmin"]
    assert abs(np.median(H)) < 0.01 and abs(H.max() - 0.9) < 0.01 and abs(s["w"] * s["cell"] - 8) < 0.15 and abs(s["h"] * s["cell"] - 5) < 0.15, (np.median(H), H.max())
    Path(t, "s.json").write_text(json.dumps(s))
    js = """require(process.argv[1]+'/engine.js');require(process.argv[1]+'/site.js');const a=require('assert'),r=Scan.read(JSON.parse(require('fs').readFileSync(process.argv[2])));
    const s=Scan.fit(r,1),e=Scan.ends(s),big=Scan.fit(r,2);let n=0,m=0;s.off.forEach((o,i)=>{if(!o){n++;m=Math.max(m,s.h[i])}});a(Math.abs(n*.04-40)<3,n);a(Math.abs(m-.9)<.02);a(Math.abs(Math.max(...big.h)-1.8)<.04);
    const o={start:e.start,goal:e.goal,surface:'dry',err:.05,trials:100,mission:'search'};a(Rubble.compare(s,o).res.every(q=>q.ok>.9));const out=Rubble.compare(s,{...o,goal:[23.5,15.5]}).res[0];a(out.blocked&&out.stuck[0].why==='edge');
    for(const x of [null,{},{...JSON.parse(require('fs').readFileSync(process.argv[2])),w:9}])a.throws(()=>Scan.read(x));console.log('page side passed')"""
    subprocess.run(["node", "-e", js, str(V.HERE.parent), t + "/s.json"], check=True)
for z, gone in ((2.5, 1), (0.05, 0)):  # hanging in the air: dropped. Lying on the ground: kept.
    with tempfile.TemporaryDirectory() as t:
        write(Path(t), extra=z); s, _ = V.to_site(Path(t)); assert s["removed"] == gone and abs(s["zmax"] - 0.9) < 0.01, (z, s["removed"], s["zmax"])
for make in (lambda p: p.write_bytes(b"not a video"),):
    with tempfile.TemporaryDirectory() as t:
        p = Path(t, "x.mov"); make(p)
        try: V.frames(p, Path(t)); raise SystemExit("bad video was accepted")
        except V.ScanError as e: print("bad video:", e)
print("all scan checks passed")
