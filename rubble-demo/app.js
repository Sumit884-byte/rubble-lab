{
const E = Rubble, { C, NX, NY, ROBOTS, SITES, MISSIONS } = E, $ = i => document.getElementById(i);
const TRIALS = 300, HEX = { wheel: 0x1546c8, track: 0xb8157a, leg: 0x007a6b, wleg: 0x8a4b00, tleg: 0x6a35b8, scout: 0x0086b8, cargo: 0x66720a };
ROBOTS.splice(7); // this page draws the first seven robots; all 17 and robot import are in the desktop app
const EXAMPLES = JSON.parse(JSON.stringify(ROBOTS));
const WHY = { step: 'step too high', slope: 'slope too steep', gap: 'gap too wide', edge: 'target is outside the scan', wind: 'wind too strong', wet: 'water damage', lost: 'lost its way in poor visibility', height: 'ceiling too low' };
const SPEC = [['step', 'Highest step (cm)', 100, 1, 100], ['gap', 'Widest gap (cm)', 100, 0, 120], ['slope', 'Steepest slope (degrees)', 1, 5, 60], ['hgt', 'Height (cm)', 100, 10, 200], ['wid', 'Width (cm)', 100, 20, 150], ['speed', 'Speed (m/s)', 1, 0.1, 5], ['watts', 'Power use (W)', 1, 10, 5000], ['batt', 'Battery (Wh)', 1, 10, 5000], ['wind', 'Strongest wind (m/s)', 1, 1, 40], ['load', 'Load (kg)', 1, 0, 500]];
let st = { site: 'building', mission: 'search', surface: 'dry', weather: 'clear', people: 5, view: 'team', err: 5, start: null, goal: null, spec: null };
const TINT = { loose: 0x8a5a00, weak: 0xb3140c, slick: 0x1f5fbf, shift: 0x6a35b8, firm: 0x1e7a3c }, AVG = 30;
let L = null, site, out, draw3 = null, raw = null, rawText = '';

const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const key = document.querySelector('meta[name=scan-key]')?.content, local = !!key;
const secs = t => t < 90 ? Math.round(t) + ' s' : (t / 60).toFixed(1) + ' min';
const low = r => r.name.toLowerCase();

function compute(newSite) {
  if (newSite || !site) site = SITES[st.site].make();
  const S = SITES[st.site];
  out = E.compare(site, { start: st.start || S.start, goal: st.goal || S.goal, surface: st.surface, weather: st.weather, people: st.people, err: st.err / 100, trials: TRIALS, mission: st.mission });
  words(); if (draw3) draw3(newSite);
  $('save').hidden = !rawText || st.site !== 'scan' || !local;
}
const names = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
const kind = (r, n = 1) => (r.fly ? low(r) : low(r) + ' robot') + (n > 1 ? 's' : ''), an = r => (/^[aeiou]/i.test(r.name) ? 'an ' : 'a ');
const pct = q => Math.round(q.ok * 100) + '%', folk = n => n === 1 ? '1 person' : n + ' people';
function words() {
  const { res, best, second, partner, people } = out, R = q => ROBOTS.find(r => r.id === q.id), m = MISSIONS[st.mission], w = E.WEATHER[st.weather], why = [];
  if (!best) { $('say').textContent = 'None of these robots is a safe choice'; $('because').textContent = `For ${folk(people)}, every robot failed at least half its runs or can't do the job. Try another start point, wait for better weather, or change the robots below.`; }
  else {
    const r = R(best), n = best.units;
    $('say').textContent = `Send ${n > 1 ? n : an(r).trim()} ${kind(r, n)}`;
    $('because').textContent = (partner ? (r.fly ? `Follow with ${an(R(partner))}${kind(R(partner))} to bring supplies. ` : `Send ${an(R(partner))}${kind(R(partner))} ahead to look for people. `) : '') + `${m.kit ? 'Reaching and supplying' : 'Finding and checking'} ${folk(people)} takes about ${secs(best.teamTime)}${n > 1 ? ' with them sharing the work' : ''}.`;
    why.push(`It got through in ${pct(best)} of ${TRIALS} runs ${w.say}.`);
    if (m.kit) why.push(`It can carry ${best.each} kit${best.each > 1 ? 's' : ''} of ${E.KIT} kg at a time, so ${n > 1 ? 'each robot' : 'it'} needs ${best.perTrips === 1 ? 'only 1 trip' : best.perTrips + ' trips'} for ${n > 1 ? 'its share of the ' : ''}${folk(people)}.`);
    if (n > 1) why.push(`One alone would need ${secs(best.total)}. ${n} of them ${best.teamTime <= E.WITHIN ? 'reach everyone within 10 minutes' : 'cut that, but still take over 10 minutes'}.`);
    if (best.perSwaps) why.push(`${n > 1 ? 'Each' : 'It'} needs ${best.perSwaps} battery change${best.perSwaps > 1 ? 's' : ''}.`);
    if (second) { const s = R(second), a = []; if (best.total < second.total * 0.95) a.push(`${secs(second.total - best.total)} quicker for the whole job`); if (best.ok > second.ok + 0.02) a.push(`more reliable (${pct(best)} against ${pct(second)})`); if (best.energy < second.energy * 0.95) a.push('lighter on battery'); why.push(`The next best is the ${kind(s)}. The ${kind(r)} is ${a.length ? names(a) : 'only slightly better'}.`); if (second.ok > best.ok + 0.03) why.push(`The ${kind(s)} got through more often (${pct(second)} against ${pct(best)}), so choose it if a stuck robot would be worse than a slower one.`); }
    const g = {}; res.filter(q => q !== best && q.ok < 0.5).forEach(q => { const k = WHY[q.stuck[0].why]; (g[k] = g[k] || []).push(low(R(q))); });
    Object.entries(g).forEach(([k, l]) => why.push(`Ruled out, ${k}: ${names(l)}.`));
    if (best.unseen > 0.5) why.push(`${best.unseen.toFixed(0)} m of its route was not seen by the camera, so check that first.`);
  }
  $('why').innerHTML = why.map(t => `<li>${esc(t)}</li>`).join('');
  $('human').textContent = `These robots find people and bring supplies. They can't carry anyone out: ${folk(people)} still need${people === 1 ? 's' : ''} a trained rescue team.`;
  const mt = Math.max(1, ...res.map(q => q.total || 0)), me = Math.max(0.1, ...res.map(q => q.energy || 0));
  $('res').innerHTML = [...res].sort((a, b) => b.score - a.score || b.ok - a.ok).map(q => {
    const r = R(q), s = q.stuck[0], bar = (l, v, x) => `<dt><span>${l}</span><b>${v}</b></dt><dd><i style="width:${x}%"></i></dd>`;
    const by = {}; q.stuck.forEach(z => { by[z.why] = (by[z.why] || 0) + z.n; }); const main = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    const t = q.blocked ? (s.why === 'edge' || r.fly ? `Can't do it: ${WHY[s.why]}.` : `No route. It stops after ${(q.path.length * C).toFixed(0)} m or so: ${WHY[s.why]}.`) : !q.each ? `It can't lift a ${E.KIT} kg kit.` : s ? `Most common failure: ${WHY[main[0]]}, in ${main[1]} of ${TRIALS} runs.` : 'It never failed in these runs.';
    const tag = best === q ? '<span class="best">Best fit</span>' : partner === q ? '<span class="best two2">Partner</span>' : '';
    return `<article style="--c:var(--${r.id})"><h3>${r.name}${tag}</h3><p class="big">${pct(q)}</p><p>of runs got through</p>${q.total ? `<dl>${bar('Whole job, one robot', secs(q.total), 100 * q.total / mt) + bar('Battery used', Math.round(q.energy) + ' Wh', 100 * q.energy / me)}</dl><p class="note">One way ${secs(q.time)}. ${q.trips === 1 ? '1 trip' : q.trips + ' trips'}, load ${r.load} kg.</p>` : ''}<p>${t}</p></article>`;
  }).join('');
}
// ---- Live deployment --------------------------------------------------------
const liveOpts = () => { const S = SITES[st.site]; return { start: st.start || S.start, goal: st.goal || S.goal, surface: st.surface, weather: st.weather, err: st.err / 100 }; };
function liveRun() { L.sim = Live.deploy(site, { ...L.o, seed: L.seed, talk: L.talk, extra: L.extra }, L.pre); }
function liveOpen() {
  const o = { ...liveOpts(), team: Live.team(out) }; if (!o.team.length || !draw3) { $('msg').textContent = 'No robot is a safe choice here, so there is no team to deploy.'; return; }
  L = { o, seed: 1 + Math.floor(Math.random() * 1e6), talk: $('talk').checked, extra: [], pre: Live.prepare(site, o) }; liveRun(); $('set').hidden = true; $('live').hidden = false; $('stage').classList.add('on'); buttons(); draw3(); $('stage').scrollIntoView({ behavior: 'smooth' });
  $('avg').textContent = ''; setTimeout(() => { // the same comparison over many layouts, because one run proves little
    if (!L) return; const m = [0, 0], h = [0, 0], n = AVG * o.team.length; for (let k = 1; k <= AVG; k++) [true, false].forEach((talk, j) => { const s = Live.deploy(site, { ...o, seed: k, talk }, L.pre).sum; m[j] += s.arrive; h[j] += s.hit; });
    $('avg').textContent = `Over ${AVG} random rubble layouts, ${Math.round(100 * m[0] / n)}% of robots arrive when they talk and ${Math.round(100 * m[1] / n)}% when they don't. Nasty surprises per deployment: ${(h[0] / AVG).toFixed(1)} against ${(h[1] / AVG).toFixed(1)}.`;
  }, 400);
}
function liveClose() { L = null; $('set').hidden = false; $('live').hidden = true; $('stage').classList.remove('on'); buttons(); draw3(true); $('go').focus(); }
function buttons() { for (const i of ['ps', 'pg']) $(i).hidden = !!L; $('shake').hidden = !L; $('dep').hidden = !!L; }
function tell(e) { // one line of the log
  const s = L.sim, b = s.bots[e.b], p = s.patches[e.p], say = p && Live.KINDS[p.kind].say, N = p ? `rubble ${p.id + 1}` : '';
  if (e.what === 'arrive') return `${b.name} reached the target after ${secs(e.t)}.`;
  if (e.what === 'stuck') return p ? `${b.name} is stuck on ${N}.` : `${b.name} is out: ${WHY[e.why]}.`;
  if (e.what === 'blocked') return `${b.name} stops. It knows of no safe way on.`;
  if (e.what === 'resume') return `${b.name} hears about ${N} and finds a new way on.`;
  if (e.what === 'avoid') return `${b.name} was warned and goes round ${N}.`;
  if (e.what === 'cross') return `${b.name} was warned about ${N}, but can cross it.`;
  const told = names([...new Set(s.talks.filter(t => t.p === e.p && t.a === e.b && t.t <= e.t + 1).map(t => s.bots[t.b].name))]);
  const kinds = [...new Set(s.bots.filter(q => !q.fly).map(q => q.id))].map(Live.spec), yes = kinds.filter(r => Live.fits(p, r, L.pre.mu)), no = kinds.filter(r => !yes.includes(r));
  const fit = p.kind === 'firm' ? '' : !no.length ? ' Every ground robot here can cross it.' : !yes.length ? ' No ground robot here can cross it.' : ` ${names(yes.map(r => r.name))} can cross it, ${names(no.map(low))} can't.`;
  return `${b.name} ${e.how === 'felt' ? 'drove onto' : e.how === 'saw' ? 'spotted from the air' : 'stopped short of'} ${N}: it ${say}.${fit}${told ? ` Told ${told}.` : ''}`.replace('drove onto', Live.spec(b.id).id === 'leg' ? 'stepped onto' : 'drove onto');
}
let logged = -1;
function liveLog(t) { // called as time passes
  const s = L.sim, ev = s.events.filter(e => e.t <= t), done = t >= s.end; if (ev.length + (done ? 1000 : 0) === logged) return; logged = ev.length + (done ? 1000 : 0);
  $('log').innerHTML = ev.map(e => { const p = s.patches[e.p], c = e.what === 'find' ? TINT[p.kind] : { stuck: 0xb3140c, blocked: 0xb3140c, arrive: 0x1e7a3c }[e.what]; return `<li style="--k:${c === undefined ? 'var(--line)' : '#' + c.toString(16).padStart(6, '0')}"><span>${secs(e.t)}</span>${esc(tell(e))}</li>`; }).reverse().join('');
  const got = ev.filter(e => e.what === 'arrive').length, out2 = ev.filter(e => e.what === 'stuck' || e.what === 'blocked').length, un = s.patches.filter(p => p.found > t).length, n = s.bots.length;
  $('lsay').textContent = `${got} of ${n} arrived` + (out2 ? `, ${out2} stopped` : '') + (done ? `. ${un ? `${un} of ${s.patches.length} odd rubble spots were never found.` : 'Every odd rubble spot was found.'}` : '');
}
$('dep').onclick = liveOpen; $('back').onclick = liveClose;
$('fresh').onclick = () => { L.seed = 1 + Math.floor(Math.random() * 1e6); L.extra = []; liveRun(); draw3(); };
$('talk').onchange = () => { L.talk = $('talk').checked; liveRun(); draw3(); };

function fields() {
  $('sites').innerHTML = Object.entries(SITES).map(([k, s]) => `<button type="button" id="site-${k}" data-k="${k}" aria-pressed="${k === st.site}">${esc(s.name)}</button>`).join('');
  $('snote').textContent = SITES[st.site].note; $('mission').value = st.mission; $('surface').value = st.surface; $('weather').value = st.weather; $('people').value = st.people; $('view3').value = st.view; $('err').value = st.err; $('errv').textContent = st.err + '%';
}
function specs() {
  $('spech').innerHTML = '<th scope="col" class="name">Limit</th>' + ROBOTS.map(r => `<th scope="col">${r.name}</th>`).join('');
  $('spec').innerHTML = SPEC.map(([k, l, m, a, b]) => `<tr><th scope="row" class="name">${l}</th>${ROBOTS.map(r => `<td>${r[k] === undefined || r.fly && ['step', 'gap', 'slope'].includes(k) ? '<span class="note">none</span>' : `<input type="number" id="${r.id}-${k}" data-r="${r.id}" data-k="${k}" min="${a}" max="${b}" step="any" value="${+(r[k] * m).toFixed(2)}" aria-label="${r.name}: ${l}">`}</td>`).join('')}</tr>`).join('');
}
$('mission').innerHTML = Object.entries(MISSIONS).map(([k, m]) => `<option value="${k}">${m.name}</option>`).join('');
$('weather').innerHTML = Object.entries(E.WEATHER).map(([k, w]) => `<option value="${k}">${w.name}</option>`).join('');
$('people').addEventListener('input', e => { const v = Math.round(+e.target.value); if (v >= 1 && v <= 500) { st.people = v; compute(); } });
$('people').addEventListener('change', e => { e.target.value = st.people; });
$('view3').addEventListener('change', e => { st.view = e.target.value; if (draw3) draw3(); });
$('set').addEventListener('submit', e => e.preventDefault());
$('sites').addEventListener('click', e => { const k = e.target.dataset.k; if (!k) return; $('cal').hidden = true; st.site = k; st.start = st.goal = null; fields(); $('site-' + k).focus(); compute(true); });
for (const i of ['mission', 'surface', 'weather']) $(i).addEventListener('change', e => { st[i] = e.target.value; compute(); });
$('err').addEventListener('input', e => { st.err = +e.target.value; $('errv').textContent = st.err + '%'; compute(); });
$('spec').addEventListener('change', e => {
  const { r, k } = e.target.dataset, s = SPEC.find(x => x[0] === k), o = ROBOTS.find(x => x.id === r); let v = parseFloat(e.target.value);
  if (!isFinite(v)) v = o[k] * s[2]; v = Math.max(s[3], Math.min(s[4], v)); e.target.value = +v.toFixed(2); o[k] = v / s[2];
  st.spec = JSON.parse(JSON.stringify(ROBOTS)); compute();
});
$('reset').addEventListener('click', () => { ROBOTS.forEach((r, n) => Object.assign(r, EXAMPLES[n])); st.spec = null; specs(); compute(); });

// ---- Your own site: video (on this computer only) or site file --------------
const map = $('map'), say = t => { $('upn').textContent = t; }; let pts = [];
say(local ? 'Film slowly all the way around, twice, at two heights. Keep some flat ground in view.' : 'Turning a video into a site needs the scanner app on a Mac. It saves a site file that you can open here.');
$('upv').hidden = !local; $('upv').onclick = () => $('fv').click(); $('upf').onclick = () => $('ff').click();
function openSite(text) { raw = Scan.read(JSON.parse(text)); rawText = text; pts = []; $('len').value = ''; $('cal').hidden = false; calib(); $('cal').scrollIntoView({ behavior: 'smooth' }); say('Your site is ready. Now set its real size.'); }
$('ff').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { if (f.size > 2e7) throw new Error('This file is too large to be a site file.'); openSite(await f.text()); } catch (x) { say(x instanceof SyntaxError ? 'This is not a site file made by the scanner.' : x.message); } };
$('upe').onclick = async () => { try { const r = await fetch('example.json'); if (!r.ok) throw 0; openSite(await r.text()); } catch { say('The example could not be loaded.'); } };
$('fv').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('upv').disabled = true; $('prog').hidden = false; $('prog').value = 0; say('Sending the video to the scanner on this Mac');
  try {
    const r = await fetch('/scan', { method: 'POST', headers: { 'X-Scan-Key': key, 'X-Name': encodeURIComponent(f.name) }, body: f }); if (!r.ok) throw new Error((await r.json()).error);
    for (;;) { await new Promise(t => setTimeout(t, 1000)); const s = await (await fetch('/scan/status')).json(); $('prog').value = s.frac; say(s.text + ', ' + Math.round(s.frac * 100) + '%'); if (s.error) throw new Error(s.error); if (s.ready) break; if (!s.busy) throw new Error('The scan stopped.'); }
    openSite(await (await fetch('/scan/site')).text());
  } catch (x) { say(x instanceof TypeError ? 'The scanner app is not answering. Check that it is still running.' : x.message); }
  $('upv').disabled = false; $('prog').hidden = true;
};
$('save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rawText], { type: 'application/json' })); a.download = raw.name.replace(/[^\w-]+/g, '-') + '.site.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); };
function calib() { // the site from above, lit from one side so shapes show
  const { w, h, z, col, flags, cell } = raw, x = map.getContext('2d'), im = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) { const l = i % w ? z[i - 1] : z[i], u = i >= w ? z[i - w] : z[i], k = Math.max(0.35, Math.min(1.5, 1 + ((z[i] - l) + (z[i] - u)) / cell * 0.25)); for (let c = 0; c < 3; c++) im.data[i * 4 + c] = flags[i] === 2 ? 0 : flags[i] === 1 ? [43, 64, 97][c] : col[i * 3 + c] * k; im.data[i * 4 + 3] = flags[i] === 2 ? 0 : 255; }
  const t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').putImageData(im, 0, 0); map.width = w * 3; map.height = h * 3; x.imageSmoothingEnabled = true; x.drawImage(t, 0, 0, w * 3, h * 3);
  x.strokeStyle = x.fillStyle = '#ff3d00'; x.lineWidth = 4; if (pts.length === 2) { x.beginPath(); x.moveTo(pts[0][0] * 3, pts[0][1] * 3); x.lineTo(pts[1][0] * 3, pts[1][1] * 3); x.stroke(); }
  for (const p of pts) { x.beginPath(); x.arc(p[0] * 3, p[1] * 3, 8, 0, 7); x.fill(); x.lineWidth = 2; x.strokeStyle = '#fff'; x.stroke(); }
  const L = parseFloat($('len').value), d = pts.length === 2 ? Scan.span(raw, pts[0], pts[1]) : 0, ok = d > 0 && L > 0, k = ok ? L / d * $('mag').value : 0, W = w * cell * k, H = h * cell * k; $('use').disabled = !ok; $('use').dataset.k = k;
  $('cals').textContent = pts.length < 1 ? 'Tap the first point on the picture.' : pts.length < 2 ? 'Tap the second point.' : !ok ? 'Now type the real length.' : `The site becomes ${W.toFixed(1)} m by ${H.toFixed(1)} m.` + (Math.max(W, H) < 5 ? ' That is small for robots about 1 m long. Try using it as a small model.' : W > 24 || H > 16 ? ' Only the middle 24 m by 16 m will be used.' : '');
}
map.addEventListener('click', e => { const b = map.getBoundingClientRect(); if (pts.length === 2) pts = []; pts.push([(e.clientX - b.left) / b.width * raw.w, (e.clientY - b.top) / b.height * raw.h]); calib(); });
$('len').addEventListener('input', () => calib()); $('mag').addEventListener('change', () => calib());
$('use').onclick = () => {
  const s = Scan.fit(raw, +$('use').dataset.k), g = Scan.ends(s); SITES.scan = { name: raw.name, note: 'Your scan, seen from above.' + (raw.removed ? ` ${raw.removed} loose piece${raw.removed > 1 ? 's' : ''} floating in the air ${raw.removed > 1 ? 'were' : 'was'} removed as a scan error.` : '') + ($('mag').value > 1 ? ` Shown ${$('mag').value} times its real size.` : ''), start: g.start, goal: g.goal, make: () => s };
  st.site = 'scan'; st.start = st.goal = null; fields(); $('cal').hidden = true; compute(true); say('Your site is in use. Move the start and target if you like.'); $('stage').scrollIntoView({ behavior: 'smooth' });
};

// ---- 3D view ---------------------------------------------------------------
function start3D() {
  const T = THREE, box = $('view'), ren = new T.WebGLRenderer({ antialias: true }); ren.setPixelRatio(Math.min(2, devicePixelRatio)); ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap; ren.shadowMap.autoUpdate = false;
  const cv = ren.domElement; cv.tabIndex = 0; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', '3D view of the site with each robot’s route. Arrow keys turn the view.'); box.prepend(cv);
  const sc = new T.Scene(); sc.background = new T.Color(0xb9c4c9); sc.fog = new T.Fog(0xb9c4c9, 34, 75);
  const cam = new T.PerspectiveCamera(40, 1, 0.1, 200), look = new T.Vector3(0, 0, 0.5); let az = 0.45, el = 0.78, far = 26;
  sc.add(new T.HemisphereLight(0xdfe9ef, 0x6f6255, 0.75)); const sun = new T.DirectionalLight(0xfff1dc, 0.95); sun.position.set(-14, 17, -9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 50 }); sc.add(sun);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = null, base = null, mask = '', trails = [], beams = [], ground, world = new T.Group(), runs = new T.Group(), bots = [], tags = [], clock = 0, last = 0, playing = !calm, pick = null, need = true; sc.add(world, runs);
  const wx = i => (i % NX + 0.5) * C - 12, wz = i => (((i / NX) | 0) + 0.5) * C - 8;
  const wipe = g => { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); g.clear(); };
  const mat = (c, x) => new T.MeshLambertMaterial(Object.assign({ color: c }, x));
  const part = (g, w, h, d, c, x, y, z) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); g.add(m); return m; };

  function terrain() {
    wipe(world); const n = NX * NY, p = new Float32Array(n * 3), col = new Float32Array(n * 3), ix = [], c = new T.Color();
    for (let i = 0; i < n; i++) {
      const h = site.h[i], w = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1; p[i * 3] = wx(i); p[i * 3 + 1] = h; p[i * 3 + 2] = wz(i);
      if (site.unseen[i]) c.setRGB(0.17, 0.25, 0.38); else if (site.col) c.setRGB(site.col[i * 3] / 255, site.col[i * 3 + 1] / 255, site.col[i * 3 + 2] / 255); else { const k = 0.55 + Math.min(0.1, Math.max(-0.3, h * 0.08)) + w * 0.08; c.setRGB(k, k * 0.95, k * 0.88); if (h > 0.1 && h < 1.3 && w > 0.95) c.setRGB(0.6, 0.31, 0.22); }
      col.set([c.r, c.g, c.b], i * 3);
    }
    for (let y = 0; y < NY - 1; y++) for (let x = 0; x < NX - 1; x++) { const a = E.at(x, y), b = a + 1, d = a + NX, e = d + 1; if (site.off && (site.off[a] || site.off[b] || site.off[d] || site.off[e])) continue; ix.push(a, d, b, b, d, e); }
    let g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setIndex(ix); g = g.toNonIndexed(); g.computeVertexNormals(); // hard facets, like broken concrete
    ground = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })); ground.castShadow = ground.receiveShadow = true; world.add(ground);
    if (!site.off) part(world, 23.8, 1.2, 15.8, 0x8d8379, 0, -1.55, 0);
    for (const s of site.slabs) { const m = part(world, s.w, s.t, s.d, 0xd9d2c8, s.x - 12, s.z + s.t / 2, s.y - 8); m.material.transparent = true; m.material.opacity = 0.62; m.castShadow = true; }
    base = { p: g.attributes.position.array.slice(), c: g.attributes.color.array.slice() }; mask = ''; ren.shadowMap.needsUpdate = true;
  }
  function body(r) { // simple models at true size
    const g = new T.Group(), c = HEX[r.id], dark = 0x201d1a, L = r.len, W = r.wid, H = r.hgt; g.userData.legs = [];
    if (r.id === 'wheel') { part(g, L * 0.9, H * 0.45, W * 0.6, c, 0, H * 0.6, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) { const m = new T.Mesh(new T.CylinderGeometry(H * 0.36, H * 0.36, W * 0.18, 14), mat(dark)); m.rotation.x = Math.PI / 2; m.position.set(x * L * 0.31, H * 0.36, z * W * 0.41); g.add(m); } part(g, 0.1, H * 0.17, 0.2, 0xffffff, L * 0.36, H * 0.9, 0); }
    else if (r.fly) { part(g, L * 0.4, H * 0.5, W * 0.35, c, 0, 0, 0); if (r.load > 3) part(g, 0.4, 0.3, 0.4, 0xd8c39a, 0, -H * 0.6, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) { part(g, L * 0.42, 0.04, 0.05, dark, x * L * 0.2, H * 0.2, z * W * 0.2).rotation.y = -x * z * 0.78; const m = new T.Mesh(new T.CylinderGeometry(L * 0.24, L * 0.24, 0.03, 18), mat(0xffffff, { transparent: true, opacity: 0.75 })); m.position.set(x * L * 0.36, H * 0.32, z * W * 0.36); g.add(m); } if (r.load <= 3) g.scale.setScalar(1.5); }
    else if (r.id === 'wleg') { part(g, L * 0.8, H * 0.28, W * 0.5, c, 0, H * 0.8, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) { part(g, 0.08, H * 0.5, 0.08, dark, x * L * 0.33, H * 0.45, z * W * 0.35); const m = new T.Mesh(new T.CylinderGeometry(H * 0.2, H * 0.2, 0.1, 14), mat(dark)); m.rotation.x = Math.PI / 2; m.position.set(x * L * 0.33, H * 0.2, z * W * 0.42); g.add(m); } }
    else if (r.id === 'tleg') { part(g, L * 0.7, H * 0.35, W * 0.5, c, 0, H * 0.75, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) { part(g, L * 0.5, H * 0.28, W * 0.18, dark, x * L * 0.36, H * 0.3, z * W * 0.42).rotation.z = x * 0.5; } }
    else if (r.id === 'track') { part(g, L * 0.8, H * 0.4, W * 0.55, c, 0, H * 0.5, 0); for (const z of [-1, 1]) { part(g, L * 0.95, H * 0.5, W * 0.2, dark, 0, H * 0.27, z * W * 0.4); const f = part(g, L * 0.45, H * 0.22, W * 0.1, dark, L * 0.55, H * 0.42, z * W * 0.53); f.rotation.z = 0.5; } part(g, 0.1, H * 0.3, 0.1, 0xffffff, L * 0.15, H * 0.85, 0); }
    else { part(g, L * 0.8, H * 0.26, W * 0.55, c, 0, H * 0.82, 0); part(g, L * 0.2, H * 0.2, W * 0.4, 0xffffff, L * 0.48, H * 0.86, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) { const m = part(g, 0.09, H * 0.75, 0.09, dark, x * L * 0.32, H * 0.38, z * W * 0.36); m.userData.k = x * z; g.userData.legs.push(m); } }
    return g;
  }
  function label(t, pos, bad) { const d = document.createElement('span'); d.className = 'tag' + (bad ? ' bad' : ''); d.textContent = t; box.append(d); tags.push({ d, pos }); }
  function pin(i, c, h) { const m = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, h, 8), mat(c)), b = new T.Mesh(new T.SphereGeometry(0.2, 14, 10), mat(c)), y = site.h[i]; m.position.set(wx(i), y + h / 2, wz(i)); b.position.set(wx(i), y + h, wz(i)); runs.add(m, b); return new T.Vector3(wx(i), y + h + 0.35, wz(i)); }
  // Rubble that has moved changes shape; rubble a robot has reported gets a colour.
  function patches(t) {
    const P = L ? L.sim.patches : [], open = P.filter(p => (p.kind === 'weak' || p.kind === 'shift') && p.open <= t), hit = P.filter(p => p.found <= t), m = open.map(p => p.id + ',' + p.i).join() + '|' + hit.map(p => p.id).join(); if (m === mask) return; mask = m;
    const a = ground.geometry.attributes, p = a.position.array, c = a.color.array, k = new T.Color(); p.set(base.p); c.set(base.c);
    for (const q of P) { const o = open.includes(q), f = hit.includes(q); if (!o && !f) continue; k.set(TINT[q.kind]); for (let i = 0; i < p.length; i += 3) { const d = Math.hypot(base.p[i] - wx(q.i), base.p[i + 2] - wz(q.i)); if (d > q.rad + 0.12) continue; if (o) p[i + 1] += (q.kind === 'weak' ? -q.d : q.d) * (0.8 + 0.4 * (Math.abs(Math.sin(i * 0.7 + base.p[i] * 9)))); if (f) { c[i] = c[i] * 0.3 + k.r * 0.7; c[i + 1] = c[i + 1] * 0.3 + k.g * 0.7; c[i + 2] = c[i + 2] * 0.3 + k.b * 0.7; } } }
    a.position.needsUpdate = a.color.needsUpdate = true; ground.geometry.computeVertexNormals(); ren.shadowMap.needsUpdate = true;
    tags.forEach(g => { if (g.p !== undefined) g.d.hidden = !(P[g.p].found <= t); });
  }
  function scene() { // the live deployment
    const s = L.sim; trails = []; beams = []; logged = -1; mask = '-';
    s.bots.forEach((b, n) => {
      const r = Live.spec(b.id), q = out.res.find(z => z.id === b.id), off = (n - (s.bots.length - 1) / 2) * 0.2, pts = b.keys.map((k, j) => {
        if (b.fly) return new T.Vector3(wx(k.i), j === 0 || (j === b.keys.length - 1 && b.state !== 'go') ? site.h[k.i] + 0.35 : q.alt, wz(k.i) + off);
        let y = Math.max(q.a.g[k.i], Math.min(q.a.sm[k.i], q.a.g[k.i] + 0.15)); for (const p of s.patches) if ((p.kind === 'weak' || p.kind === 'shift') && k.t >= p.open && Math.hypot(wx(k.i) - wx(p.i), wz(k.i) - wz(p.i)) <= p.rad + 0.1) y += p.kind === 'weak' ? -p.d : p.d; return new T.Vector3(wx(k.i), y, wz(k.i) + off); });
      const g = body(r); runs.add(g); const o = { g, fly: b.fly, pts, at: b.keys.map(k => k.t), end: b.end }; bots.push(o);
      const m = new T.Points(new T.BufferGeometry().setFromPoints(pts.map(v => v.clone().setY(v.y + 0.12))), new T.PointsMaterial({ color: HEX[b.id], size: 0.17 })); m.frustumCulled = false; runs.add(m); trails.push(m);
      label(b.name, g.position, false); tags[tags.length - 1].up = 0.9; tags[tags.length - 1].d.style.background = '#' + HEX[b.id].toString(16).padStart(6, '0');
    });
    s.patches.forEach(p => { label(`${p.id + 1} ${Live.KINDS[p.kind].name}`, new T.Vector3(wx(p.i), site.h[p.i] + 0.5, wz(p.i))); const g = tags[tags.length - 1]; g.p = p.id; g.d.hidden = true; g.d.style.background = '#' + TINT[p.kind].toString(16).padStart(6, '0'); });
    for (let k = 0; k < 10; k++) { const m = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 1, 6), new T.MeshBasicMaterial({ color: 0xff6a2b })); m.visible = false; runs.add(m); beams.push(m); }
  }
  const A = new T.Vector3(), B = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
  function live(t) {
    patches(t); liveLog(t); trails.forEach((m, n) => { let k = 0; const a = bots[n].at; while (k < a.length && a[k] <= t) k++; m.geometry.setDrawRange(0, k); });
    const now = L.sim.talks.filter(q => q.t <= t && q.t > t - 3), pairs = [...new Set(now.map(q => q.a * 99 + q.b))]; // a line between robots while they pass news on
    beams.forEach((m, k) => { m.visible = k < pairs.length; if (!m.visible) return; A.copy(bots[(pairs[k] / 99) | 0].g.position); B.copy(bots[pairs[k] % 99].g.position); A.y += 0.6; B.y += 0.6; const d = Math.max(0.01, A.distanceTo(B)); m.position.lerpVectors(A, B, 0.5); m.scale.set(1, d, 1); m.quaternion.setFromUnitVectors(UP, B.sub(A).divideScalar(d)); });
  }
  function routes(keep) {
    wipe(runs); tags.forEach(t => t.d.remove()); tags = []; bots = []; $('go').textContent = L ? 'Deploy again' : 'Replay';
    const S = SITES[st.site], cell = q => E.at(Math.min(NX - 1, (q[0] / C) | 0), Math.min(NY - 1, (q[1] / C) | 0));
    label('Start', pin(cell(st.start || S.start), 0x1b1816, 1.6)); label('Target', pin(cell(st.goal || S.goal), 0xff6a2b, 2));
    if (L) { scene(); sky(); clock = keep === undefined ? (calm ? 1e9 : 0) : keep; playing = !calm; need = true; return; }
    const seen = []; out.res.forEach((q, n) => {
      if (st.view === 'team' && out.best && q !== out.best && q !== out.partner) return;
      const r = ROBOTS[n], pts = [], at = [0], off = (n - 3) * 0.1; let t = 0;
      q.path.forEach((i, k) => { pts.push(q.fly ? new T.Vector3(wx(i), k === 0 || (k === q.path.length - 1 && !q.blocked) ? site.h[i] + 0.4 : q.alt + n * 0.12, wz(i) + off) : new T.Vector3(wx(i), Math.max(q.a.g[i], Math.min(q.a.sm[i], q.a.g[i] + 0.15)), wz(i) + off)); if (k) { t += pts[k].distanceTo(pts[k - 1]) / r.speed; at.push(t); } });
      if (pts.length > 1) { const f = q.fly ? pts : pts.filter((_, k) => k % 2 === 0 || k === pts.length - 1).map(v => v.clone().setY(v.y + 0.1)); const line = f.length > 1 && new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(f), f.length * 4, 0.055, 6), new T.MeshBasicMaterial({ color: HEX[r.id] })); if (line) runs.add(line); }
      const g = body(r); runs.add(g); const k = q.blocked ? 1 : q.time / Math.max(0.01, t); bots.push({ g, fly: q.fly, pts, at: at.map(v => v * k), end: t * k });
      const s = q.stuck[0]; if (s && s.n > TRIALS * 0.05) { const near = seen.find(z => z.why === s.why && Math.hypot(wx(z.i) - wx(s.i), wz(z.i) - wz(s.i)) < 2.5); if (near) near.who.push(r.name); else seen.push({ i: s.i, why: s.why, who: [r.name] }); }
    });
    seen.forEach((z, n) => label(`${z.who.length > 2 ? z.who.length + ' robots' : z.who.join(', ')}: ${WHY[z.why]}`, pin(z.i, 0xb3140c, 1 + n * 0.75), true));
    sky(); clock = calm ? 1e9 : 0; playing = !calm; need = true;
    if (shown !== site) { shown = site; let a = NX, b = 0, c = NY, d = 0; for (let i = 0; i < NX * NY; i++) if (!site.off || !site.off[i]) { const x = i % NX, y = (i / NX) | 0; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } far = Math.max(8, Math.min(26, Math.max(b - a, (d - c) * 1.4) * C * 1.1)); }
  }
  function place(b, t) {
    const n = b.pts.length; if (n < 2) { if (n) b.g.position.copy(b.pts[0]); return; }
    let k = 1; while (k < n - 1 && b.at[k] < t) k++;
    const f = Math.min(1, Math.max(0, (t - b.at[k - 1]) / Math.max(1e-6, b.at[k] - b.at[k - 1]))); b.g.position.lerpVectors(b.pts[k - 1], b.pts[k], f);
    const u = b.pts[Math.max(0, k - 3)], v = b.pts[Math.min(n - 1, k + 2)], dx = v.x - u.x, dz = v.z - u.z; b.g.rotation.order = 'YZX'; b.g.rotation.y = Math.atan2(-dz, dx); b.g.rotation.z = b.fly ? -0.12 : Math.atan2(v.y - u.y, Math.hypot(dx, dz));
    const go = t < b.end; b.g.userData.legs.forEach(l => { l.rotation.z = go ? Math.sin(t * 9) * 0.35 * l.userData.k : 0; });
  }
  let drops = null, haze = 1; // weather you can see
  function sky() {
    const k = st.weather, c = { clear: 0xb9c4c9, wind: 0xb3bcc4, rain: 0x8d989f, smoke: 0x9b9288, snow: 0xdfe5e8 }[k]; sc.background.set(c); sc.fog.color.set(c); haze = { smoke: 0.12, snow: 0.5, rain: 0.55 }[k] || 1; sun.intensity = k === 'clear' || k === 'wind' ? 0.95 : 0.45;
    if (drops) { sc.remove(drops); drops.geometry.dispose(); drops.material.dispose(); drops = null; } if (k === 'clear' || k === 'smoke') return;
    const n = k === 'snow' ? 900 : k === 'rain' ? 700 : 130, p = new Float32Array(n * 6), L = k === 'rain' ? [0.05, -0.6] : k === 'snow' ? [0.05, -0.05] : [1.3, 0];
    for (let i = 0; i < n; i++) { const x = Math.random() * 26 - 13, y = Math.random() * 9, z = Math.random() * 18 - 9; p.set([x, y, z, x + L[0], y + L[1], z], i * 6); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); drops = new T.LineSegments(g, new T.LineBasicMaterial({ color: k === 'rain' ? 0xdcebf5 : 0xffffff, transparent: true, opacity: 0.6 })); drops.frustumCulled = false; drops.userData.v = k === 'rain' ? [1, -14] : k === 'snow' ? [1.5, -1.6] : [16, 0]; sc.add(drops);
  }
  function fall(dt) { if (!drops) return; const a = drops.geometry.attributes.position, p = a.array, [u, w] = drops.userData.v; for (let i = 0; i < p.length; i += 6) { let x = u * dt, y = w * dt; if (p[i] + x > 13) x -= 26; if (p[i + 1] + y < 0) y += 9; p[i] += x; p[i + 3] += x; p[i + 1] += y; p[i + 4] += y; } a.needsUpdate = true; }
  function size() { const w = box.clientWidth, h = box.clientHeight; ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); need = true; }
  const v = new T.Vector3();
  function frame(now) {
    requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) { fall(dt); clock += dt * 3; need = true; if (clock > Math.max(...bots.map(b => b.end)) + 0.5) playing = false; }
    if (!need) return; need = false; bots.forEach(b => place(b, clock)); if (L) live(clock);
    const d = far * Math.max(1, 1.45 / cam.aspect); cam.position.set(look.x + d * Math.cos(el) * Math.sin(az), look.y + d * Math.sin(el), look.z + d * Math.cos(el) * Math.cos(az)); cam.lookAt(look); sc.fog.near = d + 10; sc.fog.far = d + 50; if (haze < 1) { sc.fog.near = d * 0.55; sc.fog.far = d + 10 + 50 * haze; } ren.render(sc, cam);
    const W = box.clientWidth, H = box.clientHeight, used = [];
    for (const g of tags) { if (g.d.hidden) continue; v.copy(g.pos); if (g.up) v.y += g.up; v.project(cam); const w = g.d.offsetWidth; let x = Math.max(4, Math.min(W - w - 4, (v.x + 1) / 2 * W - w / 2)), y = Math.max(4, (1 - v.y) / 2 * H - 24); for (let k = 0; k < 6 && used.some(q => Math.abs(q[1] - y) < 25 && x < q[0] + q[2] && q[0] < x + w); k++) y = Math.max(4, y - 26); used.push([x, y, w]); g.d.style.transform = `translate(${x}px,${y}px)`; }
  }
  // turn, zoom, place points
  const ptr = new Map(); let moved = 0, gap = 0;
  const zoom = k => { far = Math.max(8, Math.min(42, far * k)); need = true; };
  const setPick = p => { pick = pick === p ? null : p; $('ps').setAttribute('aria-pressed', pick === 'start'); $('pg').setAttribute('aria-pressed', pick === 'goal'); $('shake').setAttribute('aria-pressed', pick === 'shift'); box.classList.toggle('pick', !!pick); $('msg').textContent = pick === 'shift' ? 'Tap the ground to make the rubble shift there' : pick ? `Tap the ground to place the ${pick === 'start' ? 'start' : 'target'}` : ''; };
  cv.addEventListener('pointerdown', e => { ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; gap = 0; try { cv.setPointerCapture(e.pointerId); } catch {} });
  cv.addEventListener('pointermove', e => {
    const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoom(gap / g); gap = g; return; }
    az -= dx * 0.007; el = Math.max(0.12, Math.min(1.55, el + dy * 0.006)); need = true;
  });
  cv.addEventListener('pointerup', e => {
    ptr.delete(e.pointerId); if (!pick || moved > 8) return; const b = cv.getBoundingClientRect(), rc = new T.Raycaster(); rc.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam);
    const h = rc.intersectObject(ground)[0]; if (!h) return;
    if (pick === 'shift') { if (clock >= L.sim.end) clock = 0; const x = Math.max(0, Math.min(NX - 1, ((h.point.x + 12) / C) | 0)), y = Math.max(0, Math.min(NY - 1, ((h.point.z + 8) / C) | 0)); L.extra.push({ i: E.at(x, y), t: clock }); setPick(pick); liveRun(); routes(clock); return; } st[pick] = [Math.max(0.3, Math.min(23.7, h.point.x + 12)), Math.max(0.3, Math.min(15.7, h.point.z + 8))]; setPick(pick); compute();
  });
  cv.addEventListener('pointercancel', e => ptr.delete(e.pointerId));
  cv.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(Math.exp(e.deltaY * 0.004)); }, { passive: false });
  cv.addEventListener('keydown', e => { const k = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key]; if (!k) return; e.preventDefault(); az += k[0]; el = Math.max(0.12, Math.min(1.55, el + k[1])); need = true; });
  $('zin').onclick = () => zoom(0.85); $('zout').onclick = () => zoom(1.18); $('ps').onclick = () => setPick('start'); $('pg').onclick = () => setPick('goal'); $('shake').onclick = () => setPick('shift');
  $('topv').onclick = () => { const up = el > 1.4; el = up ? 0.78 : 1.55; az = up ? 0.45 : 0; $('topv').textContent = up ? 'From above' : 'From the side'; need = true; };
  $('go').onclick = () => { clock = 0; playing = true; };
  const ro = new ResizeObserver(size); ro.observe(box); size();
  draw3 = fresh => { if (pick) setPick(pick); if (fresh) terrain(); routes(); }; terrain(); routes(); $('msg').textContent = ''; requestAnimationFrame(frame);
}

function boot(d) {
  if (d && d.st && SITES[d.st.site]) st = Object.assign(st, d.st);
  if (st.spec) st.spec.forEach((s, n) => Object.assign(ROBOTS[n], s));
  fields(); specs(); compute(true);
  try { start3D(); } catch (e) { console.error(e); $('bar').hidden = true; $('bar').style.display = 'none'; $('msg').textContent = 'The 3D view could not start in this browser. The results below still work.'; }
}
boot({});
}
