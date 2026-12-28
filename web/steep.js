// Steep parts of a scanned ground get their own small pictures, so walls aren't smeared. Used by the scanner and the viewer, which must agree.
export const PATCH = 24;
export function steep(z, flags, w, h, cell, wide) { // every quad whose corners differ a lot: its index, picture size and place
  const list = []; let x = 0, y = 0; for (let b = 0; b < h - 1; b++) for (let a = 0; a < w - 1; a++) { const i = b * w + a, p = z[i], q = z[i + 1], r = z[i + w], s = z[i + w + 1], d = Math.max(p, q, r, s) - Math.min(p, q, r, s); if (d < cell * 1.3 || flags[i] === 2 || flags[i + 1] === 2 || flags[i + w] === 2 || flags[i + w + 1] === 2) continue; const n = Math.max(8, Math.min(PATCH, Math.ceil(d / cell * 3))); if (x + n > wide) { x = 0; y += PATCH; } if (list.length >= 14000) return { list, high: y + PATCH }; list.push([i, n, x, y]); x += n; } return { list, high: list.length ? y + PATCH : 0 };
}
export const heights = (q, lo, hi) => { const z = new Float32Array(q.length / 2); for (let i = 0; i < z.length; i++) z[i] = lo + (q[2 * i] + 256 * q[2 * i + 1]) / 65535 * (hi - lo); return z; };
