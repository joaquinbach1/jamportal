/* ============================================================
   librito-gestos.js — las palabras hacen lo que dicen
   ------------------------------------------------------------
   "Todo sube un escalón" sube, "se apagan las velas" se apaga. El
   texto no se toca: librito.json trae la frase y el gesto, y acá se
   parte en letras para poder moverlas. Quien escucha con un lector de
   pantalla recibe la frase entera, no las letras sueltas.

   Cada gesto mira la letra i de n y dice cómo queda:
     y, x  desplazamiento en em     g  giro en grados
     t     tamaño en em             o  opacidad
   ============================================================ */

import { h } from './ui.js';

/* Azar que da siempre lo mismo: el desorden no tiene que cambiar cada
   vez que la vista se redibuja. */
const azar = i => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };

const GESTOS = {
  sube:    (i, n) => ({ y: -0.42 * i / n, t: 1 + 0.4 * i / n }),
  cae:     (i, n) => ({ y: 1.1 * (i / n) ** 2, g: azar(i) * 70 * i / n }),
  hunde:   (i, n) => ({ y: 0.55 * i / n, o: 1 - 0.55 * i / n }),
  ola:     i => ({ y: Math.sin(i * 0.75) * 0.32, g: Math.cos(i * 0.75) * 11 }),
  pasos:   i => ({ y: i % 2 ? -0.16 : 0.16 }),
  apaga:   (i, n) => ({ o: 1 - 0.72 * i / n }),
  humo:    (i, n) => ({ y: -0.5 * (i / n) ** 2, x: Math.sin(i) * 0.05, o: 1 - 0.45 * i / n, g: azar(i) * 12 * i / n }),
  descose: i => ({ y: azar(i) * 0.24, g: azar(i + 9) * 17 }),
  rueda:   (i, n) => ({ g: 360 * i / n, y: 0.5 * i / n }),
  infla:   (i, n) => ({ t: 1 + 0.85 * Math.sin(Math.PI * i / n) }),
  tunel:   (i, n) => ({ t: 0.62 + 1.1 * Math.abs(i / n - 0.5) * 2 }),
  levita:  i => ({ y: -0.24 + azar(i) * 0.1 }),
  tiembla: i => ({ g: azar(i) * 9, y: azar(i + 3) * 0.07 }),
};

/* Estos no mueven letras: alcanza con una clase sobre la frase entera. */
const ENTEROS = new Set(['eco', 'aire', 'aprieta', 'espejo', 'patas', 'palido', 'grande', 'granizo']);

function letras(frase, gesto) {
  const calcular = GESTOS[gesto] || (() => ({}));
  const n = Math.max(1, frase.length - 1);
  let i = 0;
  /* Una palabra no se parte al final del renglón, aunque por dentro sean
     letras sueltas. */
  return frase.split(/( )/).map(palabra => {
    if (palabra === ' ') { i++; return ' '; }
    return h('span.g-palabra', {}, [...palabra].map(c => {
      const { x = 0, y = 0, g = 0, t = 1, o = 1 } = calcular(i++, n);
      const s = h('span.g-letra', {}, c);
      s.style.setProperty('--m', `translate(${x.toFixed(2)}em, ${y.toFixed(2)}em) rotate(${g.toFixed(1)}deg)`);
      s.style.setProperty('--o', o.toFixed(2));
      s.style.setProperty('--d', `${i * 28}ms`);
      if (t !== 1) s.style.fontSize = `${t.toFixed(2)}em`;
      return s;
    }));
  });
}

/** El granizo que rebota contra la frase. */
const piedras = () => Array.from({ length: 34 }, (_, i) => {
  const p = h('i');
  p.style.setProperty('--px', `${(i * 37) % 100}%`);
  p.style.setProperty('--pt', `${8 + Math.abs(azar(i)) * 15}px`);
  p.style.setProperty('--pd', `${Math.abs(azar(i + 40)) * 2.6}s`);
  return p;
});

export function gesto(frase, tipo) {
  if (tipo === 'granizo') {
    return h('span.g.g-grande.g-granizo', {}, h('span.g-piedras', { 'aria-hidden': 'true' }, piedras()), frase);
  }
  if (ENTEROS.has(tipo)) return h(`span.g.g-${tipo}`, {}, frase);
  return h(`span.g.g-${tipo}`, { role: 'img', 'aria-label': frase }, letras(frase, tipo));
}

/** Parte un párrafo en texto corrido y frases con gesto. */
export function conGestos(parrafo, gestos, corrido) {
  const marcas = (gestos || [])
    .map(([frase, tipo]) => ({ frase, tipo, en: parrafo.indexOf(frase) }))
    .filter(m => m.en >= 0)
    .sort((a, b) => a.en - b.en);
  const partes = [];
  let desde = 0;
  for (const m of marcas) {
    if (m.en < desde) continue;
    partes.push(corrido(parrafo.slice(desde, m.en)), gesto(m.frase, m.tipo));
    desde = m.en + m.frase.length;
  }
  partes.push(corrido(parrafo.slice(desde)));
  return partes;
}
