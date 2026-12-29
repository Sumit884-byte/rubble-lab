// The 3D world: loads the exported sites, draws tens of thousands of pieces quickly, and handles light, weather and air.
// Everything inside `root` uses the engine's scene axes; root itself is mirrored once so the picture is the right way round.
import * as THREE from 'three';
import { steep } from './steep.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
export const NX = 120, NY = 80, C = 0.2;
const { Vector3, Color } = THREE, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
export const at3 = (x, y, z) => new Vector3(x - 12, z, 8 - y); // engine metres to the 3D scene

// ---- files
let bytes = 0; export const progress = { on: () => {} };
async function get(url) { const r = await fetch(new URL(url, import.meta.url)); if (!r.ok) throw new Error(`Could not load ${url}. Check your connection and reload.`); return r; }
async function bin(url) { const r = await get(url), all = []; const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; all.push(value); bytes += value.length; progress.on(bytes); } const b = new Blob(all); if (new Uint8Array(await b.slice(0, 2).arrayBuffer())[0] !== 0x1f) return b.arrayBuffer(); return new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }
export async function pack(name) { const [j, b] = await Promise.all([get(`data/${name}.json`).then(r => r.json()), bin(`data/${name}.bin.gz?v=2`)]); return { ...j, buf: b }; }
export function geometry(m, buf) { // unpack one mesh: positions were stored as 16 bits inside the mesh's own box
  const q = new Uint16Array(buf, m.pos, m.n * 3), p = new Float32Array(m.n * 3); for (let i = 0; i < p.length; i++) { const k = i % 3; p[i] = m.min[k] + q[i] / 65535 * m.size[k]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, m.nor, m.n * 4), 4, true));
  if (m.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf, m.uv, m.n * 2), 2)); if (m.col) g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(buf, m.col, m.n * 4), 4, true));
  const big = m.n > 65535, T = big ? Uint32Array : Uint16Array, all = new T(m.subs.reduce((s, k) => s + k.count, 0)); let o = 0; m.subs.forEach((s, i) => { all.set(new T(buf, s.at, s.count), o); g.addGroup(o, s.count, i); o += s.count; }); g.setIndex(new THREE.BufferAttribute(all, 1)); g.computeBoundingSphere(); return g;
}

// ---- materials: scanned surfaces laid on from three sides, so nothing needs its own texture layout
export const U = { snow: { value: 0 }, wet: { value: 0 }, mist: { value: 170 }, time: { value: 0 } };
const loader = new THREE.TextureLoader(), texs = {}; let aniso = 4;
function tex(n, srgb) { if (texs[n]) return texs[n]; const t = texs[n] = loader.load(new URL(`tex/${n}.webp`, import.meta.url).href); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
const COMMON = `varying vec3 vP; varying vec3 vN; uniform float uSnow, uWet;`;
const VERT = `#include <fog_vertex>
 { vec4 tp = vec4(transformed, 1.); 
 #ifdef USE_INSTANCING
 tp = instanceMatrix * tp;
 #endif
 #ifdef OWN
 vP = transformed * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)); vN = objectNormal;
 #else
 vP = (modelMatrix * tp).xyz; vN = inverseTransformDirection(transformedNormal, viewMatrix);
 #endif
 }`;
const TOP = `float up = smoothstep(.62, .84, wN.y + (nz - .5) * .35), lying = up * uSnow; col = mix(col, vec3(.60, .63, .67) * (.82 + .3 * nz), lying); smo = mix(smo, .28, lying); shade = mix(shade, 1., lying * .6);
 float damp = uWet * smoothstep(.1, .7, wN.y), pool = damp * smoothstep(.93, .985, wN.y) * smoothstep(.50, .62, nz2); col *= 1. - .42 * max(damp, uWet * .55); smo = mix(smo, .62, damp); smo = mix(smo, .93, pool); wT = normalize(mix(wT, wN, max(pool * .95, lying * .72)));`;
const NOISE = `float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){return ns(p)*.55+ns(p*2.3+7.)*.3+ns(p*5.1+3.)*.15;}`;
const FOG = `#ifdef USE_FOG
 float fogFactor = 1. - exp(-vFogDepth / fogDensity); gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
 #endif`;
function patch(m, body, uni, own) { // body sets col, smo, met, shade, wT (surface direction in the world)
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uni, { uSnow: U.snow, uWet: U.wet }); if (own) s.vertexShader = '#define OWN\n' + s.vertexShader;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vP; varying vec3 vN; ${uni.tC0 ? 'attribute vec4 tint; varying vec4 vT;' : ''}`).replace('#include <fog_vertex>', VERT + (uni.tC0 ? '\nvT = tint;' : ''));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON} ${Object.keys(uni).map(k => `uniform ${k[0] === 't' ? 'sampler2D' : k[0] === 'c' ? 'vec3' : 'float'} ${k};`).join(' ')} ${uni.tC0 ? 'varying vec4 vT;' : ''} ${NOISE}`)
      .replace('#include <map_fragment>', `vec3 wN = normalize(vN), wT = wN, col = diffuseColor.rgb; float smo = .3, met = 0., shade = 1., nz = fb(vP.xz * 1.7), nz2 = fb(vP.xz * .45 + 11.);\n${body}\n${own ? '' : TOP}\ndiffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(1. - smo, .05, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = met;')
      .replace('#include <normal_fragment_maps>', own ? `normal = normalize(normal + (viewMatrix * vec4(wT - wN, 0.)).xyz);` : `normal = normalize((viewMatrix * vec4(wT, 0.)).xyz);`)
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= shade; reflectedLight.indirectSpecular *= shade * shade;`);
  }; m.customProgramCacheKey = () => body.length + (own ? 'o' : 'w') + Object.keys(uni).join(); return m;
}
const TRI = (own) => `vec3 bw = pow(abs(wN), vec3(5.)); bw /= dot(bw, vec3(1.)); vec3 q = vP * uK; vec2 ux = q.zy, uy = q.xz, uz = q.xy;
 vec3 cc = texture2D(tD, ux).rgb * bw.x + texture2D(tD, uy).rgb * bw.y + texture2D(tD, uz).rgb * bw.z; ${own ? 'col *= mix(vec3(1.), cc, .85);' : 'col *= cc;'}
 vec3 mm = texture2D(tM, ux).rgb * bw.x + texture2D(tM, uy).rgb * bw.y + texture2D(tM, uz).rgb * bw.z; smo = mm.g * uG; met = ${own ? 'uE' : 'mm.b * uE'}; shade = mix(${own ? '.6' : '.0'}, 1., mm.r);
 vec3 nx = texture2D(tN, ux).xyz * 2. - 1., ny = texture2D(tN, uy).xyz * 2. - 1., nq = texture2D(tN, uz).xyz * 2. - 1.; nx.xy *= uB; ny.xy *= uB; nq.xy *= uB;
 nx = vec3(nx.xy + wN.zy, abs(nx.z) * wN.x); ny = vec3(ny.xy + wN.xz, abs(ny.z) * wN.y); nq = vec3(nq.xy + wN.xy, abs(nq.z) * wN.z); wT = normalize(nx.zyx * bw.x + ny.xzy * bw.y + nq.xyz * bw.z);`;
THREE.ShaderChunk.fog_fragment = FOG;
const v = x => ({ value: x }), std = o => new THREE.MeshStandardMaterial(o);
const scan = (t, metres, bump, smooth, metal = 0, tint = 0xffffff) => patch(std({ color: tint }), TRI(false), { tD: v(tex(t + '_d', 1)), tN: v(tex(t + '_n')), tM: v(tex(t + '_m')), uK: v(1 / metres), uB: v(bump), uG: v(smooth), uE: v(metal) });
const lin = (r, g, b) => new Color().setRGB(r, g, b);
const paint = (r, g, b, smooth, metal = 0) => patch(std({ color: new Color().setRGB(r, g, b, THREE.SRGBColorSpace) }), TRI(true), { tD: v(tex('grime_d', 1)), tN: v(tex('grime_n')), tM: v(tex('grime_m')), uK: v(1.6), uB: v(.1), uG: v(smooth), uE: v(metal) }, true);
function layered() {
  const L = [['cracked_concrete', 3.2], ['concrete_debris', 1.7], ['dirt_floor', 2.1], ['brick_gravel', 1.6]], u = {}; L.forEach(([t, s], i) => { u['tC' + i] = v(tex(t + '_d', 1)); u['tN' + i] = v(tex(t + '_n')); if (i < 3) u['tM' + i] = v(tex(t + '_m')); u['uK' + i] = v(1 / s); });
  return patch(std({}), `vec3 W = vT.rgb; vec2 g = vP.xz; vec3 c0 = texture2D(tC0, g * uK0).rgb, n0 = texture2D(tN0, g * uK0).xyz, m0 = texture2D(tM0, g * uK0).rgb; 
   ${[1, 2, 3].map(i => `{ vec3 c = texture2D(tC${i}, g * uK${i}).rgb, n = texture2D(tN${i}, g * uK${i}).xyz, m = ${i < 3 ? `texture2D(tM${i}, g * uK${i}).rgb` : 'vec3(.85, .25, 0.)'}; float hi = dot(c, vec3(.5)) - dot(c0, vec3(.5)), k = smoothstep(.36, .64, W[${i - 1}] + hi * .5 * step(.02, W[${i - 1}])); c0 = mix(c0, c, k); n0 = mix(n0, n, k); m0 = mix(m0, m, k); }`).join('\n')}
   col *= c0; smo = m0.g * .55; shade = m0.r; vec3 t = n0 * 2. - 1.; t.xy *= 1.25; wT = normalize(vec3(t.x + wN.x, abs(t.z) * wN.y, t.y + wN.z));`, u);
}
let mats; export function materials() {
  if (mats) return mats; const e = (c, k) => std({ color: 0x111111, emissive: c, emissiveIntensity: k, roughness: .2 }); const M = mats = {
    Cast: scan('concrete_wall_006', 2.2, .8, .6), Fracture: scan('concrete_debris', .62, 1.7, .5), Rebar: scan('rusty_metal_02', .35, 1, .55, .25, new Color().setRGB(.42, .26, .17, THREE.SRGBColorSpace)), Brick: scan('broken_brick_wall', 1.7, 1.2, .5), Mortar: scan('concrete_layers', 1.8, 1.2, .5), Plaster: scan('damaged_plaster', 2.6, 1.2, .6), Ground: layered(),
    RYellow: paint(.86, .60, .05, .62), RBlack: paint(.12, .125, .13, .42), RRubber: paint(.10, .10, .105, .24), RAlu: paint(.72, .73, .75, .6, 1), RSteel: paint(.55, .56, .58, .68, 1), RWhite: paint(.85, .86, .87, .55), RGrey: paint(.42, .43, .44, .45), RLens: std({ color: 0x050608, roughness: .05 }), RCarbon: paint(.17, .175, .185, .6, .2), RCable: paint(.62, .12, .06, .4), RTint: paint(.93, .68, .08, .58), RLamp: e(0xfff2dc, 14), RLed: e(0x2bff66, 5)
  }; return M;
}
export const tinted = c => { const m = paint(1, 1, 1, .58); m.color.copy(c); return m; };
function prop(n) { return mats[n] ??= std({ map: tex(n + '_d', 1), normalMap: tex(n + '_n'), roughness: .75, side: n === 'P_covered_car' ? THREE.FrontSide : THREE.DoubleSide }); }
const mat = n => n.startsWith('P_') ? prop(n) : mats[n] || mats.Cast;

// the sun uses two shadow maps: one for the ruins, drawn once, and one for the robots, drawn every frame
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*;)/, `$1
 #if ( UNROLLED_LOOP_INDEX == 0 ) && ( NUM_DIR_LIGHT_SHADOWS > 1 )
 directLight.color *= receiveShadow ? getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
 #endif`);

const SKY = { rain: [1500, 7000, 11.9, 90], snow: [4000, 12000, 12.9, 85], wind: [30000, 11000, 13.5, 75], smoke: [9000, 6000, 12.4, 28], clear: [52000, 12000, 14, 170] };
const TONE = { rain: 0xc4cad1, snow: 0xe4e9f0, wind: 0xd9c4a4, smoke: 0x8d8a87, clear: 0xd5dce4 };
export class World {
  constructor(canvas) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }); const g = this.gl; g.toneMapping = THREE.ACESFilmicToneMapping; g.shadowMap.enabled = true; g.shadowMap.type = THREE.PCFSoftShadowMap; aniso = Math.min(8, g.capabilities.getMaxAnisotropy());
    this.scene = new THREE.Scene(); this.root = new THREE.Group(); this.root.scale.z = -1; this.scene.add(this.root); this.cam = new THREE.PerspectiveCamera(42, 1, .06, 420); this.site = new THREE.Group(); this.root.add(this.site); this.scene.fog = new THREE.FogExp2(0xffffff, 170); this.detail = 1; this.weather = 'clear';
    const dir = new Vector3(0, 0, 1).applyEuler(new THREE.Euler(31 * Math.PI / 180, 128 * Math.PI / 180, 0, 'YXZ')); this.toSun = new Vector3(-dir.x, -dir.y, dir.z); // mirrored
    const light = (half, size, k) => { const l = new THREE.DirectionalLight(0xfff0dc, k); l.castShadow = true; const s = l.shadow; s.mapSize.set(size, size); s.camera.left = s.camera.bottom = -half; s.camera.right = s.camera.top = half; s.camera.near = 5; s.camera.far = 130; s.radius = 1.6; s.normalBias = .02; s.bias = -.0004; s.autoUpdate = false; l.position.copy(this.toSun).multiplyScalar(65); this.scene.add(l, l.target); return l; };
    this.sun = light(34, Math.min(4096, g.capabilities.maxTextureSize), 8); this.sun2 = light(15.5, 2048, 0); this.sun2.shadow.autoUpdate = true; this.casters = new THREE.Group(); this.casters.visible = false; this.root.add(this.casters); this.eye = new Vector3(1e9); this.air(); canvas.addEventListener('webglcontextrestored', () => setTimeout(() => { this.bake(); this.eye.x = 1e9; }, 50));
  }
  async open() {
    materials(); const pm = new THREE.PMREMGenerator(this.gl), [kit, hdr] = await Promise.all([pack('kit'), new HDRLoader().setDataType(THREE.FloatType).loadAsync(new URL('tex/sky.hdr', import.meta.url).href)]);
    const d = hdr.image.data, w = hdr.image.width, h = hdr.image.height, ch = d.length / (w * h); let s = 0, n = 0; for (let y = 0; y < h / 2; y++) { const el = Math.sin((.5 - (y + .5) / h) * Math.PI), a = Math.cos((.5 - (y + .5) / h) * Math.PI) * el; for (let x = 0; x < w; x += 4) { const i = (y * w + x) * ch; s += a * (d[i] * .21 + d[i + 1] * .72 + d[i + 2] * .07); n += a; } } this.mean = s / n;
    hdr.mapping = THREE.EquirectangularReflectionMapping; this.scene.environment = pm.fromEquirectangular(hdr).texture; this.scene.background = hdr; this.scene.environmentRotation.y = this.scene.backgroundRotation.y = 330 * Math.PI / 180 + Math.PI; 
    this.kit = kit.pieces.map(p => { const f = m => ({ geo: geometry(m, kit.buf), mats: m.subs.map(s => mat(s.mat)) }); return { name: p.name, size: p.size, near: f(p.near), far: f(p.far) }; }); this.sky('clear');
  }
  // ---- sites
  files = {}; async build(s, model) { // s: the site as the engine sees it
    const id = s.id; const stamp = this.stamp = {}; let P = null; if (!s.scan) { P = this.files[id] ??= pack(id); P = await P; } if (this.stamp !== stamp) return false; this.clear(); this.data = s; this.h = Float32Array.from(s.h, v => v / 1000); this.off = s.off; this.sets = []; this.spare = []; if (s.scan) this.scanned(s, model); else {
      const shapes = P.shapes.map(m => ({ g: geometry(m, P.buf), m: m.subs.map(q => mat(q.mat)) })); for (const q of P.parts) { const S = shapes[q.mesh], o = new THREE.Mesh(S.g, S.m); o.position.fromArray(q.p); o.quaternion.fromArray(q.q); o.scale.fromArray(q.s); o.receiveShadow = true; o.userData.cast = q.name !== 'Outside'; o.userData.near = q.name === 'Outside'; o.userData.ground = q.name === 'Outside' || q.name === 'Ground'; o.userData.skip = q.name === 'Frame' || /LOD[1-9]/.test(q.name); this.site.add(o); if (q.name === 'Outside') this.out = S.g.attributes.position; }
      for (const q of P.sets) this.place(q, P.buf); this.spares();
    } this.bake(); this.eye.set(1e9, 0, 0); return true;
  }
  spares() { // pieces that wait out of sight until they fall off a wall
    const H = THREE.DataUtils.toHalfFloat; for (const [kind, n, lo, hi] of [['Brick', 110, 1, 1.05], ['BrickHalf', 70, 1, 1.05], ['Lump', 70, .6, 1.3], ['Block', 14, .4, .62], ['Slab', 14, .4, .62]]) { const ids = this.kit.map((k, i) => [k.name, i]).filter(k => k[0].startsWith(kind + '_')).slice(0, 4).map(k => k[1]), each = Math.ceil(n / ids.length);
      for (const piece of ids) { const buf = new ArrayBuffer(each * 28), f = new Float32Array(buf), h = new Uint16Array(buf), k = this.sets.length; for (let i = 0; i < each; i++) { const s = H(lo + Math.random() * (hi - lo)); f[i * 7 + 1] = -60; h[i * 14 + 9] = 32767; h[i * 14 + 10] = h[i * 14 + 11] = h[i * 14 + 12] = s; this.spare.push([k * 65536 + i, piece, kind, THREE.DataUtils.fromHalfFloat(s)]); } this.place({ piece, count: each, at: 0, shadow: true }, buf); } }
  }
  clear() { for (const g of [this.site, this.casters]) { for (const o of [...g.children]) { g.remove(o); if (o.isInstancedMesh) o.dispose(); else o.geometry.dispose(); } } this.out = null; }
  place(q, buf) {
    const n = q.count, f = new Float32Array(buf, q.at, n * 7), sh = new Int16Array(buf, q.at, n * 14), M = new Float32Array(n * 16), rad = new Float32Array(n), m = new THREE.Matrix4(), p = new Vector3(), r = new THREE.Quaternion(), s = new Vector3(), H = THREE.DataUtils.fromHalfFloat, K = this.kit[q.piece], u = new Uint16Array(buf, q.at, n * 14);
    for (let i = 0; i < n; i++) { p.set(f[i * 7], f[i * 7 + 1], f[i * 7 + 2]); r.set(sh[i * 14 + 6] / 32767, sh[i * 14 + 7] / 32767, sh[i * 14 + 8] / 32767, sh[i * 14 + 9] / 32767).normalize(); s.set(H(u[i * 14 + 10]), H(u[i * 14 + 11]), H(u[i * 14 + 12])); m.compose(p, r, s).toArray(M, i * 16); rad[i] = K.size * Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)) * .5; }
    const make = (P, cap) => { const o = new THREE.InstancedMesh(P.geo, P.mats, cap); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.count = 0; o.frustumCulled = false; o.receiveShadow = true; this.site.add(o); return o; };
    this.sets.push({ M, rad, n, far: make(K.far, n), near: make(K.near, Math.min(n, 420)), turn: K.size > 1.2 ? .55 : K.size > .5 ? .8 : 1.8, tiny: K.size < .16, shadow: q.shadow, piece: q.piece, name: K.name });
    if (q.shadow) { const o = new THREE.InstancedMesh(K.far.geo, K.far.mats, n); o.instanceMatrix.array.set(M); o.castShadow = true; o.frustumCulled = false; this.casters.add(o); this.sets.at(-1).cast = o; }
  }
  bake() { const S = this.site.children; S.forEach(o => { o.castShadow = !!o.userData.cast; }); this.casters.visible = true; this.actors && (this.actors.visible = false); this.sun.shadow.needsUpdate = true; this.sun2.shadow.autoUpdate = false; const t = new THREE.WebGLRenderTarget(4, 4), c = new THREE.PerspectiveCamera(1, 1, .01, .02); c.position.y = 300; this.gl.setRenderTarget(t); this.gl.render(this.scene, c); this.gl.setRenderTarget(null); t.dispose(); S.forEach(o => { o.castShadow = false; }); this.casters.visible = false; this.actors && (this.actors.visible = true); this.sun2.shadow.autoUpdate = true; }
  scanned(s, model) {
    const k = s.scale, raw = s.raw, cell = raw.cell * k, ox = (24 - raw.w * cell) / 2, oy = (16 - raw.h * cell) / 2; let g, t, soften = null;
    if (model.verts) { const n = model.nv, V = new Float32Array(n * 3), uv = new Float32Array(n * 2), f = model.verts; for (let i = 0; i < n; i++) { V[i * 3] = ox + f[i * 5] * k - 12; V[i * 3 + 1] = f[i * 5 + 2] * k; V[i * 3 + 2] = 8 - (oy + f[i * 5 + 1] * k); uv[i * 2] = f[i * 5 + 3]; uv[i * 2 + 1] = f[i * 5 + 4]; } g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(V, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(model.tris, 1)); t = loader.load(new URL('tex/example.jpg', import.meta.url).href); t.anisotropy = aniso; }
    else { // a ground of heights: gentle parts share one picture from above, steep parts have their own
      const { w, h, z, col, flags } = model, S = model.photo ? steep(z, flags, w, h, raw.cell, w * 4) : { list: [], high: 0 }, tall = h * 4 + S.high, own = new Set(S.list.map(q => q[0])), V = [], uv = [], I = [], ids = [], at = (i, u, v) => { ids.push(i); V.push(ox + (i % w + .5) * cell - 12, z[i] * k, 8 - (oy + ((i / w | 0) + .5) * cell)); uv.push(u, v); }; for (let i = 0; i < w * h; i++) at(i, (i % w + .5) / w, ((i / w | 0) + .5) * 4 / tall); for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const i = y * w + x; if (!own.has(i) && ![i, i + 1, i + w, i + w + 1].some(q => flags[q] === 2)) I.push(i, i + 1, i + w, i + 1, i + w + 1, i + w); } for (const [i, n, px, py] of S.list) { const j = V.length / 3, e = 1; [[i, e, e], [i + 1, n - e, e], [i + w, e, n - e], [i + w + 1, n - e, n - e]].forEach(([q, a, b]) => at(q, (px + a) / (w * 4), (h * 4 + py + b) / tall)); I.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); } g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I);
      if (S.list.length) { let q = z; for (let n = 0; n < 2; n++) { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < w && Y < h) { s += q[Y * w + X]; c++; } } o[y * w + x] = s / c; } q = o; } soften = N => { const n = new Vector3(); for (let j = w * h; j < ids.length; j++) { const i = ids[j], x = i % w, y = i / w | 0, l = Math.max(0, x - 1), r = Math.min(w - 1, x + 1), d = Math.max(0, y - 1), u = Math.min(h - 1, y + 1); n.set(-(q[y * w + r] - q[y * w + l]) / ((r - l) * raw.cell), .25, (q[u * w + x] - q[d * w + x]) / ((u - d) * raw.cell)).normalize(); N.setXYZ(j, n.x, n.y, n.z); } }; } // walls are lit as smooth surfaces, not strip by strip
      if (model.photo) { t = loader.load(model.photo); t.flipY = false; t.anisotropy = aniso; } else { const px = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { px[i * 4] = col[i * 3]; px[i * 4 + 1] = col[i * 3 + 1]; px[i * 4 + 2] = col[i * 3 + 2]; px[i * 4 + 3] = 255; } t = new THREE.DataTexture(px, w, h); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; } }
    t.colorSpace = THREE.SRGBColorSpace; g.computeVertexNormals(); const a = g.attributes.normal; let up = 0; for (let i = 0; i < a.count; i += 7) up += a.getY(i); if (up < 0) { const q = g.index.array; for (let i = 0; i < q.length; i += 3) [q[i + 1], q[i + 2]] = [q[i + 2], q[i + 1]]; g.computeVertexNormals(); } soften?.(g.attributes.normal); const m = std({ map: t, roughness: .9, side: THREE.DoubleSide }); const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.userData.cast = true; this.site.add(o);
  }
  // ---- heights
  cell(x, y) { return clamp(Math.floor(y / C), 0, NY - 1) * NX + clamp(Math.floor(x / C), 0, NX - 1); }
  ride(x, y) { const h = this.h; let u = clamp(x / C - .5, 0, NX - 1.001), v = clamp(y / C - .5, 0, NY - 1.001); const a = u | 0, b = v | 0; u -= a; v -= b; const i = b * NX + a, p = h[i], q = h[i + 1], r = h[i + NX], s = h[i + NX + 1], hi = Math.max(p, q, r, s), lo = Math.min(p, q, r, s); return hi - lo > .6 ? h[this.cell(x, y)] : lerp(lerp(p, q, u), lerp(r, s, u), v); }
  bars() { const l = []; for (const S of this.sets || []) if (/^Bars/.test(S.name)) for (let i = 0; i < S.n; i++) if (S.M[i * 16 + 13] > -3) l.push([S.M[i * 16 + 12] + 12, 8 - S.M[i * 16 + 14]]); return l; } // where steel bars stick out, in engine metres
  touch(x, z) { const f = this.fine, a = Math.floor((x + 12) / .04), b = Math.floor((8 - z) / .04); return f && a >= 0 && b >= 0 && a < 600 && b < 400 ? Math.min(f[b * 600 + a], this.ride(x + 12, 8 - z) + .32) : this.ride(x + 12, 8 - z); } // the real rock at one spot, where the rubble has been measured
  land(p) { const X = p.x + 12, Y = 8 - p.z; if (X > 0 && X < 24 && Y > 0 && Y < 16) return this.ride(X, Y); if (!this.out) return 0; const a = clamp(Math.round((X + 48) * 2), 0, 240), b = clamp(Math.round((Y + 47) * 2), 0, 220); return this.out.getY(b * 241 + a); }
  // ---- drawing only what the camera sees, with detailed copies close by
  cull(force) {
    const c = this.cam, e = new Vector3(c.position.x, c.position.y, -c.position.z), f = new Vector3(); c.getWorldDirection(f); f.z *= -1; if (!force && e.distanceToSquared(this.eye) < .0225 && f.dot(this.face) > .9995) return; this.eye.copy(e); this.face = f; let drawn = 0;
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)), P = fr.planes.slice(0, 4).concat(fr.planes[5]).map(p => [p.normal.x, p.normal.y, -p.normal.z, p.constant]), D = this.detail, seeTiny = 26 * D;
    for (const s of this.sets) { const { M, rad, n, far, near } = s, F = far.instanceMatrix.array, N = near.instanceMatrix.array, cap = near.instanceMatrix.count, close = (9 * D / s.turn) ** 2; let a = 0, b = 0;
      for (let i = 0; i < n; i++) { const o = i * 16, x = M[o + 12], y = M[o + 13], z = M[o + 14], r = rad[i] + .4; let ok = true; for (const p of P) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) { ok = false; break; } if (!ok) continue; const d = (x - e.x) ** 2 + (y - e.y) ** 2 + (z - e.z) ** 2; if (s.tiny && d > seeTiny * seeTiny) continue; const T = d < close && b < cap ? N : F, j = T === N ? b++ : a++, k = j * 16; for (let q = 0; q < 16; q++) T[k + q] = M[o + q]; }
      for (const [o, k] of [[far, a], [near, b]]) { o.count = k; o.visible = k > 0; if (k) { o.instanceMatrix.clearUpdateRanges(); o.instanceMatrix.addUpdateRange(0, k * 16); o.instanceMatrix.needsUpdate = true; drawn += k; } } } this.drawn = drawn;
  }
  // ---- weather
  sky(w) {
    this.weather = w; const [sun, sky, ev, mist] = SKY[w] || SKY.clear, ex = 1 / (1.2 * 2 ** (ev - 1.75)); this.sun.intensity = sun * ex * 1.12; this.sun.color.set(w === 'rain' || w === 'snow' ? 0xeaf0ff : w === 'smoke' ? 0xffdcb4 : 0xfff0dd); const E = sky * ex * (w === 'clear' || w === 'wind' ? .84 : 1); this.scene.environmentIntensity = E / (Math.PI * this.mean); this.scene.backgroundIntensity = this.scene.environmentIntensity * .95; this.gl.toneMappingExposure = .78; const f = this.scene.fog; f.density = mist; f.color.set(TONE[w] || TONE.clear).multiplyScalar(E / Math.PI * (w === 'smoke' ? .8 : 1.15)); U.snow.value = w === 'snow' ? 1 : 0; U.wet.value = w === 'rain' ? 1 : 0; if (w !== 'clear') this.scene.backgroundIntensity *= .9;
    this.scene.backgroundBlurriness = w === 'clear' || w === 'wind' ? 0 : .35; this.rain.visible = w === 'rain'; this.flakes.visible = w === 'snow'; this.puffs = this.puffs.filter(p => !p.haze); if (w === 'wind' || w === 'smoke') for (let i = 0; i < (w === 'wind' ? 130 : 210); i++) this.haze(w, Math.random()); 
  }
  air() {
    const fall = (n, line) => { const p = new Float32Array(n * (line ? 6 : 3)), e = new Float32Array(n * (line ? 2 : 1)); for (let i = 0; i < n; i++) { const q = [Math.random(), Math.random(), Math.random()]; if (line) { p.set(q, i * 6); p.set(q, i * 6 + 3); e[i * 2 + 1] = 1; } else { p.set(q, i * 3); e[i] = Math.random(); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1));
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: U.time, eye: { value: new Vector3() }, px: { value: 1 } }, vertexShader: line ? `attribute float e; uniform float t; uniform vec3 eye; varying float a; void main(){ vec3 b = vec3(24.,14.,24.), v = vec3(1.7,-12.,.1), p = position * b + v * t; p = mod(p - eye + b * .5, b) - b * .5 + eye; float d = distance(p, eye); p -= v * e * .028; a = .34 * smoothstep(.6, 2., d) * (1. - smoothstep(8., 13., d)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }` : `attribute float e; uniform float t, px; uniform vec3 eye; varying float a; void main(){ vec3 b = vec3(26.,14.,26.), v = vec3(.7 + e * .6, -1.2 - e * .7, .3 - e * .5), p = position * b + v * t; p.x += sin(t * 1.3 + e * 40.) * .25; p.z += cos(t * 1.1 + e * 50.) * .25; p = mod(p - eye + b * .5, b) - b * .5 + eye; vec4 q = viewMatrix * vec4(p, 1.); float d = -q.z; a = .9 * (1. - smoothstep(9., 13., d)); gl_Position = projectionMatrix * q; gl_PointSize = clamp((.014 + .02 * e) * px / d, 1., 14.); }`, fragmentShader: line ? `varying float a; void main(){ gl_FragColor = vec4(.78,.83,.9,a); }` : `varying float a; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(.96,.97,1., a * smoothstep(.5,.2,r)); }` }); const o = line ? new THREE.LineSegments(g, m) : new THREE.Points(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 5; this.scene.add(o); return o; }; this.rain = fall(9000, true); this.flakes = fall(7000, false);
    const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'); for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28, d = Math.random() ** .7 * 34, r = 10 + Math.random() * 20, u = S / 2 + Math.cos(a) * d, v = S / 2 + Math.sin(a) * d, g = x.createRadialGradient(u, v, 0, u, v, r); g.addColorStop(0, 'rgba(255,255,255,.13)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S); }
    const N = this.maxPuffs = 420, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.pa = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.pb = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.pc = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); g.setAttribute('pa', this.pa); g.setAttribute('pb', this.pb); g.setAttribute('pc', this.pc); this.puffU = { map: { value: new THREE.CanvasTexture(cv) }, lit: { value: 1 } };
    this.puffMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.puffU, vertexShader: `attribute vec4 pa, pb; attribute float pc; varying vec2 uv2; varying vec4 col; void main(){ vec4 q = viewMatrix * vec4(pa.xyz, 1.); float c = cos(pc), s = sin(pc); q.xy += mat2(c, s, -s, c) * position.xy * pa.w * .5; col = pb; col.a *= smoothstep(.5, 3., -q.z); uv2 = position.xy * .5 + .5; gl_Position = projectionMatrix * q; }`, fragmentShader: `uniform sampler2D map; uniform float lit; varying vec2 uv2; varying vec4 col; void main(){ float a = texture2D(map, uv2).a * col.a; gl_FragColor = vec4(col.rgb * lit, a);
#include <tonemapping_fragment>
 #include <colorspace_fragment>
 }` })); this.puffMesh.frustumCulled = false; this.puffMesh.renderOrder = 4; this.scene.add(this.puffMesh); this.puffs = []; this.clock = 0;
  }
  haze(w, k = 0) { const d = w === 'wind', r = (a, b) => a + Math.random() * (b - a), life = d ? 5 : 11; this.puffs.push({ haze: true, p: [d ? r(-31, 3) : r(-17, 17), r(0, 2.6), r(-13, 13)], v: d ? [r(5, 9), r(0, .4), r(-.3, .3)] : [r(.2, .7), r(.05, .3), r(-.3, .3)], s: d ? r(1.5, 4.5) : r(3, 7), life, t: k * life, c: d ? [.68, .58, .46] : [.34, .33, .32], a: d ? .3 : .55, r: r(0, 6) }); const q = this.puffs.at(-1); if (k) for (let i = 0; i < 3; i++) q.p[i] += q.v[i] * q.t; }
  puff(at, n, size, a = .5) { const r = (a, b) => a + Math.random() * (b - a); for (let i = 0; i < n && this.puffs.length < this.maxPuffs; i++) this.puffs.push({ p: [at.x + r(-.3, .3) * size, at.y + r(-.1, .3) * size, at.z + r(-.3, .3) * size], v: [r(-.3, .3) * size * 1.4, r(.05, .4) * size * 1.4, r(-.3, .3) * size * 1.4], s: size * r(.6, 1.6), life: r(1.2, 3), t: 0, c: [.62, .57, .51], a: a * .8, r: r(0, 6) }); }
  tick(dt) {
    U.time.value += dt; const e = this.cam.position; this.rain.material.uniforms.eye.value.copy(e); this.flakes.material.uniforms.eye.value.copy(e); this.flakes.material.uniforms.px.value = this.gl.domElement.height / (2 * Math.tan(this.cam.fov * Math.PI / 360)); const w = this.weather, keep = []; for (const p of this.puffs) { p.t += dt; if (p.t < p.life) { for (let i = 0; i < 3; i++) p.p[i] += p.v[i] * dt; keep.push(p); } else if (p.haze) { const n = this.puffs; this.puffs = keep; this.haze(w); this.puffs = n; } } this.puffs = keep; this.puffU.lit.value = this.scene.environmentIntensity * this.mean * 1.5 + this.sun.intensity * .06;
    const L = keep.map(p => [p, (p.p[0] - e.x) ** 2 + (-p.p[2] - e.z) ** 2 + (p.p[1] - e.y) ** 2]).sort((a, b) => b[1] - a[1]).slice(0, this.maxPuffs); L.forEach(([p], i) => { const u = p.t / p.life, a = u < .15 ? u / .15 : 1 - (u - .15) / .85; this.pa.setXYZW(i, p.p[0], p.p[1], -p.p[2], p.s * (1 + u * .6)); this.pb.setXYZW(i, ...p.c, p.a * a); this.pc.setX(i, p.r + u * .4); }); this.puffMesh.geometry.instanceCount = L.length; this.pa.needsUpdate = this.pb.needsUpdate = this.pc.needsUpdate = true;
  }
  resize(w, h, ratio) { this.gl.setPixelRatio(ratio); this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  draw() { this.cam.updateMatrixWorld(); this.cull(); this.gl.render(this.scene, this.cam); }
}
export { THREE, clamp, lerp };
