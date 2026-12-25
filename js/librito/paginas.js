/* ============================================================
   librito/paginas.js — qué va en cada hoja del libro
   ------------------------------------------------------------
   Arma la lista de páginas a partir de librito.json. La página 0 es la
   de la derecha apenas se abre la tapa: las pares van a la derecha y
   las impares a la izquierda, y cada capítulo arranca a la izquierda.

   Cada página es { fotos, dibujar(ctx, foto), zonas, folio }. `fotos` son
   los archivos que necesita y `zonas`, las partes que responden al toque.
   ============================================================ */

import { ANCHO, ALTO, NEGRO, BLANCO, ROJO, GRITO, PROSA,
  cartel, tapar, encajar, granear, pie, componer, prosa } from './tinta.js';

const CORTE = 64, LOMO = 96;       // márgenes de afuera y de adentro
const fecha = (iso, forma) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', forma);
const larga = iso => fecha(iso, { day: 'numeric', month: 'long', year: 'numeric' });
const diaYMes = iso => fecha(iso, { day: 'numeric', month: 'long' });
const caja = izq => ({ x: izq ? CORTE : LOMO, w: ANCHO - CORTE - LOMO });
const fondo = (ctx, c) => { ctx.fillStyle = c; ctx.fillRect(0, 0, ANCHO, ALTO); };
const autoria = f => f.pie + (f.credito ? ` La compartió ${f.credito}.` : '');

/* ---------- hojas sueltas ---------- */

const lisa = color => ({ sola: true, dibujar: ctx => fondo(ctx, color) });

const grito = (renglones, fondoC = NEGRO, color = BLANCO) => ({
  dibujar(ctx, _, izq) {
    fondo(ctx, fondoC);
    const { x, w } = caja(izq);
    cartel(ctx, renglones, { x, y: 70, w, h: ALTO - 140, color, aire: 26, estira: 2.1 });
  },
});

const fotoEntera = f => ({
  fotos: [f.archivo],
  dibujar(ctx, foto, izq) {
    fondo(ctx, NEGRO);
    tapar(ctx, foto(f.archivo), 0, 0, ANCHO, ALTO);
    granear(ctx, 0, 0, ANCHO, ALTO, 0.16);
    const s = ctx.createLinearGradient(0, ALTO - 190, 0, ALTO);
    s.addColorStop(0, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.72)');
    ctx.fillStyle = s; ctx.fillRect(0, ALTO - 190, ANCHO, 190);
    pie(ctx, autoria(f), izq ? CORTE : ANCHO - CORTE, ALTO - 62, { color: '#fff', lado: izq ? 'left' : 'right' });
  },
});

/** Una foto que ocupa las dos páginas: cada una dibuja su mitad. */
const fotoDoble = (f, encima) => [0, 1].map(der => ({
  fotos: [f.archivo], doble: der === 0,
  dibujar(ctx, foto) {
    fondo(ctx, NEGRO);
    const img = foto(f.archivo);
    ctx.save(); ctx.translate(-der * ANCHO, 0);
    tapar(ctx, img, 0, 0, 2 * ANCHO, ALTO);
    ctx.restore();
    granear(ctx, 0, 0, ANCHO, ALTO, 0.16);
    if (encima) encima(ctx, der);
    else if (der) pie(ctx, autoria(f), ANCHO - CORTE, ALTO - 62, { color: '#fff', lado: 'right' });
  },
}));

const copia = f => ({
  folio: true, fotos: [f.archivo],
  dibujar(ctx, foto, izq) {
    fondo(ctx, BLANCO);
    const { x, w } = caja(izq);
    const r = encajar(ctx, foto(f.archivo), x, 96, w, 1050);
    granear(ctx, r.x, r.y, r.w, r.h, 0.22);
    pie(ctx, autoria(f), r.x, r.y + r.h + 44, { w });
  },
});

const contactos = fs => ({
  fotos: fs.map(f => f.archivo),
  dibujar(ctx, foto) {
    fondo(ctx, NEGRO);
    const w = 418, h = 836;
    fs.forEach((f, i) => {
      const x = 66 + i * (w + 32), y = 130 + i * 110;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      tapar(ctx, foto(f.archivo), x, y, w, h);
      granear(ctx, x, y, w, h, 0.24);
      ctx.restore();
      pie(ctx, autoria(f), x, y + h + 42, { color: '#fff', w });
    });
  },
});

const hojaDeFlyer = f => ({
  fotos: [f.archivo],
  dibujar(ctx, foto) {
    fondo(ctx, NEGRO);
    const img = foto(f.archivo);
    if (img) {
      /* El mismo flyer, enorme y a oscuras, hace de pared. */
      tapar(ctx, img, -260, -260, ANCHO + 520, ALTO + 520);
      ctx.fillStyle = 'rgba(10,8,8,.8)'; ctx.fillRect(0, 0, ANCHO, ALTO);
    }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18;
    encajar(ctx, img, 70, 70, ANCHO - 140, ALTO - 140);
    ctx.restore();
  },
});

const portadilla = cap => ({
  dibujar(ctx, _, izq) {
    fondo(ctx, BLANCO);
    const { x, w } = caja(izq);
    cartel(ctx, cap.cartel, { x, y: 96, w, h: 960, color: ROJO, aire: 24, estira: 2 });
    ctx.fillStyle = NEGRO; ctx.fillRect(x, 1096, w, 7);
    ctx.font = `74px ${GRITO}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(larga(cap.fecha).toUpperCase(), x, 1190);
  },
});

/* ---------- el texto ---------- */

const ARRIBA = 104, ABAJO = 1250;

function hojasDeTexto(t) {
  const w = ANCHO - CORTE - LOMO;
  const cabeza = 78;
  return componer(t.parrafos, t.gestos, { ancho: w, primera: ABAJO - ARRIBA - cabeza, resto: ABAJO - ARRIBA })
    .map((renglones, i) => ({
      folio: true,
      dibujar(ctx, _, izq) {
        fondo(ctx, BLANCO);
        const { x } = caja(izq);
        if (!i) {
          pie(ctx, `Escrito el ${fecha(t.escrito, { weekday: 'long' })} ${diaYMes(t.escrito)}, a las ${t.hora}`,
            x, ARRIBA + 24, { color: ROJO, cuerpo: 28 });
        }
        prosa(ctx, renglones, x, ARRIBA + (i ? 0 : cabeza));
      },
    }));
}

/* ---------- los temas de esa noche: solo con cuenta ---------- */

const hojaDeTemas = temas => ({
  folio: true,
  dibujar(ctx, _, izq) {
    fondo(ctx, NEGRO);
    const { x, w } = caja(izq);
    cartel(ctx, ['Los temas'], { x, y: 90, w, h: 210, color: ROJO });
    const cols = temas.length > 22 ? 2 : 1;
    const filas = Math.ceil(temas.length / cols);
    const paso = Math.min(46, 900 / filas), an = (w - 36 * (cols - 1)) / cols;
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    temas.forEach((t, i) => {
      const cx = x + Math.floor(i / filas) * (an + 36), cy = 372 + (i % filas) * paso;
      ctx.font = `${t.bloque ? 800 : 480} ${paso * 0.62}px ${PROSA}`;
      ctx.fillStyle = t.bloque ? ROJO : '#fff';
      let s = t.texto;
      while (ctx.measureText(s).width > an && s.length > 4) s = s.slice(0, -2).trimEnd() + '…';
      ctx.fillText(s, cx, cy);
    });
  },
});

/* ---------- la pared ---------- */

const azar = n => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v); };

const empapelado = flyers => [0, 1].map(der => ({
  fotos: flyers.map(f => f.chico), doble: der === 0,
  dibujar(ctx, foto) {
    fondo(ctx, NEGRO);
    ctx.save(); ctx.translate(-der * ANCHO, 0);
    const cols = 7, filas = 5, w = 2 * ANCHO / cols, h = ALTO / filas;
    for (let n = 0; n < cols * filas; n++) {
      const f = flyers[(n * 11) % flyers.length], img = foto(f.chico);
      if (!img) continue;
      const lado = w * 1.3, hh = lado * img.naturalHeight / img.naturalWidth;
      ctx.save();
      ctx.translate((n % cols + 0.5) * w + (azar(n) - 0.5) * 50, (Math.floor(n / cols) + 0.5) * h + (azar(n + 50) - 0.5) * 50);
      ctx.rotate((azar(n + 99) - 0.5) * 0.3);
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 5;
      ctx.drawImage(img, -lado / 2, -hh / 2, lado, hh);
      ctx.restore();
    }
    ctx.restore();
    /* A blanco y negro, como si los hubieran fotocopiado. */
    ctx.save();
    ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, ANCHO, ALTO);
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#8d8987'; ctx.fillRect(0, 0, ANCHO, ALTO);
    ctx.restore();
    granear(ctx, 0, 0, ANCHO, ALTO, 0.3);
    cartel(ctx, [der ? 'pared' : 'La'], der
      ? { x: 40, y: 330, w: ANCHO - 100, h: 700, color: ROJO, estira: 2.4 }
      : { x: 330, y: 330, w: 610, h: 700, color: ROJO, estira: 2.4 });
  },
}));

const cuatro = (fs, oscura) => ({
  folio: true, oscura, fotos: fs.map(f => f.archivo),
  zonas: fs.map((_, i) => ({ x: 40 + (i % 2) * 465, y: 70 + (i >> 1) * 600, w: 455, h: 590, zoom: true })),
  dibujar(ctx, foto, izq) {
    fondo(ctx, oscura ? NEGRO : BLANCO);
    const { x, w } = caja(izq), an = (w - 32) / 2;
    fs.forEach((f, i) => {
      const cx = x + (i % 2) * (an + 32), cy = 84 + (i >> 1) * 590;
      encajar(ctx, foto(f.archivo), cx, cy, an, 500, true);
      pie(ctx, /^\d/.test(f.pie) ? larga(f.fecha) : `${f.pie}, ${larga(f.fecha)}`, cx, cy + 536, { color: oscura ? '#fff' : NEGRO, w: an, cuerpo: 23 });
    });
  },
});

/* ---------- el índice y el final ---------- */

const indice = (lib, entradas) => ({
  dibujar(ctx, _, izq) {
    fondo(ctx, BLANCO);
    const { x, w } = caja(izq);
    ctx.textBaseline = 'alphabetic';
    entradas.forEach((e, i) => {
      const y = 250 + i * 214;
      ctx.fillStyle = NEGRO; ctx.fillRect(x, y - 132, w, 5);
      ctx.fillStyle = ROJO; ctx.textAlign = 'left';
      let c = 118; ctx.font = `${c}px ${GRITO}`;
      const t = e.titulo.toUpperCase();
      c = Math.min(c, c * (w - 130) / ctx.measureText(t).width);
      ctx.font = `${c}px ${GRITO}`; ctx.fillText(t, x, y);
      ctx.fillStyle = NEGRO; ctx.textAlign = 'right'; ctx.font = `72px ${GRITO}`;
      ctx.fillText(String(e.pagina + 1), x + w, y);
      pie(ctx, e.bajada, x, y + 42, { cuerpo: 28 });
    });
  },
  get zonas() { return entradas.map((e, i) => ({ x: 0, y: 118 + i * 214, w: ANCHO, h: 208, ir: e.pagina })); },
});

const colofon = lib => ({
  dibujar(ctx, _, izq) {
    fondo(ctx, BLANCO);
    const { x, w } = caja(izq);
    const quienes = [...new Set(Object.values(lib.fotos).map(f => f.credito).filter(Boolean))];
    const partes = [['Prosas', lib.autor], ['Fotos compartidas por', quienes.join(', ')], ['Flyers', 'Portal Bosque']];
    let y = 860;
    for (const [q, r] of partes) {
      pie(ctx, q, x, y, { color: ROJO, cuerpo: 27 });
      pie(ctx, r, x, y + 42, { cuerpo: 33, w });
      y += 136;
    }
  },
});

/* ---------- el libro ---------- */

export function armarPaginas(lib, temasDe) {
  const P = [];
  const f = lib.fotos;
  const poner = (...xs) => P.push(...xs.flat());

  poner(lisa(ROJO), lisa(ROJO));                       // guarda
  poner({                                              // portadilla
    dibujar(ctx, _, izq) {
      fondo(ctx, BLANCO);
      const { x } = caja(izq);
      cartel(ctx, ['La Portal', 'Jam Band'], { x, y: 96, w: 330, h: 260, color: NEGRO, aire: 10, estira: 1.2 });
      pie(ctx, `Prosas de ${lib.autor}`, x, 1264, { cuerpo: 30 });
    },
  });
  poner(fotoDoble(f.frente, () => {}));
  poner(grito(['Donde más', 'vas a encontrar', 'una banda', 'que te haga', 'esta música'], ROJO, NEGRO));
  const entradas = [];
  poner(indice(lib, entradas));

  for (const cap of lib.capitulos) {
    entradas.push({ titulo: cap.titulo, bajada: larga(cap.fecha), pagina: P.length });
    poner(cap.flyer ? hojaDeFlyer(cap.flyer) : grito(cap.frente.split('|'), NEGRO, BLANCO), portadilla(cap));

    const textos = cap.textos.flatMap(hojasDeTexto);
    const citas = cap.citas.map((c, i) => grito(c.split('|'), i ? NEGRO : ROJO, i ? BLANCO : NEGRO));
    let cola = textos;
    if (cap.id === 'diciembre') {
      const [a, b, c, ...resto] = textos;
      cola = [a, fotoEntera(f.dia), b, copia(f.guitarras), c, fotoEntera(f.carrito),
        [fotoEntera(f.teclados), fotoEntera(f.platos)], ...resto, fotoEntera(f.abrazo),
        fotoDoble(f.roja), contactos([f.viola, f.saxos])].filter(Boolean);
    }
    const temas = temasDe(cap);
    if (temas && temas.length) cola.push(hojaDeTemas(temas));
    if (citas.length) cola.push(citas.shift());

    /* Las que van de a dos tienen que caer enfrentadas: si no toca, se
       adelanta la próxima suelta, y si no queda ninguna va una cita. */
    while (cola.length) {
      const enIzquierda = P.length % 2 === 1;
      if (!Array.isArray(cola[0]) || enIzquierda) { poner(cola.shift()); continue; }
      const i = cola.findIndex(x => !Array.isArray(x));
      if (i > 0) poner(cola.splice(i, 1)[0]);
      else poner(citas.shift() || lisa(NEGRO));
    }
    if (P.length % 2 === 0) poner(citas.shift() || lisa(NEGRO));
  }

  entradas.push({ titulo: 'La pared', bajada: `${lib.flyers.length} flyers, de 2024 al verano que viene`, pagina: P.length });
  poner(empapelado(lib.flyers));
  for (let i = 0; i < lib.flyers.length; i += 4) {
    poner(cuatro(lib.flyers.slice(i, i + 4), Math.floor((P.length + 1) / 2) % 2 === 1));
  }
  if (P.length % 2 === 1) poner(lisa(NEGRO));
  poner(colofon(lib), lisa(ROJO));
  /* La última hoja también tiene dos caras. */
  if (P.length % 2 === 1) poner(lisa(ROJO));

  return { paginas: P, entradas };
}

/** Lo que llevan todas: el número y la sombra del lomo. */
export function imprimir(ctx, paginas, n, foto) {
  const p = paginas[n], izq = n % 2 === 1;
  p.dibujar(ctx, foto, izq);
  if (p.folio) {
    ctx.fillStyle = p.oscura ? '#fff' : NEGRO;
    ctx.font = `38px ${GRITO}`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = izq ? 'left' : 'right';
    ctx.fillText(String(n + 1), izq ? CORTE : ANCHO - CORTE, ALTO - 44);
  }
  const s = ctx.createLinearGradient(izq ? ANCHO : 0, 0, izq ? ANCHO - 120 : 120, 0);
  s.addColorStop(0, 'rgba(0,0,0,.5)'); s.addColorStop(0.25, 'rgba(0,0,0,.2)'); s.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = s; ctx.fillRect(0, 0, ANCHO, ALTO);
}
