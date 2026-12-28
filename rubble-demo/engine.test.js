// Run with: node engine.test.js
require('./engine.js'); const E = globalThis.Rubble, assert = require('assert'), FIRST = ['wheel', 'track', 'leg', 'wleg', 'tleg', 'scout', 'cargo'], N = E.NX * E.NY;
E.ROBOTS.forEach(r => { r.off = !FIRST.includes(r.id); });
const site = f => { const s = { h: new Float32Array(N), ceil: new Float32Array(N).fill(99), unseen: new Uint8Array(N) }; for (let i = 0; i < N; i++) f(s, i, (i % E.NX + 0.5) * E.C, (Math.floor(i / E.NX) + 0.5) * E.C); return s; };
const go = (s, o) => Object.fromEntries(E.compare(s, Object.assign({ start: [2, 8], goal: [22, 8], surface: 'dry', err: 0.02, trials: 200, mission: 'search' }, o)).res.map(r => [r.id, r]));
const pass = (r, w) => assert.deepStrictEqual([r.wheel, r.track, r.leg].map(q => q.ok > 0.9), w), why = (q, w) => assert.strictEqual(q.stuck[0].why, w);
let r = go(site(() => {})); pass(r, [true, true, true]); assert(Math.abs(r.wheel.dist - 20) < 0.3);
r = go(site((s, i, x) => { if (x > 10) s.h[i] = 0.26; })); pass(r, [false, true, true]); why(r.wheel, 'step');
r = go(site((s, i, x) => { if (x > 10 && x < 10.4) s.h[i] = -1; })); pass(r, [false, true, true]); why(r.wheel, 'gap');
r = go(site((s, i, x) => { if (x > 10 && x < 10.6) s.h[i] = -1; })); assert(!(r.track.ok > 0) && r.leg.path.length > 60 && !r.leg.blocked);
r = go(site((s, i, x) => { if (x > 10 && x < 13) s.ceil[i] = 0.58; })); pass(r, [true, true, false]); why(r.leg, 'height');
r = go(site((s, i, x) => { s.h[i] = Math.max(0, Math.min(6, (x - 8) * 0.76)); })); pass(r, [false, true, false]); why(r.leg, 'slope'); // 37 degrees
r = go(site((s, i, x) => { s.h[i] = Math.max(0, Math.min(6, (x - 8) * 0.76)); }), { surface: 'wet' }); pass(r, [false, false, false]);
const b = E.SITES.building.make(), o = { start: [2.5, 8], goal: [21.5, 8] };
assert.deepStrictEqual(go(b, o).wheel.stuck, go(b, o).wheel.stuck); // repeatable
assert(go(b, { ...o, err: 0.2 }).track.ok <= go(b, { ...o, err: 0.02 }).track.ok);
// weather, drones, people
const flat = site(() => {}), full = o => E.compare(flat, { start: [2, 8], goal: [22, 8], surface: 'dry', err: 0.02, trials: 300, mission: 'search', people: 1, ...o });
const id = (c, k) => c.res.find(q => q.id === k);
assert(id(full(), 'scout').ok === 1 && id(full(), 'cargo').ok === 1 && full().best.fly);                     // calm and open: a drone is fastest
let c = full({ weather: 'wind' }); assert(id(c, 'scout').ok < 0.35 && id(c, 'wheel').ok === 1 && id(c, 'scout').stuck[0].why === 'wind');
c = full({ weather: 'smoke' }); assert(id(c, 'scout').ok < id(c, 'wheel').ok && id(c, 'wheel').time > id(full(), 'wheel').time);
const wall = site((s, i, x) => { if (x > 10 && x < 11) s.h[i] = 3; }); r = go(wall); assert(r.wheel.blocked && r.tleg.blocked && r.scout.ok === 1);  // only drones cross a wall
const cave = site((s, i, x) => { if (x > 18) s.ceil[i] = 0.6; }); r = go(cave); assert(r.scout.blocked && r.wheel.ok > 0.9); why(r.scout, 'height'); // target under a slab
const ramp = site((s, i, x) => { s.h[i] = Math.max(0, Math.min(4, (x - 8) * 0.47)); }); assert(go(ramp).wheel.ok > 0.9 && !(go(ramp, { weather: 'snow' }).wheel.ok > 0.1));
c = full({ mission: 'carry', people: 30 }); assert(id(c, 'wheel').trips === 1 && id(c, 'leg').trips === 5 && id(c, 'cargo').trips === 6 && id(c, 'scout').trips === 0 && id(c, 'scout').score === 0);
let last = 0; for (const people of [1, 5, 20, 60]) { c = full({ people }); assert(c.best.units >= last && c.best.total > 0); last = c.best.units; } assert(last > 1);
c = full({ mission: 'carry', people: 40 }); r = id(c, 'wheel'); assert(r.trips === 2 && r.units === 3 && r.perTrips === 1 && Math.abs(r.teamTime - (r.time + 14 * 30)) < 1); // 14 people each, one trip
assert(full().partner && !full().partner.fly); c = full({ weather: 'wind', mission: 'carry', people: 10 }); assert(!c.best.fly);
// all robot types
E.ROBOTS.forEach(r => { r.off = false; }); assert(new Set(E.ROBOTS.map(r => r.id)).size === 17);
r = go(flat); for (const k in r) assert(r[k].ok > 0.9, k + ' on flat ground'); assert(!r.heavy.path.some(i => i % E.NX < 2));
r = go(cave); assert(r.caged.blocked === false && r.scout.blocked && r.human.blocked && r.heavy.blocked && r.snake.ok > 0.9);                 // only a caged drone fits under the slab
r = go(site((s, i, x, y) => { if (x > 10 && x < 11 && Math.abs(y - 8) > 0.8) s.h[i] = 3; })); assert(r.wheel.ok > 0.9 && r.heavy.blocked, 'a 1.6 m opening is too tight for the 1.2 m machine');
E.ROBOTS.forEach(r => { r.off = r.id !== 'snake'; }); c = full(); assert(c.res.length === 1 && c.best.id === 'snake'); E.ROBOTS.forEach(r => { r.off = false; });
// importing
require('./robots.js'); let im = Robots.read(Robots.SAMPLE); assert(im.robots.length === 2 && !im.notes.length); let [q0, q1] = im.robots; assert(!q0.guess.length && !q1.guess.length && q1.fly && !q0.fly && Math.abs(q0.step - 0.18) < 1e-9 && q1.wind === 11);
im = Robots.read('name;type;max_step_mm;Speed (km/h);payload;colour\n"Big; one";tracked;250;3.6;50 lb;red\n'); q0 = im.robots[0]; assert(q0.name === 'Big; one' && q0.body === 'track' && Math.abs(q0.step - 0.25) < 1e-9 && Math.abs(q0.speed - 1) < 1e-9 && Math.abs(q0.load - 22.68) < 0.01 && q0.guess.includes('gap') && !q0.guess.includes('step') && /colour/.test(im.notes[0]));
im = Robots.read(JSON.stringify({ robots: [{ name: 'A', type: 'quadcopter', maxSpeed: 5 }, { name: 'B', step: 900 }, { name: 'C', speed: 'fast' }, { speed: 1 }, { name: 'D' }] })); assert.deepStrictEqual(im.robots.map(r => r.name + r.body), ['Adrone', 'Dwheel']); assert(im.notes.length === 3 && im.robots[1].guess.includes('type'));
for (const bad of ['', '{"name":', 'a,b\n1,2']) assert.throws(() => Robots.read(bad));
Robots.add(im.robots); assert(E.ROBOTS.length === 19 && E.ROBOTS[17].id === 'u1'); im = Robots.read('name,step\na,20'); Robots.add(im.robots); assert(E.ROBOTS.length === 19 && E.ROBOTS[17].step === 0.2 && E.ROBOTS[17].id === 'u1'); assert(full().res.length === 19);
Robots.reshape(E.ROBOTS[17], 'drone'); assert(E.ROBOTS[17].fly && E.ROBOTS[17].wind === 10 && E.ROBOTS[17].guess.includes('wind')); full(); E.ROBOTS.length = 17;
// live deployment: robots share what they learn
require('./live.js');
for (const k of Object.keys(E.SITES)) {
  const S = E.SITES[k], m = S.make(), o = { start: S.start, goal: S.goal, surface: 'dry', weather: 'clear', err: 0.05, trials: 300, mission: 'carry', people: 20 }; o.team = Live.team(E.compare(m, o)); assert(o.team.length >= 3);
  const pre = Live.prepare(m, o); let on = 0, offs = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const a = Live.deploy(m, { ...o, seed, talk: true }, pre), b = Live.deploy(m, { ...o, seed, talk: false }, pre); on += a.sum.hit; offs += b.sum.hit;
    assert.deepStrictEqual(a, Live.deploy(m, { ...o, seed, talk: true }, pre)); assert(!b.talks.length && b.sum.dodged === 0);
    assert.deepStrictEqual(a.patches.map(p => [p.i, p.kind]), b.patches.map(p => [p.i, p.kind]));                 // same rubble either way
    for (const t of a.talks) assert(!a.events.some(e => e.what === 'find' && e.b === t.b && e.p === t.p));          // told once, never surprised by it
    for (const t of a.talks) assert(a.patches[t.p].found <= t.t);                                                    // nobody passes on what nobody found
    for (const q of a.bots) for (let i = 1; i < q.keys.length; i++) assert(q.keys[i].t >= q.keys[i - 1].t - 1e-6);
    const x = Live.deploy(m, { ...o, seed, talk: true, extra: [{ i: E.at(60, 40), t: 25 }] }, pre), past = z => z.events.filter(e => e.t < 24); assert.deepStrictEqual(past(x), past(a)); // moving rubble now can't change the past
  }
  assert(on < offs, k + ': radio should mean fewer surprises');
}
console.log('all engine checks passed');
