/* ============================================================
   librito/alfombra.js — la alfombra de abajo del libro
   ------------------------------------------------------------
   Como las que se ponen en el escenario. Se dibuja nudo por nudo: el
   dibujo en chiquito y después cada nudo con su lana.
   ============================================================ */

const LANA = { rojo: [84, 26, 27], vino: [52, 19, 23], azul: [24, 27, 40], crudo: [150, 130, 102], oro: [118, 80, 44], negro: [18, 14, 15] };

function persa(g, W, H) {
  const color = c => { g.fillStyle = `rgb(${LANA[c]})`; };
  const marco = (d, c) => { color(c); g.fillRect(d, d, W - 2 * d, H - 2 * d); };
  const rombo = (x, y, a, b, c, escalon = 3) => {
    color(c);
    for (let i = -b; i <= b; i++) {
      const w = Math.round(a * (1 - Math.abs(i) / b) / escalon) * escalon;
      g.fillRect(Math.round(x - w), Math.round(y + i), w * 2, 1);
    }
  };
  const flor = (x, y, r, c1, c2, c3) => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) rombo(x + dx * r, y + dy * r, r * 0.8, r * 0.8, c1, 2);
    rombo(x, y, r * 1.1, r * 1.1, c2, 2); rombo(x, y, r * 0.5, r * 0.5, c3, 1);
  };

  marco(0, 'negro'); marco(6, 'crudo'); marco(8, 'vino'); marco(20, 'crudo'); marco(22, 'azul');
  marco(62, 'crudo'); marco(64, 'vino'); marco(76, 'oro'); marco(78, 'rojo');
  /* las guardas */
  const guarda = (d, paso, hacer) => {
    const nx = Math.round((W - 2 * d) / paso), ny = Math.round((H - 2 * d) / paso);
    for (let i = 0; i <= nx; i++) { const x = d + (W - 2 * d) * i / nx; hacer(x, d, i); hacer(x, H - d, i); }
    for (let i = 1; i < ny; i++) { const y = d + (H - 2 * d) * i / ny; hacer(d, y, i); hacer(W - d, y, i); }
  };
  guarda(14, 11, (x, y, i) => rombo(x, y, 4, 4, i % 2 ? 'oro' : 'crudo', 1));
  guarda(42, 34, (x, y, i) => (i % 2 ? flor(x, y, 7, 'rojo', 'crudo', 'azul') : flor(x, y, 7, 'oro', 'rojo', 'crudo')));
  guarda(70, 9, (x, y, i) => rombo(x, y, 3, 3, i % 2 ? 'crudo' : 'azul', 1));
  /* el campo */
  for (let y = 92, f = 0; y < H - 84; y += 22, f++) {
    for (let x = 92 + (f % 2) * 14; x < W - 84; x += 28) { rombo(x, y, 5, 6, f % 3 ? 'vino' : 'azul', 1); rombo(x, y, 2, 2, 'oro', 1); }
  }
  /* el medallón */
  [[150, 100, 'crudo'], [146, 97, 'azul'], [122, 80, 'oro'], [119, 78, 'vino'], [84, 54, 'crudo'], [81, 52, 'rojo'], [40, 26, 'azul']]
    .forEach(([a, b, c]) => rombo(W / 2, H / 2, a, b, c, 5));
  for (const [x, y] of [[100, 0], [-100, 0], [0, 64], [0, -64], [52, 32], [-52, 32], [52, -32], [-52, -32]]) {
    flor(W / 2 + x, H / 2 + y, 6, 'crudo', 'rojo', 'oro');
  }
}

/** `pintar` deja el dibujo en un lienzo de un punto por nudo. */
export function dibujarAlfombra(pintar = persa) {
  const W = 460, H = 360, K = 4;
  const nudos = document.createElement('canvas'); nudos.width = W; nudos.height = H;
  const g = nudos.getContext('2d');
  pintar(g, W, H);

  const src = g.getImageData(0, 0, W, H).data;
  const c = document.createElement('canvas'); c.width = W * K; c.height = H * K;
  const o = c.getContext('2d'), out = o.createImageData(c.width, c.height);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    /* Cada fila de lana tiñó distinto, y el centro está más pisado. */
    const v = (0.82 + 0.22 * Math.random()) * (0.94 + 0.09 * Math.sin(y * 1.7 + Math.sin(y * 0.31) * 3));
    const r = Math.hypot((x / W - 0.5) * 1.5, (y / H - 0.5) * 1.5);
    const luz = Math.max(0.1, 1.12 - 1.15 * r * r) * v;
    for (let b = 0; b < K; b++) for (let a = 0; a < K; a++) {
      const k = ((y * K + b) * c.width + x * K + a) * 4;
      const hilo = (b === K - 1 ? 0.62 : 1) * (a === K - 1 ? 0.8 : 1) * (0.92 + 0.16 * Math.random());
      for (let q = 0; q < 3; q++) out.data[k + q] = src[i + q] * luz * hilo;
      out.data[k + 3] = 255;
    }
  }
  o.putImageData(out, 0, 0);
  return c;
}
