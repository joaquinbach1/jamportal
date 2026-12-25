/* ============================================================
   librito/mundos.js — cada jam con la estética de su flyer
   ------------------------------------------------------------
   Un mundo sabe pintar el fondo de sus hojas y decir con qué letra y
   qué tintas se escribe encima. `t` va de 0 a 1 a lo largo del capítulo:
   al pasar las hojas, el dibujo del flyer avanza.

     fondo(ctx, t, foto)   el papel de las hojas de texto
     tinta, titulo, fecha  colores del texto, del nombre y de la fecha
     letra, mayus          con qué se escribe el nombre de la jam
     texto                 [desde, hasta] qué alto ocupa la prosa
     nombre                a qué altura va el nombre de la jam
   ============================================================ */

import { ANCHO, ALTO, tapar } from './tinta.js';

const pintar = (ctx, c) => { ctx.fillStyle = c; ctx.fillRect(0, 0, ANCHO, ALTO); };
const vertical = (ctx, y0, y1, ...pasos) => {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  pasos.forEach(([d, c]) => g.addColorStop(d, c));
  return g;
};
const elipse = (ctx, x, y, rx, ry) => { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, 7); };

/* ---------- 6 de junio, Peace & Love ----------
   No tuvo flyer: es un afiche de los setenta, con el humo subiendo. */

const CREMA = '#f7e8c4', HUMO = ['#c4161c', '#f0a30a', '#1d6b3a', '#c4161c', '#f0a30a'];

export function paz(ctx, x, y, r, color, grueso = r * 0.17) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = grueso;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
  ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
  for (const l of [-1, 1]) { ctx.moveTo(x, y); ctx.lineTo(x + l * r * 0.707, y + r * 0.707); }
  ctx.stroke();
  ctx.restore();
}

/** Cintas paralelas que salen de abajo y se enroscan hacia un costado. */
function humo(ctx, t, alto, colores = HUMO) {
  const an = 62;
  ctx.save();
  ctx.lineWidth = an + 1; ctx.lineJoin = 'round';
  colores.forEach((c, k) => {
    const d = (k - 2) * an;
    ctx.strokeStyle = c;
    ctx.beginPath();
    for (let x = -120; x <= ANCHO + 120; x += 10) {
      const f = x / ANCHO * Math.PI * 2 + t * 5.2;
      const y = ALTO - alto - Math.sin(f) * 56 - Math.sin(f * 0.5 + 1) * 34;
      const p = Math.cos(f) * 0.352 + Math.cos(f * 0.5 + 1) * 0.107;   // pendiente
      const l = Math.hypot(1, p);
      ctx.lineTo(x + d * p / l, y + d / l);
    }
    ctx.stroke();
  });
  ctx.restore();
}

const junio = {
  papel: CREMA, tinta: '#2a1410', titulo: '#c4161c', fecha: '#1d6b3a', acento: '#c4161c',
  letra: 'Shrikhand', cuerpo: 88, texto: [236, 960], nombre: 142, folio: '#fff',
  fondo(ctx, t) {
    const noche = t >= 1;                         // en la última se apagan las velas
    pintar(ctx, noche ? '#10231a' : CREMA);
    humo(ctx, t, 118, noche ? ['#5d1210', '#7a5410', '#174a2b', '#5d1210', '#7a5410'] : HUMO);
  },
  /* La última hoja es de noche: cambian las tintas. */
  tintas: t => (t >= 1 ? { tinta: '#f7e8c4', titulo: '#f0a30a', fecha: '#f7e8c4', acento: '#f0a30a' } : null),
  portada(ctx) {
    pintar(ctx, CREMA);
    humo(ctx, 0.12, 130);
    paz(ctx, 500, 860, 150, '#1d6b3a');
  },
};

/* ---------- 15 de agosto, Pre-Nostalgia ----------
   Óvalos marrones con arcos azules, de carbón a azul eléctrico. */

const CARBON = '#252525', AZUL = '#3134e5', MARRON = '#613c37', HUESO = '#eae4d5';

function ovalo(ctx, x, y, rx, ry) {
  ctx.save();
  elipse(ctx, x, y, rx, ry); ctx.clip();
  ctx.fillStyle = MARRON; ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2);
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? MARRON : AZUL;
    elipse(ctx, x, y, rx * (1 - (i + 0.35) * 0.115), ry * (1 - (i + 0.35) * 0.058));
    ctx.fill();
  }
  /* En el medio los arcos se funden: ahí se escribe. */
  const c = [97, 60, 55], v = a => `rgba(${c},${a})`;
  ctx.fillStyle = vertical(ctx, y - ry, y + ry, [0, v(0)], [0.1, v(0.05)], [0.2, v(1)], [0.8, v(1)], [0.9, v(0.05)], [1, v(0)]);
  ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2);
  ctx.restore();
}

const agosto = {
  papel: CARBON, tinta: '#f3eee2', titulo: HUESO, fecha: HUESO, acento: '#ffb3a0',
  letra: 'Climate Crisis', mayus: true, cuerpo: 74, texto: [306, 1120], nombre: 128,
  fondo(ctx, t) {
    pintar(ctx, vertical(ctx, 0, ALTO, [0, CARBON], [0.72, CARBON], [1, AZUL]));
    /* Los óvalos se angostan y se ensanchan de una hoja a la otra. */
    const f = t * Math.PI * 3, a = 0.5 + 0.5 * Math.sin(f), b = 0.5 + 0.5 * Math.cos(f);
    const anchos = [1 + a * 1.4, 0.45 + b * 1.1, 1 + (1 - a) * 1.4], total = anchos.reduce((p, q) => p + q);
    let x = -46;
    for (const w of anchos) {
      const an = w / total * (ANCHO + 92);
      ovalo(ctx, x + an / 2, 706, an / 2 + 14, 600);
      x += an;
    }
  },
  portada(ctx) { agosto.fondo(ctx, 0.17); },
};

/* ---------- 5 de septiembre, JAMando el Sol ----------
   Cielo celeste, un sol enorme y el horizonte rosa. El sol baja hoja por
   hoja, se resiste, y al final está arriba de nuevo. */

const CIELO = '#78b6db', ROSA = '#ffafe2', AMARILLO = '#ffd600', NARANJA = '#f23c00';

function atardecer(ctx, solY, horizonte, r = 430, cx = 500) {
  pintar(ctx, vertical(ctx, 0, horizonte, [0, CIELO], [0.42, CIELO], [1, ROSA]));
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, ANCHO, horizonte); ctx.clip();
  const g = ctx.createRadialGradient(cx, solY, r * 0.97, cx, solY, r * 1.24);
  g.addColorStop(0, ROSA); g.addColorStop(0.25, 'rgba(255,175,226,.85)'); g.addColorStop(1, 'rgba(255,175,226,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, ANCHO, horizonte);
  elipse(ctx, cx, solY, r, r); ctx.fillStyle = AMARILLO; ctx.fill();
  ctx.restore();
  ctx.fillStyle = vertical(ctx, horizonte, ALTO, [0, '#ffc08e'], [0.4, ROSA], [1, ROSA]);
  ctx.fillRect(0, horizonte, ANCHO, ALTO - horizonte);
}

const septiembre = {
  papel: ROSA, tinta: '#2b0f22', titulo: NARANJA, fecha: '#2b0f22', acento: '#c22a00',
  letra: 'Climate Crisis', mayus: true, cuerpo: 74, texto: [96, 1010], nombre: 1196, raya: true,
  fondo(ctx, t) { atardecer(ctx, 1080 - 620 * Math.abs(1 - 1.55 * t) ** 0.8, 1080); },
  portada(ctx) { atardecer(ctx, 1080, 1080); },
};

/* ---------- 19 de diciembre, Arriba el Sol ----------
   La escalera del flyer. Hoja por hoja se la ve más: el sol va subiendo. */

const HORIZONTE = 1184;                          // dónde está en escalera.jpg
const escalera = (ctx, foto, y) => {
  pintar(ctx, '#1f1005');
  const img = foto('libro/escalera.jpg');
  if (img) ctx.drawImage(img, 0, y - HORIZONTE, ANCHO, img.naturalHeight * ANCHO / img.naturalWidth);
};

const diciembre = {
  papel: '#1f1005', tinta: '#fbf3dc', titulo: '#eeece0', fecha: '#ffcf3a', acento: '#ffcf3a',
  letra: 'Outfit', cuerpo: 86, texto: [250, 900], nombre: 142,
  fotos: ['libro/escalera.jpg'],
  fondo(ctx, t, foto) { escalera(ctx, foto, 1190 - 160 * t); },
  portada(ctx, foto) { escalera(ctx, foto, 760); },
};

export const MUNDOS = { junio, agosto, septiembre, diciembre };

/** El flyer ocupa la hoja entera. Los cuadrados siguen de largo, arriba y
    abajo, con los colores que tienen en los bordes. */
export function flyerEntero(ctx, img) {
  if (!img) return;
  const alto = ANCHO * img.naturalHeight / img.naturalWidth;
  if (alto > ALTO * 0.95) { tapar(ctx, img, 0, 0, ANCHO, ALTO); return; }
  const y = Math.round((ALTO - alto) / 2), ih = img.naturalHeight, iw = img.naturalWidth;
  ctx.drawImage(img, 0, 2, iw, 1, 0, 0, ANCHO, y + 2);
  ctx.drawImage(img, 0, ih - 3, iw, 1, 0, y + alto - 2, ANCHO, ALTO - y - alto + 2);
  ctx.drawImage(img, 0, y, ANCHO, alto);
}
