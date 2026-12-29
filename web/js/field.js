// The rubble field: a practice site with no clear way round. Only the browser version has it.
(function () {
  const { SITES, NX, NY, C } = Rubble, N = NX * NY, old = Object.assign({}, SITES); for (const k in SITES) delete SITES[k];
  SITES.field = {
    name: 'Rubble field', start: [2, 4], goal: [22, 12],
    note: 'Collapsed fronts fill the street from wall to wall. There is no clear way round, so every ground robot has to cross the rubble.',
    make() { const s = { h: new Float32Array(N).fill(.13), ceil: new Float32Array(N).fill(99), unseen: new Uint8Array(N), slabs: [], parts: [], add: new Float32Array(N) }; for (let i = 0; i < N; i++) { const y = ((i / NX | 0) + .5) * C; if (y < 1 || y > 15) s.h[i] = 2.6; } return s; } // the real heights come from ground.js, measured after the rubble fell
  }; Object.assign(SITES, old);
})();
