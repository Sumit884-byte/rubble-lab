// Turns a scanned site file into ground the robots can use. No graphics, so it also runs in Node.
(function (root) {
  const E = root.Rubble, { C, NX, NY, at } = E, N = NX * NY;
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  function read(j) { // checks everything, since the file may come from anywhere
    const bad = () => { throw new Error('This is not a site file made by the scanner.'); };
    if (!j || j.format !== 'rubble-site-1') bad();
    const { w, h, cell, zmin, zmax } = j; if (![w, h].every(v => Number.isInteger(v) && v >= 8 && v <= 1000) || ![cell, zmin, zmax].every(Number.isFinite) || cell <= 0 || zmax < zmin) bad();
    let q, col, flags; try { q = bytes(j.heights); col = bytes(j.colors); flags = bytes(j.flags); } catch { bad(); }
    if (q.length !== w * h * 2 || col.length !== w * h * 3 || flags.length !== w * h) bad();
    const z = new Float32Array(w * h); for (let i = 0; i < z.length; i++) z[i] = zmin + (q[2 * i] + 256 * q[2 * i + 1]) / 65535 * (zmax - zmin);
    return { name: String(j.name || 'My scan').slice(0, 60), removed: Number.isInteger(j.removed) ? j.removed : 0, w, h, cell, z, col, flags };
  }

  const span = (r, a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * r.cell; // a, b are cells in the raw map

  function fit(r, k) { // k: metres per scan unit
    const s = { h: new Float32Array(N), ceil: new Float32Array(N).fill(99), unseen: new Uint8Array(N), off: new Uint8Array(N).fill(1), col: new Uint8Array(N * 3), slabs: [] };
    const m = r.cell * k, ox = (NX * C - r.w * m) / 2, oy = (NY * C - r.h * m) / 2, v = [];
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const i = at(x, y), a0 = (x * C - ox) / m, b0 = (y * C - oy) / m, a1 = a0 + C / m, b1 = b0 + C / m; if (a1 <= 0 || b1 <= 0 || a0 >= r.w || b0 >= r.h) continue;
      const xa = Math.max(0, Math.floor(a0)), xb = Math.min(r.w, Math.max(xa + 1, Math.ceil(a1))), ya = Math.max(0, Math.floor(b0)), yb = Math.min(r.h, Math.max(ya + 1, Math.ceil(b1)));
      let off = 0, un = 0, n = 0, c = [0, 0, 0]; v.length = 0;
      for (let b = ya; b < yb; b++) for (let a = xa; a < xb; a++) { const q = b * r.w + a; n++; if (r.flags[q] === 2) { off++; continue; } if (r.flags[q] === 1) un++; v.push(r.z[q]); for (let t = 0; t < 3; t++) c[t] += r.col[q * 3 + t]; }
      if (!v.length || off * 2 > n) continue;
      v.sort((p, q) => p - q); s.h[i] = v[v.length >> 1] * k; s.off[i] = 0; s.unseen[i] = un * 2 > v.length ? 1 : 0; for (let t = 0; t < 3; t++) s.col[i * 3 + t] = c[t] / v.length;
    }
    return s;
  }

  function ends(s) { // sensible first start and target: flat, seen ground near the two ends
    let x0 = NX, x1 = 0, y0 = NY, y1 = 0; for (let i = 0; i < N; i++) if (!s.off[i]) { const x = i % NX, y = (i / NX) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const near = fx => { const tx = x0 + (x1 - x0) * fx, ty = (y0 + y1) / 2; let best = [1e9, 0]; for (let y = 2; y < NY - 2; y++) for (let x = 2; x < NX - 2; x++) { let lo = 1e9, hi = -1e9, ok = true; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const q = at(x + a, y + b); if (s.off[q]) ok = false; lo = Math.min(lo, s.h[q]); hi = Math.max(hi, s.h[q]); } if (!ok) continue; const d = Math.hypot(x - tx, y - ty) + 400 * Math.max(0, hi - lo - 0.05) + 60 * Math.abs(s.h[at(x, y)]); if (d < best[0]) best = [d, at(x, y)]; } return [(best[1] % NX + 0.5) * C, (((best[1] / NX) | 0) + 0.5) * C]; };
    return { start: near(0.1), goal: near(0.9) };
  }
  root.Scan = { read, span, fit, ends };
})(typeof window === 'undefined' ? globalThis : window);
