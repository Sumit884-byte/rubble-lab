// Live deployment: several robots cross the same site at once, find out how the rubble really behaves, and tell each other.
// No graphics here, so it also runs in Node. The same seed always gives the same rubble, with or without radio.
(function (root) {
  const E = root.Rubble, { C, NX, NY, ROBOTS, WEATHER, SURFACES } = E, N = NX * NY;
  const RADIO = 10, GAP = 9, CLOSE = 5, DT = 0.5, END = 900, LOOSE = 0.2, SLICK = 0.4; // metres; seconds between departures, and when they coordinate; tick; time limit; loose rubble acts like a 20 cm step; share of grip left
  const KINDS = {
    loose: { name: 'Loose', say: 'slides underfoot' }, weak: { name: 'Gave way', say: 'gave way' }, slick: { name: 'Slippery', say: 'is slippery' },
    shift: { name: 'Shifted', say: 'has shifted' }, firm: { name: 'Firm', say: 'holds firm' }
  };
  // Machines on tracks push loose pieces aside as they go. push: the biggest step they can clear, in metres. A heavy one clears about 25 cm.
  const pushOf = r => r.fly || !['track', 'tleg'].includes(r.body) ? 0 : Math.min(0.25, 0.08 * Math.sqrt(r.mass / 45));
  const far = (a, b) => Math.hypot(a % NX - b % NX, ((a / NX) | 0) - ((b / NX) | 0)) * C;
  const cell = p => E.at(Math.max(0, Math.min(NX - 1, (p[0] / C) | 0)), Math.max(0, Math.min(NY - 1, (p[1] / C) | 0)));

  // Which robots go: the advised team first, then the next best, up to `most`. Two drones are enough to look around, so the rest go over the ground.
  function team(c, most = 5) {
    if (!c.best) return [];
    const t = Array(Math.min(c.best.units, 3)).fill(c.best.id); if (c.partner) t.push(c.partner.id);
    for (const drones of [2, 9]) for (const q of c.order) if (t.length < 4 && !t.includes(q.id) && (!fly(q.id) || t.filter(fly).length < drones)) t.push(q.id);
    const strong = c.order.find(q => pushOf(spec(q.id)) >= 0.2); if (strong && t.length < most && !t.includes(strong.id)) t.push(strong.id); // one strong machine to clear the way
    return t.slice(0, most).sort((a, b) => fly(b) - fly(a)); // drones leave first, to look
  }
  const spec = id => ROBOTS.find(r => r.id === id), fly = id => spec(id).fly ? 1 : 0;

  // Weak rubble holds up to `hold` kg (2 to 60), so a light robot may cross without breaking it.
  // What a known patch means for this robot: 1 or more is over its limit.
  function hard(p, r, slope, mu) {
    if (p.kind === 'loose') return LOOSE / r.step;
    if (p.kind === 'slick') return Math.max(0.6, slope / E.maxSlope(r, mu * SLICK));
    return p.kind === 'firm' ? 0 : p.d / r.step;
  }

  function prepare(site, o) { // the part that is the same for every rubble layout
    const w = WEATHER[o.weather], mu = Math.min(SURFACES[o.surface], w.cap), s = cell(o.start), g = cell(o.goal), type = {};
    for (const id of new Set(o.team)) {
      const r = spec(id); if (r.fly) { type[id] = { r, path: E.run(site, r, { ...o, trials: 1 }).path }; continue; }
      const a = E.analyse(site, r), D = new Float32Array(N); for (let i = 0; i < N; i++) D[i] = site.off && site.off[i] ? 1e9 : Math.max(...E.load(a, r, i, mu));
      type[id] = { r, a, D, path: E.route(D, site.unseen, s, g, false, o.err) || [s] };
    }
    return { w, mu, s, g, type };
  }

  function hide(site, o, pre) { // hidden rubble behaviour, near the likely routes so there is something to find
    const R = E.rng(o.seed * 7919 + 11), out = [], ways = Object.values(pre.type).filter(t => !t.r.fly && t.path.length > 8).map(t => t.path);
    const bag = ['loose', 'weak', 'shift', 'slick', 'firm', 'loose', 'weak', 'firm'].concat(pre.w.cap < 0.6 ? ['slick', 'slick'] : [], pre.w.wind > 9 ? ['shift', 'shift'] : []);
    for (let k = 0; k < 160 && out.length < 8 && ways.length; k++) {
      const p = ways[(R() * ways.length) | 0], c = p[(p.length * (0.12 + 0.76 * R())) | 0], wide = out.length < 5 ? 2 : 14, x = c % NX + Math.round((R() - 0.5) * 2 * wide), y = ((c / NX) | 0) + Math.round((R() - 0.5) * 2 * wide);
      if (x < 2 || y < 2 || x > NX - 3 || y > NY - 3) continue; const i = E.at(x, y), rad = 0.35 + 0.45 * R();
      if (site.off && site.off[i] || far(i, pre.s) < 2 || far(i, pre.g) < 2 || out.some(q => far(q.i, i) < q.rad + rad + 0.6)) continue;
      const kind = bag[(R() * bag.length) | 0], d = 0.22 + 0.3 * R(), hold = 2 * Math.pow(30, R()); out.push({ i, rad, kind, d, hold, t: kind === 'shift' ? 8 + 30 * R() : 0 });
    }
    return out;
  }

  // o: {start, goal, surface, weather, err, team, seed, talk, coop, extra}. coop: strong robots go first and clear the way, slow ones pull over. extra: [{i, t}] rubble the user moves at time t.
  function deploy(site, o, ready) {
    const pre = ready || prepare(site, o), { w, mu, s, g, type } = pre, talks = [], events = [], coop = o.talk && o.coop !== false, clear = new Float32Array(N), lane = []; // clear: how big a step has been pushed away in each square
    // Before leaving, the team works out who should go first: the strong robot, to clear the way, or the fastest. It uses only the map, not the surprises, and clearing wins if it costs little, because it also removes loose rubble.
    const best = !coop ? null : o.first || (pre.first ??= ['strong', 'fast'].map(first => { const q = deploy(site, { ...o, first, dry: true, extra: [] }, pre).bots.filter(b => !b.fly); return [q.reduce((t, b) => t + (b.state === 'arrive' ? b.end : 300), 0) * (first === 'fast' ? 1.25 : 1), first]; }).sort((a, b) => a[0] - b[0])[0][1]);
    const order = o.team.map((id, n) => n).sort((a, b) => coop ? fly(o.team[b]) - fly(o.team[a]) || (best === 'strong' ? pushOf(spec(o.team[b])) - pushOf(spec(o.team[a])) : 0) || spec(o.team[b]).speed - spec(o.team[a]).speed || a - b : a - b);
    const P = (o.dry ? [] : hide(site, o, pre)).concat((o.extra || []).map(e => ({ i: e.i, rad: 0.7, kind: 'shift', d: 0.4, t: e.t }))).map((p, id) => ({ ...p, id, open: p.kind === 'weak' ? Infinity : p.t, found: Infinity, by: -1 }));
    const luck = (b, p) => E.rng(o.seed * 104729 + b * 613 + p * 37 + 5)(), count = {};
    const bots = o.team.map((id, n) => {
      const T = type[id], many = o.team.filter(x => x === id).length, k = count[id] = (count[id] || 0) + 1, R = E.rng(o.seed * 15485 + n * 271 + 3), bad = o.dry ? null : E.chance(R, w, T.r);
      return { n, id, r: T.r, T, name: T.r.name + (many > 1 ? ' ' + k : ''), i: s, path: T.path, k: 0, know: new Set(), pause: coop ? order.filter(q => fly(o.team[q]) === fly(id)).indexOf(n) * CLOSE : order.indexOf(n) * GAP, push: coop ? pushOf(T.r) : 0, lane: 0, seen: 0, give: null, aside: false, gave: 0, left: 0, state: 'go', queue: 0, round: null, keys: [{ t: 0, i: s }], bad, fail: Math.max(2, (T.path.length * (0.25 + 0.5 * R())) | 0), steps: 0, end: null, hit: 0, dodged: 0 };
    });
    const inside = (p, i, r) => far(p.i, i) <= p.rad + r.wid / 2, note = (t, b, what, p, x) => events.push({ t, b: b ? b.n : -1, what, p: p ? p.id : -1, ...x });
    const swept = (b, i) => { const c = clear[i]; if (!c || b.T.D[i] > 1e8 || b.T.a.step[i] > c) return b.T.D[i]; const l = E.load(b.T.a, b.r, i, mu); return Math.max(l[0] * 0.2, l[1], l[2], l[3]); };
    const loadOf = (b, i) => { let d = b.r.fly ? 0 : swept(b, i); for (const id of b.know) { const p = P[id]; if (p.swept) continue; if (inside(p, i, b.r)) d = p.kind === 'firm' ? d * 0.6 : Math.max(d, hard(p, b.r, b.T.a.slope[i], mu)); } return d; };
    function plan(b) { // route again from here, with everything this robot knows
      b.give = null; b.aside = false; const D = Float32Array.from(b.T.D); if (!b.r.fly) for (let k = 0; k < b.lane; k++) D[lane[k]] = swept(b, lane[k]) * 0.7; // a way that was cleared is worth a small detour
      for (const id of b.know) { const p = P[id], x = p.i % NX, y = (p.i / NX) | 0, q = Math.ceil((p.rad + b.r.wid / 2) / C); for (let v = Math.max(0, y - q); v <= Math.min(NY - 1, y + q); v++) for (let u = Math.max(0, x - q); u <= Math.min(NX - 1, x + q); u++) { const i = E.at(u, v); if (inside(p, i, b.r) && !(inside(p, b.i, b.r) && far(p.i, i) > far(p.i, b.i))) D[i] = loadOf(b, i); } } // a robot already on it may back out
      for (const c of bots) if (c !== b && !c.r.fly && !b.r.fly && c.i !== g && (c.state === 'stuck' || c.state === 'blocked' || c === b.round)) { const R = Math.min((Math.hypot(c.r.len, c.r.wid) + b.r.wid) / 2 + 0.1, far(b.i, c.i) - C / 2), q = Math.ceil(R / C), x = c.i % NX, y = (c.i / NX) | 0; for (let v = Math.max(0, y - q); v <= Math.min(NY - 1, y + q); v++) for (let u = Math.max(0, x - q); u <= Math.min(NX - 1, x + q); u++) if (far(E.at(u, v), c.i) < R) D[E.at(u, v)] = 1e9; } // another robot is standing there
      const p = E.route(D, site.unseen, b.i, g, false, o.err); if (!p) return false; b.path = p; b.k = 0; return true;
    }
    function pullOver(c, b) { // the slower robot c drives to a free spot beside the way of b, close by, and waits there
      if (far(c.i, g) < 4 || far(c.i, s) < 1.5) return false; const way = b.path.slice(b.k, b.k + 30), room = (Math.hypot(c.r.len, c.r.wid) + b.r.wid) / 2 + 0.4, x = c.i % NX, y = (c.i / NX) | 0; let best = -1, low = 1e9;
      for (let v = Math.max(1, y - 12); v <= Math.min(NY - 2, y + 12); v++) for (let u = Math.max(1, x - 12); u <= Math.min(NX - 2, x + 12); u++) { const i = E.at(u, v), d = far(i, c.i); if (d > 2.4 || d + loadOf(c, i) >= low || loadOf(c, i) > 0.85 || way.some(w => far(w, i) < room) || bots.some(q => q !== c && !q.r.fly && q.steps && far(q.i, i) < (q.r.len + c.r.len) / 2)) continue; low = d + loadOf(c, i); best = i; }
      if (best < 0) return false; const D = Float32Array.from(c.T.D, (d, i) => far(i, c.i) > 3 ? 1e9 : d); for (const id of c.know) for (let i = 0; i < N; i++) if (D[i] < 1e8 && inside(P[id], i, c.r)) D[i] = Math.max(D[i], loadOf(c, i)); const p = E.route(D, site.unseen, c.i, best, false, o.err); if (!p || p.length > 18) return false;
      c.left0 = far(c.i, g); c.path = p; c.k = 0; c.give = b; c.aside = false; c.gave++; c.wait = 0; return true;
    }
    const speed = b => b.r.speed * (1 - 0.7 * Math.min(1, loadOf(b, b.i)));
    function halt(b, t, what, p, x) { t = Math.max(t, b.keys[b.keys.length - 1].t); b.state = what; b.end = t; b.keys.push({ t, i: b.i }); note(t, b, what, p, x); }
    function find(b, p, t, how) { b.know.add(p.id); if (p.found === Infinity) { p.found = t; p.by = b.n; } note(t, b, 'find', p, { how }); }
    function again(b, t, p) { if (!plan(b)) halt(b, t, 'blocked', p); }
    const crosses = (b, p) => b.path.slice(b.k).some(i => inside(p, i, b.r));

    function step(b, t) {
      b.left += DT;
      while (b.left > 0 && b.state === 'go') {
        const now = t + DT - b.left;
        if (b.pause > 0) { const c = Math.min(b.pause, b.left); b.pause -= c; b.left -= c; if (b.pause <= 0) b.keys.push({ t: now + c, i: b.i }); continue; }
        if (b.i === g) { halt(b, now, 'arrive'); return; }
        const j = b.path[b.k + 1]; if (b.give && j === undefined) { const q = b.give; b.aside = true; if (q.state !== 'go' || far(q.i, g) < b.left0 - 1 || far(q.i, b.i) > 5 || b.wait > 14) { again(b, now); continue; } b.wait += DT; b.pause = DT; continue; } // waits beside the way until the faster robot is past
        if (j === undefined) { halt(b, now, 'blocked'); return; }
        if (b.bad && b.steps >= b.fail) { halt(b, now, 'stuck', null, { why: b.bad }); return; }
        if (b.r.fly) { for (const p of P) if (!b.know.has(p.id) && p.kind !== 'firm' && p.kind !== 'slick' && now >= p.open && far(p.i, b.i) < 2.5 * w.see + p.rad) find(b, p, now, 'saw'); }
        else {
          const seen = P.find(p => (p.kind === 'weak' || p.kind === 'shift') && !b.know.has(p.id) && now >= p.open && b.path.slice(b.k + 1, b.k + 5).some(i => inside(p, i, b.r)));
          if (seen) { find(b, seen, now, 'met'); b.pause = 4; b.hit++; again(b, now + 4, seen); continue; } // changed shape: sees it just ahead, stops and thinks
          const p = P.find(q => !b.know.has(q.id) && (q.kind === 'weak' ? q.open === Infinity && b.r.mass > q.hold : q.kind !== 'shift') && inside(q, j, b.r) && !inside(q, b.i, b.r));
          if (p) { // finds out by touching it
            if (p.kind === 'weak') p.open = now;
            find(b, p, now, 'felt'); if (p.kind === 'firm') { b.left -= 1e-3; continue; }
            const over = hard(p, b.r, b.T.a.slope[j], mu) > 1; b.hit++;
            if (over && luck(b.n, p.id) < 0.45) { b.i = j; halt(b, now, 'stuck', p); return; }
            b.pause = over ? 12 : 4; again(b, now + b.pause, p); continue; // backs out, or steadies itself, then thinks again
          }
        }
        if (!b.r.fly && b.steps) {
          const c = ahead(b, j); if (c && c !== b.round) {
            if (coop && c.state === 'go' && !c.give && !b.give && c.gave < 3 && now - (c.gaveAt ?? -9) > 6 && c.pause < 3 && far(c.i, b.i) <= RADIO && speed(b) > speed(c) * 1.15 && pullOver(c, b)) { c.gaveAt = now; note(now, c, 'yield', null, { to: b.n }); }
            if (c.state === 'go' && b.queue < 10) { b.queue += DT; b.pause = DT; continue; } // waits its turn
            b.round = c; b.queue = 0; const was = b.path, k = b.k; if (!plan(b)) { if (c.state !== 'go') { halt(b, now, 'blocked'); return; } b.path = was; b.k = k; b.round = null; b.pause = DT; } continue; // goes round it
          }
          if (!c) b.queue = 0;
        }
        const d = far(j, b.i), c = b.r.fly ? d / (b.r.speed * E.pace(w, b.r)) : d / (b.r.speed * E.pace(w, b.r) * (1 - 0.7 * Math.min(1, loadOf(b, j))));
        b.i = j; b.k++; b.steps++; b.left -= c; b.keys.push({ t: now + c, i: j });
        if (b.push) { // pushes the loose pieces under it to the side
          const q = Math.ceil((b.r.wid / 2 + 0.1) / C), x = j % NX, y = (j / NX) | 0; let n = 0; for (let v = Math.max(0, y - q); v <= Math.min(NY - 1, y + q); v++) for (let u = Math.max(0, x - q); u <= Math.min(NX - 1, x + q); u++) { const i = E.at(u, v); if (far(i, j) > b.r.wid / 2 + 0.1 || clear[i] >= b.push) continue; if (!clear[i]) lane.push(i); if (b.T.a.step[i] > 0.05 && b.T.a.step[i] <= b.push) n++; clear[i] = b.push; }
          b.cleared = (b.cleared || 0) + n * C * C; if (!b.told && b.cleared > 1) { b.told = true; note(now + c, b, 'clear', null, {}); }
          if (b.push >= 0.2) for (const p of P) if (p.kind === 'loose' && !p.swept && far(p.i, j) < p.rad) { p.swept = now + c; note(now + c, b, 'sweep', p); }
        }
      }
    }
    const rest = b => b.path.length - b.k;
    const ahead = (b, j) => bots.find(c => { // a ground robot in the way of the next step. The one closer to the target goes first
      if (c === b || c.r.fly || (c.give === b && c.aside) || !c.steps || c.state === 'arrive' || far(j, c.i) >= far(b.i, c.i)) return false; const still = c.state !== 'go';
      return far(j, c.i) < (still ? (Math.hypot(c.r.len, c.r.wid) + b.r.wid) / 2 : (c.r.len + b.r.len) / 2 + 0.15) && (still || rest(c) < rest(b) || (rest(c) === rest(b) && c.n < b.n));
    });
    function radio(t) { // pass on everything known to anyone in range; news hops from robot to robot
      for (const a of bots) for (const b of bots) {
        if (a === b || far(a.i, b.i) > RADIO) continue;
        if (coop && !b.r.fly && !b.push && b.lane < lane.length) b.lane = Math.max(b.lane, a.push ? lane.length : a.lane);
        for (const id of a.know) if (!b.know.has(id)) {
          const p = P[id], before = !b.r.fly && b.state === 'go' && crosses(b, p), was = b.state; b.know.add(id); talks.push({ t, a: a.n, b: b.n, p: id });
          if (b.r.fly || (was !== 'go' && was !== 'blocked')) continue;
          if (!plan(b)) { if (was === 'go') halt(b, t, 'blocked', p); continue; }
          if (was === 'blocked') { const at = Math.max(t, b.end); b.state = 'go'; b.end = null; b.pause = 0; b.left = t - at; b.keys.push({ t: at, i: b.i }); note(at, b, 'resume', p); continue; }
          if (before && p.kind !== 'firm') { const over = !crosses(b, p); if (over) b.dodged++; note(t, b, over ? 'avoid' : 'cross', p); }
        }
      }
    }
    const follow = t => { for (const b of bots) if (coop && b.state === 'go' && !b.r.fly && !b.push && !b.give && b.pause <= 0 && b.steps && b.lane > b.seen + 60) { b.seen = b.lane; const was = b.path, k = b.k, on = (p, i) => p.slice(i).filter(q => clear[q]).length / Math.max(1, p.length - i), a = on(was, k); if (!plan(b)) { b.path = was; b.k = k; } else if (!b.joined && on(b.path, 0) > Math.max(0.3, a)) { b.joined = true; note(t, b, 'join'); } } };
    const out = [...P].filter(p => p.kind === 'shift').sort((a, b) => a.t - b.t);
    let t = 0; for (; t < END && bots.some(b => b.state === 'go'); t += DT) { for (const b of bots) step(b, t); if (o.talk) radio(t + DT); follow(t + DT); }
    bots.forEach(b => { if (b.state === 'go') halt(b, t, 'blocked'); });
    events.sort((a, b) => a.t - b.t);
    const last = Math.max(...bots.map(b => b.end)), ground = bots.filter(b => !b.r.fly), here = bots.filter(b => b.state === 'arrive');
    return { bots: bots.map(b => ({ n: b.n, id: b.id, name: b.name, fly: !!b.r.fly, keys: b.keys, state: b.state, end: b.end, dodged: b.dodged, hit: b.hit, push: b.push, gave: b.gave, cleared: b.cleared || 0 })), patches: P, moved: out, events, talks, end: last, first: best,
      sum: { n: bots.length, arrive: here.length, stuck: bots.filter(b => b.state === 'stuck').length, hit: ground.reduce((q, b) => q + b.hit, 0), dodged: ground.reduce((q, b) => q + b.dodged, 0), last: here.length ? Math.max(...here.map(b => b.end)) : null } };
  }
  const fits = (p, r, mu) => r.fly || hard(p, r, 0, mu) <= 1; // on level ground
  root.Live = { pushOf, deploy, prepare, team, fits, KINDS, RADIO, spec };
})(typeof window === 'undefined' ? globalThis : window);
