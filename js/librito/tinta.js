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

/** Parte la prosa en palabras, con su formato de WhatsApp (*negrita* y
    ~tachado~) y con las frases que se mueven marcadas. */
function palabras(texto, gestos) {
  const letras = [];
  let b = false, s = false;
  for (const c of texto) {
    if (c === '*') { b = !b; continue; }
    if (c === '~') { s = !s; continue; }
    letras.push({ c, b, s });
  }
  const liso = letras.map(l => l.c).join('');
  /* `letras` va por carácter y `liso` por unidad: con emojis no coinciden. */
  const donde = []; letras.forEach((l, i) => { for (let k = 0; k < l.c.length; k++) donde.push(i); });
  for (const [frase, gesto] of gestos) {
    const en = liso.indexOf(frase);
    if (en < 0) continue;
    const n = [...frase].length, i0 = donde[en];
    for (let i = 0; i < n; i++) Object.assign(letras[i0 + i], { gesto, i, n });
  }
  const out = [];
  let p = [];
  for (const l of letras) {
    if (/\s/.test(l.c)) { if (p.length) out.push(p); p = []; } else p.push(l);
  }
  if (p.length) out.push(p);
  return out.map(ls => ({ ls, t: ls.map(l => l.c).join(''), b: ls[0].b, gesto: ls.some(l => l.gesto) }));
}

function renglonesDe(ctx, texto, gestos, ancho, cuerpo) {
  const paso = Math.round(cuerpo * 1.36), out = [];
  let y = 0;
  const poner = linea => { out.push({ y: y + paso * 0.76, linea }); y += paso; };
  texto.split('\n').forEach((parrafo, n) => {
    if (n) y += paso * 0.5;
    ctx.font = letra({}, cuerpo);
    const esp = ctx.measureText(' ').width;
    let linea = [], x = 0;
    for (const p of palabras(parrafo, gestos)) {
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
export function componer(texto, gestos, { ancho, alto, mayor = 62, menor = 30 }) {
  const ctx = document.createElement('canvas').getContext('2d');
  for (let c = mayor; ; c--) {
    const r = renglonesDe(ctx, texto, gestos, ancho, c);
    if (r.alto <= alto || c <= menor) return r;
  }
}

const azar = n => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

/* Las frases que hacen lo que dicen, quietas como puede estarlo la tinta. */
const GESTO = {
  ola: (i) => ({ dy: Math.sin(i * 0.62) * 8, r: Math.cos(i * 0.62) * 0.12 }),
  sube: (i, n) => ({ dy: 7 - 24 * i / n }),
  cae: (i, n) => ({ dy: 22 * (i / n) ** 2, r: 0.3 * (i / n) ** 2 }),
  hunde: (i, n) => ({ dy: 16 * i / n, a: 1 - 0.5 * i / n }),
  levita: () => ({ dy: -11 }),
  tiembla: (i) => ({ dy: (azar(i) - 0.5) * 9, r: (azar(i + 9) - 0.5) * 0.24 }),
  descose: (i) => ({ dy: (azar(i + 3) - 0.5) * 13, r: (azar(i + 5) - 0.5) * 0.5 }),
  infla: (i, n) => ({ k: 1 + 0.32 * Math.sin(Math.PI * (i + 0.5) / n) }),
  apaga: (i, n) => ({ a: 1 - 0.65 * i / n }),
  palido: () => ({ a: 0.55 }),
  eco: () => ({ eco: true }),
  granizo: (i) => ({ dy: azar(i) * 15 - 3, r: (azar(i + 2) - 0.5) * 0.4 }),
  grande: () => ({ acento: true }),
};

export function prosa(ctx, { renglones, cuerpo }, x0, y0, color, acento) {
  const escala = cuerpo / 37;
  ctx.save();
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  for (const r of renglones) for (const p of r.linea) {
    ctx.font = letra(p, cuerpo);
    const y = y0 + r.y, x = x0 + p.x;
    ctx.fillStyle = color;
    if (!p.gesto) ctx.fillText(p.t, x, y);
    else {
      let hasta = '';
      for (const l of p.ls) {
        const g = l.gesto ? GESTO[l.gesto](l.i, l.n) : {};
        const w = ctx.measureText(l.c).width;
        const lx = x + ctx.measureText(hasta + l.c).width - w;
        hasta += l.c;
        ctx.save();
        ctx.translate(lx + w / 2, y + (g.dy || 0) * escala);
        if (g.r) ctx.rotate(g.r);
        if (g.k) ctx.scale(g.k, g.k);
        ctx.fillStyle = g.acento ? acento : color;
        if (g.eco) { ctx.globalAlpha = 0.25; ctx.fillStyle = acento; ctx.fillText(l.c, -w / 2 + 9, 6); ctx.globalAlpha = 0.45; ctx.fillText(l.c, -w / 2 + 5, 3); ctx.globalAlpha = 1; ctx.fillStyle = color; }
        ctx.globalAlpha = g.a || 1;
        ctx.fillText(l.c, -w / 2, 0);
        ctx.restore();
      }
    }
    if (p.ls.some(l => l.s)) {
      const a = p.ls.findIndex(l => l.s), b = p.ls.length - [...p.ls].reverse().findIndex(l => l.s);
      const xa = x + ctx.measureText(p.ls.slice(0, a).map(l => l.c).join('')).width;
      ctx.fillRect(xa, y - cuerpo * 0.3, ctx.measureText(p.ls.slice(a, b).map(l => l.c).join('')).width, 2.5);
    }
  }
  ctx.restore();
}
