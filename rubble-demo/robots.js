// Bring in robots from CSV, JSON or URDF (the standard robot description format). No graphics here, so CSV and JSON also run in Node.
(function (root) {
  const E = root.Rubble;
  // key, label, shown = stored x this, lowest and highest shown value
  const SPEC = [['len', 'Length (cm)', 100, 5, 400], ['wid', 'Width (cm)', 100, 5, 200], ['hgt', 'Height (cm)', 100, 5, 300], ['mass', 'Weight (kg)', 1, 0.1, 5000], ['step', 'Highest step (cm)', 100, 1, 100], ['gap', 'Widest gap (cm)', 100, 0, 120], ['slope', 'Steepest slope (degrees)', 1, 1, 60], ['speed', 'Speed (m/s)', 1, 0.05, 20], ['load', 'Load (kg)', 1, 0, 2000], ['watts', 'Power use (W)', 1, 1, 50000], ['batt', 'Battery (Wh)', 1, 1, 200000], ['wind', 'Strongest wind (m/s)', 1, 1, 40]];
  const BODIES = { wheel: 'Wheels', rocker: 'Six wheels', track: 'Tracks', leg: 'Four legs', sixleg: 'Six legs', human: 'Two legs', wleg: 'Wheels on legs', tleg: 'Tracks on legs', snake: 'Snake', ball: 'Ball', drone: 'Drone' };
  const WORDS = [[/drone|uav|fly|aerial|copter|rotor/, 'drone'], [/wheel\w*\W*(on )?leg/, 'wleg'], [/track\w*\W*(on )?leg/, 'tleg'], [/hexapod|six\W*leg/, 'sixleg'], [/human|biped|two\W*leg/, 'human'], [/snake|serpent/, 'snake'], [/ball|spher/, 'ball'], [/rocker|six\W*wheel/, 'rocker'], [/track|crawler|tank/, 'track'], [/quadruped|legs?\b|legged|dog/, 'leg'], [/wheel|\bcar\b|ugv|rover/, 'wheel']];
  const FIELDS = { len: ['len', 'length'], wid: ['wid', 'width'], hgt: ['hgt', 'height'], mass: ['mass', 'weight'], step: ['step', 'highest step', 'max step', 'step height', 'max step height', 'obstacle height'], gap: ['gap', 'widest gap', 'max gap', 'gap width', 'trench'], slope: ['slope', 'steepest slope', 'max slope', 'incline'], speed: ['speed', 'max speed', 'top speed'], load: ['load', 'payload', 'max payload', 'load capacity'], watts: ['watts', 'power', 'power use'], batt: ['batt', 'battery', 'battery capacity'], wind: ['wind', 'strongest wind', 'max wind', 'wind resistance'], name: ['name', 'robot', 'model'], type: ['type', 'body', 'kind'] };
  const L = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 }, V = { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704 }, UNITS = { len: L, wid: L, hgt: L, step: L, gap: L, mass: { kg: 1, g: 0.001, lb: 0.45359 }, load: { kg: 1, g: 0.001, lb: 0.45359 }, slope: { degrees: 1, deg: 1, '°': 1 }, speed: V, wind: V, watts: { w: 1, kw: 1000 }, batt: { wh: 1, kwh: 1000 } };
  const bodyOf = t => { t = String(t || '').toLowerCase().trim(); if (BODIES[t]) return t; for (const k in BODIES) if (BODIES[k].toLowerCase() === t) return k; const w = WORDS.find(q => q[0].test(t)); return w ? w[1] : null; };
  const like = body => E.ROBOTS.find(r => !r.mine && r.id === (body === 'drone' ? 'scout' : body));

  function field(h) { // "Highest step (cm)", "max_step_mm", "maxSpeed" -> what it is, and its unit
    let t = String(h).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(), u = null; const b = t.match(/[([]([^)\]]+)[)\]]/); if (b) { u = b[1].trim(); t = t.replace(b[0], ' '); }
    t = t.replace(/[_\-\s]+/g, ' ').trim(); const get = s => Object.keys(FIELDS).find(k => FIELDS[k].includes(s)); let k = get(t);
    if (!k) { const w = t.split(' '), e = w.pop(); if (get(w.join(' ')) && (UNITS[get(w.join(' '))] || {})[e]) { k = get(w.join(' ')); u = e; } }
    return k ? { k, u } : null;
  }
  function amount(v, k, u, who) { // stored in metres, kg, W, Wh and m/s. With no unit it is read as the table shows it.
    const s = SPEC.find(q => q[0] === k), m = String(v).trim().toLowerCase().match(/^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)\s*([a-z/°]*)$/); if (!m) throw new Error(`${who}: "${String(v).slice(0, 30)}" is not a number for ${s[1].toLowerCase()}.`);
    const unit = m[2] || u; if (unit && !UNITS[k][unit]) throw new Error(`${who}: the unit "${String(unit).slice(0, 12)}" is not known for ${s[1].toLowerCase()}.`);
    const x = unit ? m[1] * UNITS[k][unit] : m[1] / s[2], show = +(x * s[2]).toFixed(3); if (show < s[3] || show > s[4]) throw new Error(`${who}: ${s[1].toLowerCase()} is ${show}, but this demo takes ${s[3]} to ${s[4]}.`);
    return x;
  }
  function build(name, body, known, more) { // fill what is missing from the example of the same type, and remember what was guessed
    const b = body || 'wheel', x = like(b), r = { name, body: b, mine: true, grip: x.grip, wet: x.wet, blind: x.blind, guess: body ? [] : ['type'] };
    for (const [k] of SPEC) { if (b === 'drone' ? ['step', 'gap', 'slope'].includes(k) : k === 'wind') { if (b === 'drone') r[k] = x[k]; continue; } if (known[k] === undefined) { r[k] = x[k]; r.guess.push(k); } else r[k] = known[k]; }
    if (b === 'drone') r.fly = true; return Object.assign(r, more);
  }
  function reshape(r, body) { const x = like(body), was = !!r.fly; r.body = body; r.fly = body === 'drone'; r.guess = (r.guess || []).filter(k => k !== 'type'); Object.assign(r, { grip: x.grip, wet: x.wet, blind: x.blind }); delete r.shapes; if (was !== r.fly) for (const k of ['step', 'gap', 'slope', 'wind']) { if (x[k] === undefined) delete r[k]; else r[k] = x[k]; r.guess = r.guess.filter(g => g !== k); if (r.fly ? k === 'wind' : k !== 'wind') r.guess.push(k); } }

  function row(o) {
    const known = {}, extra = []; let name = '', type = '';
    for (const [h, v] of Object.entries(o)) { if (v === null || v === '' || v === undefined) continue; const f = field(h); if (!f) { extra.push(h); continue; } if (f.k === 'name') name = String(v).trim().slice(0, 40); else if (f.k === 'type') type = v; else known[f.k] = [v, f.u]; }
    if (!name) throw new Error('One robot has no name.'); for (const k in known) known[k] = amount(known[k][0], k, known[k][1], name);
    return [build(name, bodyOf(type) || bodyOf(name), known), extra];
  }
  function csv(t) {
    const head = t.split(/\r?\n/, 1)[0], sep = ['\t', ';', ','].sort((a, b) => head.split(b).length - head.split(a).length)[0], rows = [[]]; let q = false, c = '';
    for (let i = 0; i < t.length; i++) { const a = t[i]; if (q) { if (a === '"' && t[i + 1] === '"') { c += a; i++; } else if (a === '"') q = false; else c += a; } else if (a === '"') q = true; else if (a === sep) { rows[rows.length - 1].push(c.trim()); c = ''; } else if (a === '\n') { rows[rows.length - 1].push(c.trim()); c = ''; rows.push([]); } else if (a !== '\r') c += a; }
    rows[rows.length - 1].push(c.trim()); const h = rows.shift(); if (!h.some(x => (field(x) || {}).k === 'name')) throw new Error('The first line needs column names, and one of them must be "Name".');
    return rows.filter(r => r.some(Boolean)).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
  }

  // ---- URDF: join up the parts, measure the whole robot, and guess what the file can't say
  const mul = (a, b) => { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[i * 4 + j] += a[i * 4 + k] * b[k * 4 + j]; return o; };
  const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], nums = (s, n, d) => { const v = String(s || '').trim().split(/\s+/).map(Number); return v.length === n && v.every(isFinite) ? v : d; };
  function pose(e) { const o = e && [...e.children].find(c => c.tagName === 'origin'); if (!o) return ID; const [x, y, z] = nums(o.getAttribute('xyz'), 3, [0, 0, 0]), [r, p, w] = nums(o.getAttribute('rpy'), 3, [0, 0, 0]), a = Math.cos(r), b = Math.sin(r), c = Math.cos(p), d = Math.sin(p), e2 = Math.cos(w), f = Math.sin(w); return [e2 * c, e2 * d * b - f * a, e2 * d * a + f * b, x, f * c, f * d * b + e2 * a, f * d * a - e2 * b, y, -d, c * b, c * a, z, 0, 0, 0, 1]; }
  function urdf(t) {
    if (/<!(DOCTYPE|ENTITY)/i.test(t)) throw new Error('This file contains definitions that are not allowed in a robot file.');
    const doc = new DOMParser().parseFromString(t, 'application/xml'), bot = doc.documentElement; if (doc.querySelector('parsererror') || bot.tagName !== 'robot') throw new Error('This is not a readable URDF robot file.');
    if (/<xacro:|\$\{/.test(t)) throw new Error('This is a xacro template. Turn it into plain URDF first, for example with: xacro robot.urdf.xacro > robot.urdf');
    const kids = (e, n) => [...e.children].filter(c => c.tagName === n), links = new Map(kids(bot, 'link').map(l => [l.getAttribute('name'), l])), joints = kids(bot, 'joint').map(j => ({ j, type: j.getAttribute('type'), name: j.getAttribute('name') || '', from: kids(j, 'parent')[0]?.getAttribute('link'), to: kids(j, 'child')[0]?.getAttribute('link') })), child = new Set(joints.map(j => j.to));
    if (!links.size) throw new Error('This URDF file has no parts in it.'); const name = (bot.getAttribute('name') || 'Imported robot').replace(/_/g, ' ').trim().slice(0, 40);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], shapes = [], seen = new Set(), wheels = []; let mass = 0, meshes = 0;
    const todo = [...links.keys()].filter(k => !child.has(k)).map(k => [k, ID, null]);
    while (todo.length) {
      const [k, M, via] = todo.pop(); if (seen.has(k) || !links.has(k)) continue; seen.add(k); const l = links.get(k); mass += +(kids(l, 'inertial')[0] && kids(kids(l, 'inertial')[0], 'mass')[0]?.getAttribute('value')) || 0;
      const vis = kids(l, 'visual'), col = kids(l, 'collision'), plain = v => v.some(e => kids(e, 'geometry')[0]?.children[0]?.tagName !== 'mesh'), use = plain(vis) ? vis : plain(col) ? col : vis; 
      for (const v of use) {
        const g = kids(v, 'geometry')[0]?.children[0]; if (!g) continue; if (g.tagName === 'mesh') { meshes++; continue; }
        const R = +g.getAttribute('radius'), H = +g.getAttribute('length'), d = g.tagName === 'box' ? nums(g.getAttribute('size'), 3, null) : g.tagName === 'sphere' ? [2 * R, 2 * R, 2 * R] : g.tagName === 'cylinder' || g.tagName === 'capsule' ? [2 * R, 2 * R, H] : null; if (!d || !d.every(x => x > 0 && x < 100)) continue;
        const m = mul(M, pose(v)); for (let a = 0; a < 3; a++) { const row = [0, 1, 2].map(b => Math.abs(m[a * 4 + b])), r = g.tagName === 'box' ? row.reduce((q, x, b) => q + x * d[b] / 2, 0) : g.tagName === 'sphere' ? R : row[2] * H / 2 + R * Math.sqrt(Math.max(0, 1 - row[2] * row[2])); lo[a] = Math.min(lo[a], m[a * 4 + 3] - r); hi[a] = Math.max(hi[a], m[a * 4 + 3] + r); }
        if (shapes.length < 80) shapes.push({ t: g.tagName === 'capsule' ? 'cylinder' : g.tagName, d, m: m.map(x => +x.toFixed(5)) }); if (via && via.type === 'continuous' && g.tagName !== 'box') wheels.push({ r: R, v: +(kids(via.j, 'limit')[0]?.getAttribute('velocity')) || 0, n: via.name + k });
      }
      for (const j of joints) if (j.from === k) todo.push([j.to, mul(M, pose(j.j)), j]);
    }
    const words = (name + ' ' + [...links.keys()].join(' ') + ' ' + joints.map(j => j.name).join(' ')).toLowerCase(), turn = joints.filter(j => j.type === 'revolute').length, spin = joints.filter(j => j.type === 'continuous').length, rotor = /propel|rotor_|rotor\d|prop_|quadrotor|copter|drone/.test(words);
    const body = bodyOf(name) || (rotor ? 'drone' : /track|flipper/.test(words) ? 'track' : spin >= 3 && turn >= 6 ? 'wleg' : spin >= 6 ? 'rocker' : spin >= 2 ? 'wheel' : turn >= 18 ? (/arm|head|torso/.test(words) ? 'human' : 'sixleg') : turn >= 8 ? 'leg' : null);
    const known = {}, notes = [], part = shapes.length && !meshes; if (shapes.length) { known.len = hi[0] - lo[0]; known.wid = hi[1] - lo[1]; known.hgt = hi[2] - lo[2]; } if (mass > 0) known.mass = mass;
    for (const k in known) { const s = SPEC.find(q => q[0] === k); if (known[k] * s[2] < s[3] || known[k] * s[2] > s[4]) { notes.push(`its ${s[1].toLowerCase().replace(/ \(.*/, '')} is outside what this demo takes`); delete known[k]; } }
    const w = wheels.filter(q => q.r > 0), rad = w.length ? Math.max(...w.map(q => q.r)) : 0, r = build(name, body, known, shapes.length && known.len && known.wid && known.hgt ? { shapes, mid: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]] } : {});
    if (rad && !r.fly && ['wheel', 'rocker'].includes(r.body)) { r.step = Math.min(1, Math.max(0.01, rad * (r.body === 'rocker' ? 1 : 0.5))); const v = Math.max(...w.map(q => q.v)) * rad; if (v >= 0.05 && v <= 20) { r.speed = v; r.guess = r.guess.filter(k => k !== 'speed'); } } // a plain wheel climbs about half its radius
    if (!part) { notes.push(shapes.length ? 'some parts are separate 3D files, so its size may be too small' : 'its shape is in separate 3D files, so its size is a guess'); for (const k of ['len', 'wid', 'hgt']) if (!r.guess.includes(k)) r.guess.push(k); }
    r.guess = [...new Set(r.guess)]; return { robots: [r], notes: notes.map(x => `${name}: ${x}.`) };
  }

  function read(text) {
    if (text.length > 4e6) throw new Error('This file is too large to be a robot file.'); const t = text.replace(/^\uFEFF/, '').trim(); if (!t) throw new Error('There is nothing to read.'); if (t[0] === '<') return urdf(t);
    let list; if (t[0] === '{' || t[0] === '[') { try { list = JSON.parse(t); } catch { throw new Error('This JSON is not complete or has a typing mistake.'); } if (!Array.isArray(list)) list = Array.isArray(list.robots) ? list.robots : [list]; } else list = csv(t);
    const robots = [], notes = [], extra = new Set(); for (const o of list.slice(0, 40)) { try { if (!o || typeof o !== 'object') throw new Error('One entry is not a robot.'); const [r, x] = row(o); robots.push(r); x.forEach(k => extra.add(k)); } catch (e) { notes.push(e.message); } }
    if (list.length > 40) notes.push('Only the first 40 robots were read.'); if (extra.size) notes.push('Not used: ' + [...extra].slice(0, 6).map(k => String(k).slice(0, 30)).join(', ') + '.'); if (!robots.length && !notes.length) notes.push('No robots were found.'); return { robots, notes };
  }
  const HUES = ['#a6351c', '#1b6e8c', '#7a2f8f', '#3d6b1f', '#8a5a00', '#2f4fa8', '#9c2458', '#00706a'];
  function add(robots) { // a robot with the same name as one of yours replaces it
    const mine = E.ROBOTS.filter(r => r.mine); let n = mine.reduce((q, r) => Math.max(q, +r.id.slice(1)), 0), over = 0;
    for (const r of robots) { const old = mine.find(q => q.name.toLowerCase() === r.name.toLowerCase()); if (old) { r.id = old.id; r.hue = old.hue; E.ROBOTS[E.ROBOTS.indexOf(old)] = r; mine[mine.indexOf(old)] = r; continue; } if (E.ROBOTS.length >= 57) { over++; continue; } if (E.ROBOTS.some(q => !q.mine && q.name.toLowerCase() === r.name.toLowerCase())) r.name += ' (yours)'; r.id = 'u' + ++n; r.hue = HUES[n % HUES.length]; E.ROBOTS.push(r); mine.push(r); }
    return over;
  }
  const SAMPLE = 'Name,Type,Length (cm),Width (cm),Height (cm),Weight (kg),Highest step (cm),Widest gap (cm),Steepest slope (degrees),Speed (m/s),Load (kg),Power use (W),Battery (Wh),Strongest wind (m/s)\nMy rover,Wheels,90,60,45,35,18,25,30,1.2,20,150,400,\nMy drone,Drone,60,60,25,4,,,,6,1,600,150,11\n';
  root.Robots = { SPEC, BODIES, read, add, build, reshape, bodyOf, SAMPLE };
})(typeof window === 'undefined' ? globalThis : window);
