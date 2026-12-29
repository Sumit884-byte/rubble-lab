// Runs the shared rescue engine away from the picture, so the 3D view stays smooth.
importScripts('js/engine.js', 'js/field.js', 'js/ground.js', 'js/live.js', 'js/site.js', 'js/robots.js', 'js/bridge.js');
onmessage = e => { const { n, name, args } = e.data; try { postMessage({ n, ok: Api.F[name](args || {}) ?? null }); } catch (x) { postMessage({ n, error: String(x.message || x) }); } };
