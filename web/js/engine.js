// Rubble Robot Test: terrain, route planning and repeated trials. No graphics here, so it also runs in Node.
(function (root) {
  const C = 0.2, NX = 120, NY = 80, N = NX * NY; // 24 m x 16 m site, 20 cm cells
  const at = (x, y) => y * NX + x;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function rng(seed) { // mulberry32: same seed, same result
    let a = seed >>> 0;
    const u = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    u.n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
    return u;
  }

  // Illustrative robot classes, not real products. Lengths in metres, slope in degrees.
  // body: its shape. hue: its colour. mass in kg. cage: may touch walls and ceilings. off: left out of the comparison.
  // batt: battery in Wh. wind: strongest wind a drone can hold, m/s. wet, blind: chance of failing in full rain or zero visibility.
  const ROBOTS = [
    { id: 'wheel', body: 'wheel', mass: 50, hue: '#1546c8', name: 'Wheeled', len: 1.0, wid: 0.67, hgt: 0.39, step: 0.16, gap: 0.2, slope: 28, grip: 0.95, speed: 1.0, watts: 130, load: 60, batt: 400, wet: 0.03, blind: 0.12 },
    { id: 'track', body: 'track', mass: 45, hue: '#b8157a', name: 'Tracked', len: 0.9, wid: 0.55, hgt: 0.45, step: 0.32, gap: 0.45, slope: 42, grip: 1.15, speed: 0.6, watts: 260, load: 25, batt: 500, wet: 0.02, blind: 0.1 },
    { id: 'leg', body: 'leg', mass: 35, hue: '#007a6b', name: 'Four-legged', len: 1.1, wid: 0.5, hgt: 0.68, step: 0.38, gap: 0.6, slope: 35, grip: 1.0, speed: 0.9, watts: 380, load: 14, batt: 560, wet: 0.06, blind: 0.2 },
    { id: 'wleg', body: 'wleg', mass: 55, hue: '#8a4b00', name: 'Wheel-legged', len: 0.95, wid: 0.6, hgt: 0.62, step: 0.34, gap: 0.4, slope: 32, grip: 0.95, speed: 1.4, watts: 340, load: 30, batt: 600, wet: 0.06, blind: 0.18 },
    { id: 'tleg', body: 'tleg', mass: 70, hue: '#6a35b8', name: 'Track-legged', len: 1.0, wid: 0.62, hgt: 0.55, step: 0.45, gap: 0.6, slope: 42, grip: 1.15, speed: 0.5, watts: 420, load: 35, batt: 700, wet: 0.04, blind: 0.12 },
    { id: 'scout', body: 'drone', mass: 1.4, hue: '#0086b8', name: 'Scout drone', fly: true, len: 0.45, wid: 0.45, hgt: 0.2, step: 9, gap: 9, slope: 89, grip: 1, speed: 4, watts: 280, load: 0.5, batt: 80, wind: 10, wet: 0.3, blind: 0.5 },
    { id: 'cargo', body: 'drone', mass: 22, hue: '#66720a', name: 'Cargo drone', fly: true, len: 1.4, wid: 1.4, hgt: 0.5, step: 9, gap: 9, slope: 89, grip: 1, speed: 5, watts: 1900, load: 10, batt: 900, wind: 14, wet: 0.12, blind: 0.45 },
    { id: 'mini', body: 'wheel', mass: 2.5, hue: '#3b6ea8', name: 'Throwable', len: 0.4, wid: 0.35, hgt: 0.15, step: 0.08, gap: 0.1, slope: 30, grip: 0.95, speed: 0.9, watts: 25, load: 0.5, batt: 60, wet: 0.04, blind: 0.15 },
    { id: 'rocker', body: 'rocker', mass: 80, hue: '#a03c1e', name: 'Six-wheeled', len: 1.3, wid: 0.9, hgt: 0.7, step: 0.3, gap: 0.35, slope: 30, grip: 1.0, speed: 0.5, watts: 180, load: 45, batt: 700, wet: 0.03, blind: 0.12 },
    { id: 'sixleg', body: 'sixleg', mass: 28, hue: '#2d7a3a', name: 'Six-legged', len: 0.85, wid: 0.75, hgt: 0.45, step: 0.32, gap: 0.45, slope: 38, grip: 1.05, speed: 0.4, watts: 300, load: 10, batt: 500, wet: 0.06, blind: 0.15 },
    { id: 'human', body: 'human', mass: 70, hue: '#7b4b94', name: 'Two-legged', len: 0.45, wid: 0.6, hgt: 1.65, step: 0.3, gap: 0.45, slope: 20, grip: 0.95, speed: 0.8, watts: 500, load: 15, batt: 900, wet: 0.08, blind: 0.25 },
    { id: 'snake', body: 'snake', mass: 9, hue: '#5d7300', name: 'Snake', len: 1.5, wid: 0.15, hgt: 0.15, step: 0.35, gap: 0.6, slope: 25, grip: 0.8, speed: 0.15, watts: 80, load: 0.3, batt: 120, wet: 0.03, blind: 0.12 },
    { id: 'ball', body: 'ball', mass: 12, hue: '#b0483a', name: 'Rolling ball', len: 0.5, wid: 0.5, hgt: 0.5, step: 0.1, gap: 0.15, slope: 15, grip: 0.8, speed: 1.5, watts: 60, load: 1, batt: 150, wet: 0.01, blind: 0.2 },
    { id: 'heavy', body: 'track', mass: 900, hue: '#94620a', name: 'Heavy tracked', len: 2.4, wid: 1.2, hgt: 1.5, step: 0.45, gap: 0.9, slope: 35, grip: 1.15, speed: 0.7, watts: 5000, load: 300, batt: 20000, wet: 0.02, blind: 0.12 },
    { id: 'caged', body: 'drone', fly: true, cage: true, mass: 2, hue: '#007d8f', name: 'Caged drone', len: 0.5, wid: 0.5, hgt: 0.4, step: 9, gap: 9, slope: 89, grip: 1, speed: 1.5, watts: 320, load: 0.2, batt: 70, wind: 6, wet: 0.35, blind: 0.25 },
    { id: 'lift', body: 'drone', fly: true, mass: 60, hue: '#455a9c', name: 'Heavy-lift drone', len: 2.4, wid: 2.4, hgt: 0.8, step: 9, gap: 9, slope: 89, grip: 1, speed: 6, watts: 7000, load: 40, batt: 3000, wind: 13, wet: 0.12, blind: 0.45 },
    { id: 'wdrone', body: 'drone', fly: true, mass: 6, hue: '#a02f86', name: 'Drive-and-fly drone', len: 0.6, wid: 0.6, hgt: 0.3, step: 9, gap: 9, slope: 89, grip: 1, speed: 3, watts: 700, load: 2, batt: 160, wind: 9, wet: 0.2, blind: 0.3 }
  ];
  const SURFACES = { dry: 0.8, dusty: 0.62, wet: 0.45 }; // friction
  // wind in m/s; cap: best grip the ground can offer; wet and see from 0 to 1
  const WEATHER = {
    clear: { name: 'Clear and calm', say: 'in calm weather', wind: 2, cap: 1, wet: 0, see: 1 },
    wind: { name: 'Strong wind', say: 'in strong wind', wind: 12, cap: 1, wet: 0, see: 1 },
    rain: { name: 'Heavy rain', say: 'in heavy rain', wind: 6, cap: 0.45, wet: 1, see: 0.8 },
    smoke: { name: 'Smoke or thick dust', say: 'in thick smoke or dust', wind: 2, cap: 0.62, wet: 0, see: 0.2 },
    snow: { name: 'Snow and ice', say: 'in snow and ice', wind: 6, cap: 0.32, wet: 0.5, see: 0.6 }
  };
  const MISSIONS = { // t, e: how much time and battery count. kit: brings supplies to each person
    search: { name: 'Find people fast', t: 0.9, e: 0.1, kit: false },
    carry: { name: 'Bring supplies', t: 0.85, e: 0.15, kit: true },
    long: { name: 'Bring supplies, save battery', t: 0.2, e: 0.8, kit: true }
  };
  const KIT = 2, STOP = 30, SWAP = 120, WITHIN = 600; // kg per person; seconds with each person, per battery change, and to reach everyone

  // ---- Sample sites -------------------------------------------------------
  function blank() { return { h: new Float32Array(N), ceil: new Float32Array(N).fill(99), unseen: new Uint8Array(N), slabs: [], parts: [], add: new Float32Array(N) }; } // parts: each concrete block, for drawing. add: the height those blocks give each cell
  function each(x0, y0, x1, y1, f) {
    for (let y = Math.max(0, Math.round(y0 / C)); y < Math.min(NY, Math.round(y1 / C)); y++)
      for (let x = Math.max(0, Math.round(x0 / C)); x < Math.min(NX, Math.round(x1 / C)); x++) f(at(x, y), (x + 0.5) * C, (y + 0.5) * C);
  }
  function chunk(s, cx, cy, w, d, h, rot) { // a rotated concrete block sitting on what is there
    const c = Math.cos(rot), n = Math.sin(rot), r = Math.hypot(w, d) / 2; s.parts.push({ x: cx, y: cy, w, d, h, rot, z: s.h[at(clamp((cx / C) | 0, 0, NX - 1), clamp((cy / C) | 0, 0, NY - 1))] });
    each(cx - r, cy - r, cx + r, cy + r, (i, x, y) => {
      const u = (x - cx) * c + (y - cy) * n, v = -(x - cx) * n + (y - cy) * c;
      if (Math.abs(u) <= w / 2 && Math.abs(v) <= d / 2) { s.h[i] += h; s.add[i] += h; }
    });
  }
  function scatter(s, R, k, x0, y0, x1, y1, lo, hi, size) {
    for (let j = 0; j < k; j++) chunk(s, x0 + R() * (x1 - x0), y0 + R() * (y1 - y0), size * (0.5 + R()), size * (0.5 + R()), lo + R() * (hi - lo), R() * 3);
  }
  const grit = (s, R, a) => { for (let i = 0; i < N; i++) s.h[i] += R() * a; };

  const SITES = {
    building: {
      name: 'Collapsed building', start: [2.5, 8], goal: [21.5, 8],
      note: 'A pile blocks the middle. On one side a lane has a deep crack across it. On the other a low slab covers the passage.',
      make() {
        const s = blank(), R = rng(11);
        each(9, 4.2, 15, 11.6, (i, x, y) => { const d = Math.max(Math.abs(x - 12) / 3, 0); s.h[i] += 1.5 * (1 - d * d) * clamp((y - 4) / 1.2, 0, 1) * clamp((11.8 - y) / 1.2, 0, 1); });
        scatter(s, R, 46, 9.2, 4.6, 14.8, 11.2, 0.08, 0.26, 0.9);
        each(9, 11.6, 15, 12, i => { s.h[i] = 1.5; s.add[i] = 0; }); each(9, 14.8, 15, 16, i => { s.h[i] = 0.7; s.add[i] = 0; });
        each(11.6, 12, 12, 14.8, i => { s.h[i] = -0.9; s.add[i] = 0; });                 // 40 cm crack
        each(9, 0, 15, 1.2, i => { s.h[i] = 1.9; s.add[i] = 0; }); each(9, 3.6, 15, 4.2, i => { s.h[i] = 1.5; s.add[i] = 0; });
        each(10, 1.2, 14, 3.6, i => { s.ceil[i] = 0.58; s.unseen[i] = 1; }); // low passage, unseen from above
        s.slabs.push({ x: 12, y: 2.4, w: 4, d: 3.2, z: 0.58, t: 0.25 });
        each(12.6, 11, 15, 11.6, i => { s.unseen[i] = 1; });
        scatter(s, R, 16, 3.5, 1, 8.5, 15, 0.04, 0.22, 0.7); scatter(s, R, 14, 15.6, 1, 20.5, 15, 0.04, 0.22, 0.7);
        grit(s, R, 0.03); return s;
      }
    },
    street: {
      name: 'Blocked street', start: [1.6, 3], goal: [22.4, 13],
      note: 'Debris is spread along a street between two damaged fronts. There is a clear way through, but it is not the short one.',
      make() {
        const s = blank(), R = rng(29);
        each(0, 0, 24, 1, i => { s.h[i] = 2.6; s.add[i] = 0; }); each(0, 15, 24, 16, i => { s.h[i] = 2.6; s.add[i] = 0; });
        each(0, 1, 24, 2, i => { s.h[i] += 0.12; }); each(0, 14, 24, 15, i => { s.h[i] += 0.12; });
        each(6, 2, 8.4, 9, i => { s.h[i] += 0.26; }); scatter(s, R, 22, 6.4, 2.4, 8, 8.4, 0.05, 0.2, 0.8);
        each(14.4, 6, 16.8, 14, i => { s.h[i] += 0.28; }); scatter(s, R, 24, 14.8, 6.8, 16.4, 13.4, 0.05, 0.2, 0.8);
        chunk(s, 11.1, 7.6, 4, 1.7, 1.4, 1.4); chunk(s, 20.6, 8, 3.6, 1.7, 1.4, -0.3);
        each(17, 13, 19, 14, i => { s.unseen[i] = 1; }); each(10.4, 9, 12.4, 10, i => { s.unseen[i] = 1; });
        scatter(s, R, 20, 1, 2.4, 23, 13.6, 0.02, 0.055, 0.5); grit(s, R, 0.03); return s;
      }
    },
    slab: {
      name: 'Tilted floor slab', start: [2.5, 8], goal: [20.5, 8],
      note: 'The target is on an upper floor. A smooth tilted slab leads up on one side and a broken stair on the other.',
      make() {
        const s = blank(), R = rng(47), H = 2.4;
        each(15, 1, 23.4, 15, i => { s.h[i] = H; s.add[i] = 0; });
        each(10.8, 9.5, 15, 13, (i, x) => { s.h[i] = H * (x - 10.8) / 4.2; s.add[i] = 0; });       // about 30 degrees
        each(9, 3, 15, 6, (i, x) => { const k = Math.ceil((x - 9) / 0.6); s.h[i] = k < 5 ? k * 0.23 : k * 0.23 + 0.1; s.add[i] = 0; }); // 23 cm steps, one broken to 33 cm
        scatter(s, R, 9, 9.4, 3.2, 14.6, 5.8, 0.03, 0.09, 0.6);
        each(12, 6.4, 15, 9.2, i => { s.h[i] = 1.2; s.add[i] = 0; s.unseen[i] = 1; });
        scatter(s, R, 18, 3.6, 1, 8.6, 15, 0.04, 0.24, 0.8); scatter(s, R, 10, 16, 2, 22.6, 14, 0.04, 0.14, 0.7);
        grit(s, R, 0.03); return s;
      }
    }
  };

  // ---- What each robot faces in each cell ---------------------------------
  function win(src, a, b, max) { // sliding square window from a to b cells
    const pass = (s, dx) => { const o = new Float32Array(N); for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { let v = max ? -1e9 : 1e9; for (let k = a; k <= b; k++) { const q = dx ? at(clamp(x + k, 0, NX - 1), y) : at(x, clamp(y + k, 0, NY - 1)); v = max ? Math.max(v, s[q]) : Math.min(v, s[q]); } o[at(x, y)] = v; } return o; };
    return pass(pass(src, true), false);
  }
  const closing = (h, k) => k < 1 ? h.slice() : win(win(h, 0, k, true), -k, 0, false); // fills gaps up to k cells wide
  function analyse(site, r) {
    const { h, ceil } = site, k = Math.floor(r.gap / C + 1e-6), g = closing(h, k), wide = closing(h, 6);
    const sm = new Float32Array(N), step = new Float32Array(N), slope = new Float32Array(N), gapW = new Float32Array(N), room = new Float32Array(N), isGap = new Uint8Array(N);
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { let t = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const v = g[at(clamp(x + a, 0, NX - 1), clamp(y + b, 0, NY - 1))], m = g[at(x, y)]; t += Math.abs(v - m) > 0.6 ? m : v; } sm[at(x, y)] = t / 25; } // a wall beside flat ground doesn't make it a slope
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const i = at(x, y), xa = Math.max(0, x - 2), xb = Math.min(NX - 1, x + 2), ya = Math.max(0, y - 2), yb = Math.min(NY - 1, y + 2);
      const rise = (a, b, n) => { const m = sm[i], u = Math.abs(sm[a] - m) > 0.6 ? m : sm[a], v = Math.abs(sm[b] - m) > 0.6 ? m : sm[b]; return (v - u) / n; }, gx = rise(at(xa, y), at(xb, y), xb - xa), gy = rise(at(x, ya), at(x, yb), yb - ya);
      slope[i] = Math.atan(Math.hypot(gx, gy) / C) * 180 / Math.PI;
      let m = 0;
      if (x > 0) m = Math.max(m, Math.abs(g[i] - g[i - 1] - gx)); if (x < NX - 1) m = Math.max(m, Math.abs(g[i + 1] - g[i] - gx));
      if (y > 0) m = Math.max(m, Math.abs(g[i] - g[i - NX] - gy)); if (y < NY - 1) m = Math.max(m, Math.abs(g[i + NX] - g[i] - gy));
      step[i] = m; room[i] = ceil[i] - g[i]; isGap[i] = wide[i] - h[i] > 0.6 ? 1 : 0;
      if (g[i] - h[i] > 0.3) { // bridged: how wide is it?
        const run = d => { let c = 1; for (const q of [d, -d]) for (let j = i + q; j >= 0 && j < N && wide[j] - h[j] > 0.3 && c < 12; j += q) c++; return c; };
        gapW[i] = Math.min(run(1), run(NX)) * C;
      }
    }
    const rad = Math.max(1, Math.ceil(r.wid / 2 / C - 0.5 - 1e-6)), st = win(step, -rad, rad, true), rm = win(room, -rad, rad, false);
    return { g, sm, step: st, slope, gapW, room: rm, isGap: win(Float32Array.from(isGap), -rad - 1, rad + 1, true) };
  }
  const maxSlope = (r, mu) => Math.min(r.slope, Math.atan(mu * r.grip) * 180 / Math.PI);
  function load(a, r, i, mu) { // 1 or more means over a limit
    return [a.step[i] / r.step, a.slope[i] / maxSlope(r, mu), a.gapW[i] / r.gap, a.room[i] > 50 ? 0 : r.hgt / Math.max(0.01, a.room[i])];
  }
  const WHY = ['step', 'slope', 'gap', 'height'];
  const top = l => { let k = 0; for (let j = 1; j < 4; j++) if (l[j] > l[k]) k = j; return k; };
  function reason(a, r, i, k) {
    if (k === 0 && a.isGap[i]) k = 2;
    return WHY[k];
  }

  // ---- A* over the grid ---------------------------------------------------
  function route(D, unseen, from, to, force, err) { // the less exact the scan, the wider it steers around tight spots
    const cost = new Float32Array(N).fill(1e9), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N), heap = [];
    const tx = to % NX, ty = (to / NX) | 0, est = i => Math.hypot(i % NX - tx, ((i / NX) | 0) - ty);
    const push = (f, i) => { let c = heap.push([f, i]) - 1; while (c) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const o = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let c = 0; for (;;) { let b = c, q = 2 * c + 1; if (q < heap.length && heap[q][0] < heap[b][0]) b = q; if (++q < heap.length && heap[q][0] < heap[b][0]) b = q; if (b === c) break; [heap[b], heap[c]] = [heap[c], heap[b]]; c = b; } } return o[1]; };
    cost[from] = 0; push(est(from), from);
    while (heap.length) {
      const i = pop(); if (done[i]) continue; done[i] = 1; if (i === to) break;
      const x = i % NX, y = (i / NX) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= NX || b >= NY) continue;
        const j = at(a, b), d = D[j]; if (done[j] || d > 1e8 || (d > 1 && !force)) continue;
        const c = cost[i] + Math.hypot(dx, dy) * (1 + (d > 1 ? 300 * Math.min(d, 12) : 8 * Math.pow(d, 5) + (d * (1 + 2 * err) > 1 ? 12 : 0)) + (unseen[j] ? 1 : 0));
        if (c < cost[j]) { cost[j] = c; prev[j] = i; push(c + est(j), j); }
      }
    }
    if (cost[to] > 1e8) return null;
    const p = []; for (let i = to; i >= 0; i = prev[i]) p.push(i); return p.reverse();
  }

  // ---- Run one robot ------------------------------------------------------
  const chance = (R, w, r) => { // weather failures in one run
    if (r.fly && w.wind * (1 + 0.25 * R.n()) > r.wind) return 'wind';
    if (R() < r.wet * w.wet) return 'wet';
    return R() < r.blind * (1 - w.see) ? 'lost' : null;
  };
  const pace = (w, r) => (r.fly ? 0.3 + 0.7 * w.see : 0.5 + 0.5 * w.see) * (r.fly ? Math.max(0.2, 1 - 0.5 * w.wind / r.wind) : 1);

  function fly(site, r, o, w) { // straight over the top, so only the two ends and the weather matter
    const cell = p => at(clamp((p[0] / C) | 0, 0, NX - 1), clamp((p[1] / C) | 0, 0, NY - 1)), s = cell(o.start), g = cell(o.goal), x0 = s % NX, y0 = (s / NX) | 0, dx = g % NX - x0, dy = ((g / NX) | 0) - y0, n = Math.max(1, Math.abs(dx), Math.abs(dy));
    const path = [...Array(n + 1)].map((_, k) => at(Math.round(x0 + dx * k / n), Math.round(y0 + dy * k / n))), top = Math.max(...path.map(i => site.h[i])) + 1.2, out = { id: r.id, fly: true, alt: top, trials: o.trials };
    for (const i of [s, g]) { const edge = site.off && site.off[i], low = site.ceil[i] < 50 && site.ceil[i] - site.h[i] < r.hgt + (r.cage ? 0.1 : 0.5); if (edge || low) return Object.assign(out, { ok: 0, path: i === s ? [s] : path, blocked: true, stuck: [{ i, n: o.trials, why: edge ? 'edge' : 'height' }], time: null, wh: null, dist: null, unseen: 0 }); }
    const dist = Math.hypot(dx, dy) * C, climb = Math.max(0, top - site.h[s]) + Math.max(0, top - site.h[g]), time = dist / (r.speed * pace(w, r)) + climb / 1.5 + 5, R = rng(r.id.length * 977 + 5), by = {}; let ok = 0;
    for (let t = 0; t < o.trials; t++) { const c = chance(R, w, r); if (c) by[c] = (by[c] || 0) + 1; else ok++; }
    return Object.assign(out, { ok: ok / o.trials, path, blocked: false, stuck: Object.entries(by).map(([why, k]) => ({ i: path[n >> 1], n: k, why })).sort((x, y) => y.n - x.n), time, dist, wh: r.watts * time / 3600, unseen: 0 });
  }

  function run(site, r, o) { // o: {start, goal, surface, weather, err, trials}
    const w = WEATHER[o.weather || 'clear']; if (r.fly) return fly(site, r, o, w);
    const mu = Math.min(SURFACES[o.surface], w.cap), a = analyse(site, r), D = new Float32Array(N), cell = p => at(clamp((p[0] / C) | 0, 0, NX - 1), clamp((p[1] / C) | 0, 0, NY - 1));
    for (let i = 0; i < N; i++) D[i] = site.off && site.off[i] ? 1e9 : Math.max(...load(a, r, i, mu)); // off: outside the scan
    const s = cell(o.start), g = cell(o.goal), out = { id: r.id, a, trials: o.trials };
    let p = route(D, site.unseen, s, g, false, o.err);
    if (!p) { // show how far it gets and what stops it
      p = route(D, site.unseen, s, g, true, o.err);
      if (!p) return Object.assign(out, { ok: 0, path: [s], blocked: true, stuck: [{ i: s, n: o.trials, why: 'edge' }], time: null, wh: null, dist: null, unseen: 0 });
      let k = p.findIndex((i, n) => n > 0 && D[i] > 1); if (k < 0) k = 0;
      const i = p[k]; return Object.assign(out, { ok: 0, path: p.slice(0, k + 1), blocked: true, stuck: [{ i, n: o.trials, why: reason(a, r, i, top(load(a, r, i, mu))) }], time: null, wh: null, dist: null, unseen: 0 });
    }
    let time = 0, dist = 0, un = 0;
    for (let n = 1; n < p.length; n++) { const d = Math.hypot(p[n] % NX - p[n - 1] % NX, ((p[n] / NX) | 0) - ((p[n - 1] / NX) | 0)) * C; dist += d; time += d / (r.speed * pace(w, r) * (1 - 0.7 * Math.min(1, D[p[n]]))); if (site.unseen[p[n]]) un += d; }
    const R = rng(r.id.length * 977 + 5), hits = new Map(); let ok = 0;
    for (let t = 0; t < o.trials; t++) { // the real site differs a little from the scan each time
      const size = Math.max(0.5, 1 + R.n() * o.err), m = Math.max(0.1, mu + R.n() * 0.06); let bad = null;
      const sl = maxSlope(r, m);
      for (let n = 1; n < p.length && !bad; n++) {
        const i = p[n], u = site.unseen[i], l = [(a.step[i] * size + (a.step[i] > 0.06 ? R.n() * (u ? 0.03 : 0.008) : 0)) / r.step, a.slope[i] / sl, a.gapW[i] * size / r.gap, a.room[i] > 50 ? 0 : r.hgt / Math.max(0.01, a.room[i] * size)];
        const k = top(l); if (l[k] > 1) bad = { i, why: reason(a, r, i, k) };
      }
      const c = !bad && chance(R, w, r); if (c) bad = { i: p[p.length >> 1], why: c };
      if (!bad) { ok++; continue; }
      const key = bad.why + ((bad.i % NX) >> 3) + '_' + (((bad.i / NX) | 0) >> 3), q = hits.get(key) || { i: bad.i, n: 0, why: bad.why }; q.n++; hits.set(key, q);
    }
    return Object.assign(out, { ok: ok / o.trials, path: p, blocked: false, stuck: [...hits.values()].sort((x, y) => y.n - x.n), time, dist, wh: r.watts * time / 3600, unseen: un });
  }

  // The whole job for one robot of this type: reach every person, with supplies if the mission needs them.
  function job(q, r, m, people) {
    const each = m.kit ? Math.floor(r.load / KIT + 1e-9) : people; q.each = each;
    if (q.blocked || !each) { q.total = q.energy = null; q.trips = 0; return; }
    const share = n => { // one robot looking after n people
      const trips = Math.ceil(n / each), legs = 2 * trips - 1, energy = legs * q.wh + n * STOP * r.watts * (r.fly ? 1 : 0.3) / 3600, swaps = Math.max(0, Math.ceil(energy / r.batt - 1e-9) - 1);
      return { trips, energy, swaps, total: legs * q.time + n * STOP + swaps * SWAP };
    };
    Object.assign(q, share(people)); let best = null;
    for (let u = 1; u <= Math.min(10, people); u++) { const s = share(Math.ceil(people / u)); if (!best || s.total < best.total - 1) best = { units: u, ...s }; if (s.total <= WITHIN) break; } // fewest robots that make the time, 10 at most
    q.units = best.units; q.teamTime = best.total; q.perTrips = best.trips; q.perSwaps = best.swaps;
  }

  function rank(res, list, m, people) {
    res.forEach((q, n) => job(q, list[n], m, people)); const can = res.filter(q => q.total && q.ok >= 0.5); // under half of trials: do not recommend
    const tm = Math.min(...can.map(q => q.total)), em = Math.min(...can.map(q => q.energy));
    res.forEach(q => { q.score = can.includes(q) ? q.ok * q.ok * (m.t * tm / q.total + m.e * em / q.energy) : 0; });
    return can.sort((x, y) => y.score - x.score);
  }

  function compare(site, o) {
    const people = Math.max(1, Math.round(o.people || 1)), m = MISSIONS[o.mission], list = ROBOTS.filter(r => !r.off), res = list.map(r => run(site, r, o));
    // A partner does the other half: a drone looks ahead for a ground robot, a ground robot brings supplies after a drone.
    const lead = q => rank(res, list, q, people).slice(), kits = lead(MISSIONS.carry).map(q => q.id), eyes = lead(MISSIONS.search).map(q => q.id), order = lead(m), best = order[0] || null;
    const find = (ids, f) => ids.map(id => res.find(q => q.id === id)).find(q => q !== best && f(q));
    const partner = !best ? null : best.fly ? find(kits, q => !q.fly) || null : find(eyes, q => q.fly) || null;
    return { res, best, second: order[1] || null, partner, people, order };
  }

  root.Rubble = { C, NX, NY, at, ROBOTS, SURFACES, WEATHER, MISSIONS, KIT, WITHIN, SITES, compare, run, analyse, load, route, maxSlope, chance, pace, rng };
})(typeof window === 'undefined' ? globalThis : window);
