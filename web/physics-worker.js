// Live rubble physics (Rapier), away from the picture so the 3D view stays smooth. Units are metres and seconds.
// A resting piece is held still, which costs nothing. It comes loose when a robot reaches it, when a shock hits it,
// or when a piece it may be resting on moves away, so nothing is left hanging in the air.
import RAPIER from './vendor/rapier/rapier.mjs';
const G = -9.81, DT = 1 / 60, MAX = 5, ALL = 0xffff, ROBOT = 2, RUBBLE = 1, group = (a, b) => ((a << 16) | b) >>> 0, SOLID = group(RUBBLE, ALL), BOT = group(ROBOT, RUBBLE), LOOK = group(RUBBLE, RUBBLE);
let world = null, items = [], grit = [], bots = new Map(), byBody = new Map(), left = 0, moving = new Set(), falling = new Set(), epoch = 0, ready = RAPIER.init(), quake = null, done = [];
const loose = new Set(), queue = new Set(), EARTH = 4, ZERO = { x: 0, y: 0, z: 0 };
const down = { x: 0, y: -1, z: 0 };
function open({ e, still, pieces, rubble, small }) {
  world?.free(); epoch = e; world = new RAPIER.World({ x: 0, y: G, z: 0 }); world.timestep = DT; const I = world.integrationParameters; I.numSolverIterations = 4; I.normalizedMaxCorrectiveVelocity = 0; items = []; grit = []; bots.clear(); byBody.clear(); moving.clear(); falling.clear(); loose.clear(); queue.clear(); left = 0; quake = null;
  for (const s of still) world.createCollider(RAPIER.ColliderDesc.trimesh(s.v, s.f).setFriction(.8).setCollisionGroups(group(s.ground ? RUBBLE | EARTH : RUBBLE, ALL)));
  for (let k = 0; k < rubble.length; k += 12) { // id, piece, place, turn, size
    const o = pieces[rubble[k + 1]], v = new Float32Array(o.length), s = [rubble[k + 9], rubble[k + 10], rubble[k + 11]], m = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < v.length; i++) { v[i] = o[i] * s[i % 3]; const a = i % 3; m[a] = Math.min(m[a], v[i]); m[a + 3] = Math.max(m[a + 3], v[i]); }
    const size = Math.max(m[3] - m[0], m[4] - m[1], m[5] - m[2]), heavy = size > .62, box = size < .3; const d = box ? RAPIER.ColliderDesc.cuboid((m[3] - m[0]) * .47, (m[4] - m[1]) * .47, (m[5] - m[2]) * .47).setTranslation((m[3] + m[0]) / 2, (m[4] + m[1]) / 2, (m[5] + m[2]) / 2) : RAPIER.ColliderDesc.convexHull(v); if (!d) continue; const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(rubble[k + 2], rubble[k + 3], rubble[k + 4]).setRotation({ x: rubble[k + 5], y: rubble[k + 6], z: rubble[k + 7], w: rubble[k + 8] }).setLinearDamping(.15).setAngularDamping(.5));
    world.createCollider(d.setFriction(.8).setRestitution(.05).setDensity(2200).setCollisionGroups(SOLID), b); const it = { id: rubble[k], b, heavy, size, loose: false, kids: [], rest: 0 }; items.push(it); byBody.set(b.handle, it);
  }
  world.updateSceneQueries?.(); world.propagateModifiedBodyPositionsToColliders?.();
  const g = world.gravity.y; world.gravity.y = 0; world.step(); world.gravity.y = g; // builds the search tree without moving anything
  for (const i of items) { const t = i.b.translation(), h = world.castRay(new RAPIER.Ray(t, { x: 0, y: 1, z: 0 }), .7, false, undefined, LOOK, undefined, i.b); i.open = !h; const s = i.b.translation(); i.x = s.x; i.y = s.y; i.z = s.z; i.r = i.size / 2; } // rubble under other rubble is held in place
  for (let k = 0; k < small.length; k += 4) { const p = { id: small[k], x: small[k + 1], y: small[k + 2], z: small[k + 3], low: 0, v: 0 }, h = below(p); grit.push(p); if (h) { const g = p.y + .08 - h.timeOfImpact; p.low = Math.max(-.12, Math.min(.05, g - p.y)); const b = h.collider.parent(), it = b && byBody.get(b.handle); if (it) it.kids.push(p); } }
  return { bodies: items.length, free: items.filter(i => i.open).length, small: grit.length };
}
const below = p => world.castRay(new RAPIER.Ray({ x: p.x, y: p.y + .08, z: p.z }, down), 30, false, undefined, LOOK);
function shed(it) { for (const p of it.kids) { p.v = 0; falling.add(p); } it.kids = []; }
let room = 260; // how many pieces may move at once; follows the speed of the computer
function free(it) { if (it.loose || !it.open || it.size > 1.9) return; if (loose.size >= room) { queue.add(it); return; } queue.delete(it); it.loose = true; it.told = false; it.rest = 0; loose.add(it); it.b.setBodyType(RAPIER.RigidBodyType.Dynamic, true); }
function hold(it) { it.loose = false; loose.delete(it); it.b.setLinvel(ZERO, false); it.b.setAngvel(ZERO, false); it.b.setBodyType(RAPIER.RigidBodyType.Fixed, false); const t = it.b.translation(); it.x = t.x; it.y = t.y; it.z = t.z; }
function above(it) { for (const o of items) if (!o.loose && o.y > it.y - .12 && o.y < it.y + it.r + o.r && Math.hypot(o.x - it.x, o.z - it.z) < (it.r + o.r) * .85) free(o); } // whatever may have rested on it
function kick({ x, z, r, power, up = .5 }) { // the rubble within r metres gives way
  for (const it of items) { const t = it.b.translation(), d = Math.hypot(t.x - x, t.z - z); if (d > r) continue; free(it); if (!it.loose) continue; const k = power * (1 - d / r * .6), a = Math.random() * 6.28; it.b.setLinvel({ x: Math.cos(a) * k * .7, y: k * up * (.4 + Math.random()), z: Math.sin(a) * k * .7 }, true); it.b.setAngvel({ x: (Math.random() - .5) * k * 5, y: (Math.random() - .5) * k * 5, z: (Math.random() - .5) * k * 5 }, true); }
}
function robots(list) {
  const seen = new Set(); for (const r of list) { seen.add(r.n); let b = bots.get(r.n); const p = { x: r.p[0], y: r.p[1], z: r.p[2] }, q = { x: r.q[0], y: r.q[1], z: r.q[2], w: r.q[3] }; if (!b) { b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setRotation(q)); world.createCollider(RAPIER.ColliderDesc.roundCuboid(Math.max(.02, r.s[0] - .03), Math.max(.02, r.s[1] - .03), Math.max(.02, r.s[2] - .03), .03).setTranslation(0, r.s[1] + .05, 0).setFriction(.4).setCollisionGroups(BOT), b); bots.set(r.n, b); }
    const t = b.translation(); if (Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z) > .6) { b.setTranslation(p, false); b.setRotation(q, false); } else { b.setNextKinematicTranslation(p); b.setNextKinematicRotation(q); } }
  for (const [n, b] of bots) if (!seen.has(n)) { world.removeRigidBody(b); bots.delete(n); }
}
function tick(dt, list) {
  left = Math.min(left + dt, .05); if (list) { robots(list); for (const r of list) { const R = Math.max(r.s[0], r.s[2]) + .12, x = r.p[0], y = r.p[1], z = r.p[2]; for (const it of items) if (!it.loose && !it.heavy && it.open && Math.abs(it.x - x) < R + it.r && Math.abs(it.z - z) < R + it.r && it.y > y + .03 && it.y < y + r.s[1] * 2 + it.r) free(it); } } let steps = 0;
  while (left >= DT) { left -= DT; steps++;
    if (quake) { quake.t += DT; const k = Math.sin(Math.min(1, quake.t / quake.long) * Math.PI) * quake.power, sx = Math.sin(quake.t * 19) * k * .1, sz = Math.cos(quake.t * 15.3) * k * .1; for (const it of quake.set) { const v = it.b.linvel(), hop = Math.abs(v.y) < .2 && Math.random() < .018; it.b.setLinvel({ x: v.x + sx, y: hop ? .5 * k * Math.random() + .15 * k : v.y, z: v.z + sz }, true); if (hop) it.b.setAngvel({ x: (Math.random() - .5) * 5 * k, y: (Math.random() - .5) * 5 * k, z: (Math.random() - .5) * 5 * k }, true); } if (quake.t > quake.long) quake = null; }
    world.step();
    for (const it of loose) { const b = it.b, v = b.linvel(), s = Math.hypot(v.x, v.y, v.z); if (s > MAX) b.setLinvel({ x: v.x * MAX / s, y: v.y * MAX / s, z: v.z * MAX / s }, true); const w = b.angvel(), t = b.translation(); if (v.y > 1.5) b.setLinvel({ x: v.x, y: 1.5, z: v.z }, true); if ((it.n = (it.n | 0) + 1) % 4 === 0) { const h = world.castRay(new RAPIER.Ray({ x: t.x, y: 20, z: t.z }, down), 40, false, undefined, group(RUBBLE, EARTH)), g = h ? 20 - h.timeOfImpact : 0; if (t.y < g - .03) { b.setTranslation({ x: t.x, y: g, z: t.z }, false); hold(it); moving.add(it); continue; } } it.rest = s < .08 && Math.hypot(w.x, w.y, w.z) < .4 && !quake ? it.rest + DT : 0; moving.add(it); if (!it.told && Math.hypot(t.x - it.x, t.y - it.y, t.z - it.z) > .04) { it.told = true; above(it); if (it.kids.length) shed(it); } if (it.rest > .6) hold(it); }
    for (const p of falling) { p.v += -G * DT; const h = below(p), g = h ? p.y + .08 - h.timeOfImpact - p.low : -9; p.y -= p.v * DT; p.hit = true; if (p.y <= g || !h) { if (h) p.y = Math.max(g, p.y - .2); p.v = 0; const b = h?.collider.parent(), it = b && byBody.get(b.handle); if (it?.loose) continue; if (it) it.kids.push(p); falling.delete(p); done.push(p); } }
  }
  for (const it of queue) { if (loose.size >= room) break; free(it); }
  const n = moving.size + falling.size + done.length, out = new Float32Array(n * 8); let k = 0; for (const it of moving) { const t = it.b.translation(), r = it.b.rotation(); out.set([it.id, t.x, t.y, t.z, r.x, r.y, r.z, r.w], k); k += 8; } for (const s of [falling, done]) for (const p of s) { out.set([p.id, p.x, p.y, p.z, 0, 0, 0, 0], k); k += 8; } moving.clear(); done = []; return { out, awake: n > 0, steps };
}
onmessage = async ({ data: m }) => {
  try { await ready; if (m.open) return postMessage({ e: m.open.e, ready: open(m.open) }); if (!world || m.e !== epoch) return postMessage({ e: m.e, idle: true });
    if (m.kick) return kick(m.kick); if (m.quake) { const far = it => { const t = it.b.translation(); return Math.hypot(t.x - m.quake.x, t.z - m.quake.z) + Math.random() * 3; }, by = l => l.map(i => [far(i), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]); const slabs = by(items.filter(i => i.heavy && i.open && i.size < 1.5 && i.b.translation().y > .15)).slice(0, 14); slabs.forEach(free); quake = { t: 0, ...m.quake, set: by(items.filter(i => i.open && !i.heavy)).slice(0, Math.max(40, room - 40)).concat(slabs) }; quake.set.forEach(free); quake.set = quake.set.filter(i => i.loose); return; }
    const t0 = performance.now(), { out, awake, steps } = tick(m.dt, m.bots), ms = performance.now() - t0, each = ms / Math.max(1, steps); if (steps && loose.size > 40) room = Math.max(60, Math.min(420, room * (each > 13 ? .97 : each < 6 ? 1.02 : 1))); postMessage({ e: epoch, out, awake, ms, loose: loose.size, room }, [out.buffer]);
  } catch (x) { postMessage({ e: m.e, error: String(x.message || x) }); }
};
