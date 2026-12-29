// Connects the live rubble physics to the picture. If a browser can't run it, the app still works and the rubble stays at rest.
import { THREE } from './world.js';
const { Vector3, Quaternion, Matrix4 } = THREE, SMALL = /^(Grit|Bars)/;
export class Physics {
  constructor(world) {
    this.world = world; this.epoch = 0; this.on = false; this.busy = false; this.wait = 0; this.state = 'off'; this.moved = 0; this.ms = 0; this.stale = false; this.since = 0; this.awake = false;
    try { this.w = new Worker(new URL('./physics-worker.js', import.meta.url), { type: 'module' }); this.w.onmessage = e => this.hear(e.data); this.w.onerror = e => { e.preventDefault?.(); this.fail('The physics engine could not start.'); }; } catch (x) { this.fail(x.message); }
  }
  fail(t) { this.on = false; this.state = 'failed'; this.why = t; console.warn('Rubble physics is off:', t); }
  open(scan) { // send the site that was just built
    this.epoch++; this.world.fine = null; this.on = false; this.busy = false; this.awake = false; if (!this.w || this.state === 'failed') return; if (scan) { this.state = 'off'; return; } this.state = 'loading';
    const W = this.world, still = [], rubble = [], small = [], p = new Vector3(), q = new Quaternion(), s = new Vector3(), m = new Matrix4();
    for (const o of W.site.children) { if (o.isInstancedMesh || o.userData.skip) continue; const g = o.geometry; g.boundingBox || g.computeBoundingBox(); o.updateMatrix(); const b = g.boundingBox.clone().applyMatrix4(o.matrix); if (b.min.x > 13 || b.max.x < -13 || b.min.z > 9 || b.max.z < -9) continue; const a = g.attributes.position, v = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(o.matrix).toArray(v, i * 3); } let f = Uint32Array.from(g.index.array); if (o.userData.near) { const k = []; for (let i = 0; i < f.length; i += 3) { const j = f[i] * 3; if (Math.abs(v[j]) < 17 && Math.abs(v[j + 2]) < 13) k.push(f[i], f[i + 1], f[i + 2]); } f = Uint32Array.from(k); } still.push({ v, f, ground: o.userData.ground }); }
    W.sets.forEach((S, k) => { const tiny = SMALL.test(S.name); for (let i = 0; i < S.n; i++) { const x = S.M[i * 16 + 12], y = S.M[i * 16 + 13], z = S.M[i * 16 + 14]; if (Math.abs(x) > 12.4 || Math.abs(z) > 8.4 || y < -3) continue; const id = k * 65536 + i; if (tiny) small.push(id, x, y, z); else { m.fromArray(S.M, i * 16).decompose(p, q, s); rubble.push(id, S.piece, x, y, z, q.x, q.y, q.z, q.w, s.x, s.y, s.z); } } });
    this.sizes = new Map(); for (let i = 0; i < rubble.length; i += 12) this.sizes.set(rubble[i], [rubble[i + 9], rubble[i + 10], rubble[i + 11]]); for (const [id, , , k] of W.spare) this.sizes.set(id, [k, k, k]);
    this.pieces ??= W.kit.map(K => corners(K.far.geo.attributes.position.array)); const R = Float64Array.from(rubble), G = Float64Array.from(small); W.fine = null; this.w.postMessage({ open: { e: this.epoch, h: W.h, still, pieces: this.pieces, rubble: R, small: G, extra: W.spare } }, [R.buffer, G.buffer, ...still.flatMap(s => [s.v.buffer, s.f.buffer])]);
  }
  hear(d) {
    if (d.e !== this.epoch) return; if (d.error) return this.fail(d.error); if (d.ready) { this.info = d.ready; this.world.fine = d.ready.fine; this.on = true; this.state = 'on'; this.onReady?.(); return; } if (d.from) return this.onDrop?.(d.from); this.busy = false; if (d.idle) return; this.ms = d.ms; this.loose = d.loose; this.room = d.room; this.awake = d.awake; if (d.patch && this.world.fine) for (let i = 0, f = this.world.fine; i < d.patch.length; i += 2) f[d.patch[i]] = d.patch[i + 1]; if (d.up) for (let i = 0; i < d.up.length; i += 2) this.world.h[d.up[i]] = Math.max(this.world.h[d.up[i]], d.up[i + 1]); if (d.hits) for (let i = 0; i < d.hits.length; i += 7) this.onHit?.(...d.hits.slice(i, i + 7)); if (d.fell) this.onFell?.(...d.fell); const o = d.out; if (!o.length) return;
    const W = this.world, p = new Vector3(), q = new Quaternion(), s = new Vector3(), m = new Matrix4(); this.moved += o.length / 8;
    for (let k = 0; k < o.length; k += 8) { const id = o[k], S = W.sets[Math.floor(id / 65536)], i = id % 65536; if (!S) continue; const z = this.sizes.get(id); if (z) { m.compose(p.set(o[k + 1], o[k + 2], o[k + 3]), q.set(o[k + 4], o[k + 5], o[k + 6], o[k + 7]), s.set(...z)).toArray(S.M, i * 16); } else { S.M[i * 16 + 12] = o[k + 1]; S.M[i * 16 + 13] = o[k + 2]; S.M[i * 16 + 14] = o[k + 3]; } if (S.cast) { S.cast.instanceMatrix.array.set(S.M.subarray(i * 16, i * 16 + 16), i * 16); S.cast.instanceMatrix.needsUpdate = true; this.stale = true; } }
    W.eye.x = 1e9; // draw again with the new places
  }
  tick(dt, runners, fast) {
    if (!this.on) return; this.wait += dt; this.since += dt;
    if (this.stale && this.since > (this.awake ? (fast ? .12 : .6) : 0)) { this.stale = false; this.since = 0; this.world.bake(); }
    if (this.busy || this.wait < 1 / 70) return; const bots = runners.filter(r => !r.b.fly).map((r, n) => { const g = r.b.go; return { n, m: r.b.mass, c: r.b.touches, d: r.b.going, push: r.push || 0, p: g.position.toArray(), q: g.quaternion.toArray(), up: r.b.legs.length ? r.b.hgt * .5 : .05, s: [r.b.wid / 2, Math.max(.04, r.b.legs.length ? r.b.hgt * .2 : r.b.hgt / 2 - .03), r.b.len / 2] }; }); this.busy = true; this.w.postMessage({ e: this.epoch, dt: this.wait, bots }); this.wait = 0;
  }
  kick(at, r, power) { if (this.on) this.w.postMessage({ e: this.epoch, kick: { x: at.x, z: at.z, r, power } }); }
  drop(o) { if (!this.on || !this.info.tops) return false; this.w.postMessage({ e: this.epoch, drop: o }); return true; }
  quake(at, power = 1, long = 3) { if (!this.on) return false; this.w.postMessage({ e: this.epoch, quake: { power, long, x: at.x, z: at.z } }); return true; }
}
function corners(a) { // the outermost points of a piece, seen from 46 sides: enough for a good collision shape
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < a.length; i++) { lo[i % 3] = Math.min(lo[i % 3], a[i]); hi[i % 3] = Math.max(hi[i % 3], a[i]); } const pick = new Set(); for (let k = 0; k < 46; k++) { const y = 1 - (k + .5) / 23, r = Math.sqrt(1 - y * y), t = k * 2.39996, w = [r * Math.cos(t) / (hi[0] - lo[0]), y / (hi[1] - lo[1]), r * Math.sin(t) / (hi[2] - lo[2])]; let best = -1e9, at = 0; for (let i = 0; i < a.length; i += 3) { const d = a[i] * w[0] + a[i + 1] * w[1] + a[i + 2] * w[2]; if (d > best) { best = d; at = i; } } pick.add(at); } return Float32Array.from([...pick].flatMap(i => [a[i], a[i + 1], a[i + 2]]));
}
