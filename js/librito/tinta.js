/* ============================================================
   librito/tinta.js — cómo se imprime en una hoja
   ------------------------------------------------------------
   Todas las hojas miden 1000 × 1360, sin importar a qué tamaño se
   dibujen después. League Gothic para la tapa, Piazzolla para la prosa,
   y el nombre de cada jam con la letra de su flyer (ver mundos.js).
   ============================================================ */

export const ANCHO = 1000;
export const ALTO = 1360;
export const NEGRO = '#100e0e';
export const BLANCO = '#f4f2ee';
export const ROJO = '#d0101c';
export const GRITO = '"League Gothic", Impact, sans-serif';
export const PROSA = 'Piazzolla, Georgia, serif';

export const letrasListas = () => Promise.all([
  document.fonts.load('40px "League Gothic"'),
  document.fonts.load('400 40px Piazzolla'),
  document.fonts.load('800 40px Piazzolla'),
  document.fonts.load('40px Shrikhand'),
  document.fonts.load('40px "Climate Crisis"'),
  document.fonts.load('800 40px Outfit'),
]).catch(() => {});

/** Los renglones ocupan todo el ancho y entre todos llenan la caja, como los
    afiches de recital hechos con tipos de madera. */
export function cartel(ctx, renglones, { x, y, w, h, color, aire = 16, estira = 1.7 }) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const medidos = renglones.map(r => {
    const t = r.toUpperCase();
    ctx.font = `100px ${GRITO}`;
    const m = ctx.measureText(t);
    const an = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    /* Una palabra muy corta a todo el ancho se comería la hoja. */
    const k = Math.min(w / an, 6.6);
    const alto = ctx.measureText('H').actualBoundingBoxAscent;
    /* Las tildes de las mayúsculas también ocupan. */
    return { t, k, izq: m.actualBoundingBoxLeft, alto, tilde: /[ÁÉÍÓÚ]/.test(t) ? alto * 0.2 : 0 };
  });
  const total = medidos.reduce((a, m) => a + (m.alto + m.tilde) * m.k, 0);
  const huecos = aire * (renglones.length - 1);
  const v = Math.min(estira, (h - huecos) / total);
  let cy = y + Math.max(0, h - huecos - total * v);
  for (const m of medidos) {
    const alto = m.alto * m.k * v;
    cy += m.tilde * m.k * v;
    ctx.save();
    ctx.translate(x + m.izq * m.k, cy + alto);
    ctx.scale(m.k, m.k * v);
    ctx.font = `100px ${GRITO}`;
    ctx.fillText(m.t, 0, 0);
    ctx.restore();
    cy += alto + aire;
  }
  ctx.restore();
}

/** La foto tapa la caja entera, recortada desde el centro. */
export function tapar(ctx, img, x, y, w, h) {
  if (!img) return;
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / k, sh = h / k;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

/** La foto entra entera en la caja. Devuelve dónde quedó. */
export function encajar(ctx, img, x, y, w, h, abajo = false) {
  if (!img) return { x, y, w, h };
  const k = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const r = { w: img.naturalWidth * k, h: img.naturalHeight * k };
  r.x = x + (w - r.w) / 2;
  r.y = abajo ? y + h - r.h : y + (h - r.h) / 2;
  ctx.drawImage(img, r.x, r.y, r.w, r.h);
  return r;
}

let grano = null;
/** Grano de película: rompe lo digital de las fotos de teléfono. */
export function granear(ctx, x, y, w, h, fuerza = 0.2) {
  if (!grano) {
    grano = document.createElement('canvas');
    grano.width = grano.height = 256;
    const g = grano.getContext('2d'), d = g.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = 128 + (Math.random() + Math.random() + Math.random() - 1.5) * 120;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
  }
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = fuerza;
  ctx.fillStyle = ctx.createPattern(grano, 'repeat');
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

export function pie(ctx, texto, x, y, { color = NEGRO, w = 800, lado = 'left', cuerpo = 25 } = {}) {
  ctx.save();
  ctx.font = `500 ${cuerpo}px ${PROSA}`;
  ctx.fillStyle = color; ctx.textAlign = lado; ctx.textBaseline = 'alphabetic';
  let linea = '', cy = y;
  for (const p of texto.split(' ')) {
    if (linea && ctx.measureText(linea + ' ' + p).width > w) { ctx.fillText(linea, x, cy); cy += cuerpo * 1.32; linea = p; }
    else linea = linea ? linea + ' ' + p : p;
  }
  ctx.fillText(linea, x, cy);
  ctx.restore();
}

/* ---------- la prosa ---------- */

const letra = (p, cuerpo) => `${p.b ? 800 : 500} ${cuerpo}px ${PROSA}`;

/** Parte la prosa en palabras, con su formato de WhatsApp: *negrita* y
    ~tachado~. */
function palabras(texto) {
  const out = [];
  let p = [], b = false, s = false;
  const cerrar = () => { if (p.length) out.push({ ls: p, t: p.map(l => l.c).join(''), b: p[0].b }); p = []; };
  for (const c of texto) {
    if (c === '*') b = !b;
    else if (c === '~') s = !s;
    else if (/\s/.test(c)) cerrar();
    else p.push({ c, b, s });
  }
  cerrar();
  return out;
}

function renglonesDe(ctx, texto, ancho, cuerpo) {
  const paso = Math.round(cuerpo * 1.36), out = [];
  let y = 0;
  const poner = linea => { out.push({ y: y + paso * 0.76, linea }); y += paso; };
  texto.split('\n').forEach((parrafo, n) => {
    if (n) y += paso * 0.5;
    ctx.font = letra({}, cuerpo);
    const esp = ctx.measureText(' ').width;
    let linea = [], x = 0;
    for (const p of palabras(parrafo)) {
      ctx.font = letra(p, cuerpo);
      const w = ctx.measureText(p.t).width;
      if (linea.length && x + w > ancho) { poner(linea); linea = []; x = 0; }
      linea.push({ ...p, x, w });
      x += w + esp;
    }
    if (linea.length) poner(linea);
  });
  return { renglones: out, alto: y, cuerpo };
}

/** Acomoda un pasaje en una sola hoja, con la letra más grande que entre. */
export function componer(texto, { ancho, alto, mayor = 62, menor = 30 }) {
  const ctx = document.createElement('canvas').getContext('2d');
  for (let c = mayor; ; c--) {
    const r = renglonesDe(ctx, texto, ancho, c);
    if (r.alto <= alto || c <= menor) return r;
  }
}

export function prosa(ctx, { renglones, cuerpo }, x0, y0, color) {
  ctx.save();
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = color;
  for (const r of renglones) for (const p of r.linea) {
    ctx.font = letra(p, cuerpo);
    const y = y0 + r.y, x = x0 + p.x;
    ctx.fillText(p.t, x, y);
    if (p.ls.some(l => l.s)) {
      const a = p.ls.findIndex(l => l.s), b = p.ls.length - [...p.ls].reverse().findIndex(l => l.s);
      const xa = x + ctx.measureText(p.ls.slice(0, a).map(l => l.c).join('')).width;
      ctx.fillRect(xa, y - cuerpo * 0.3, ctx.measureText(p.ls.slice(a, b).map(l => l.c).join('')).width, 2.5);
    }
  }
  ctx.restore();
}
