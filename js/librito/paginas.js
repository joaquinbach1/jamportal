/* ============================================================
   librito/paginas.js — qué va en cada hoja del libro
   ------------------------------------------------------------
   Arma la lista de páginas a partir de librito.json. La página 0 es la
   de la derecha apenas se abre la tapa: las pares van a la derecha y
   las impares a la izquierda. Cada capítulo arranca a la izquierda y va
   de a dos: una foto y, enfrente, un pasaje de la prosa. En las dos está
   el nombre de la jam y la fecha, con la estética de su flyer.

   Cada página es { fotos, dibujar(ctx, foto, izq, sola), zonas, folio }.
   `fotos` son los archivos que necesita y `zonas`, lo que responde al
   toque. En el celular van de a una (`sola`) y no aparecen las que son
   `soloDeADos`: las lisas y la mitad de lo que ocupa dos páginas. La que
   tiene `reel` es un video: el libro lo pasa ahí mismo, sobre el papel.
   ============================================================ */

import { ANCHO, ALTO, NEGRO, BLANCO, ROJO, GRITO, PROSA,
  cartel, tapar, encajar, granear, pie, componer, prosa } from './tinta.js';
import { MUNDOS, flyerEntero, paz } from './mundos.js';
import { esNavidad } from './navidad.js';

const CORTE = 64, LOMO = 96;       // márgenes de afuera y de adentro
const fecha = (iso, forma) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', forma);
const larga = iso => fecha(iso, { day: 'numeric', month: 'long', year: 'numeric' });
const diaYMes = iso => fecha(iso, { day: 'numeric', month: 'long' });
const caja = izq => ({ x: izq ? CORTE : LOMO, w: ANCHO - CORTE - LOMO });
const fondo = (ctx, c) => { ctx.fillStyle = c; ctx.fillRect(0, 0, ANCHO, ALTO); };
const autoria = f => [f.pie, f.credito && `Foto: ${f.credito}.`].filter(Boolean).join(' ');

/* ---------- hojas sueltas ---------- */

const lisa = color => ({ soloDeADos: true, dibujar: ctx => fondo(ctx, color) });

const grito = (renglones, fondoC = NEGRO, color = BLANCO) => ({
  dibujar(ctx, _, izq) {
    fondo(ctx, fondoC);
    const { x, w } = caja(izq);
    cartel(ctx, renglones, { x, y: 70, w, h: ALTO - 140, color, aire: 26, estira: 2.1 });
  },
});

/** La primera: el título y la foto donde están todos, entera. */
const primera = (lib, f) => ({
  fotos: [f.archivo],
  zonas: [{ x: 0, y: 560, w: ANCHO, h: 668, zoom: true }],
  dibujar(ctx, foto) {
    fondo(ctx, NEGRO);
    const x = LOMO, w = ANCHO - CORTE - LOMO;
    cartel(ctx, ['La Portal', 'Jam Band'], { x, y: 76, w, h: 430, color: ROJO, aire: 22, estira: 1.2 });
    tapar(ctx, foto(f.archivo), 0, 560, ANCHO, 668);
    pie(ctx, `Prosas de ${lib.autor}`, x, 1288, { color: '#fff', cuerpo: 32 });
    pie(ctx, esNavidad() ? '¡Felices fiestas!' : f.pie, x + w, 1288, { color: '#fff', cuerpo: esNavidad() ? 32 : 24, lado: 'right', w: 420 });
  },
});

/** Una foto que ocupa las dos páginas: cada una dibuja su mitad. */
const fotoDoble = (f, deAUna) => [0, 1].map(der => ({
  soloDeADos: !der,
  fotos: [f.archivo],
  dibujar(ctx, foto, izq, sola) {
    fondo(ctx, NEGRO);
    if (sola && deAUna) { deAUna(ctx, foto(f.archivo)); return; }
    ctx.save(); ctx.translate(-der * ANCHO, 0);
    tapar(ctx, foto(f.archivo), 0, 0, 2 * ANCHO, ALTO);
    ctx.restore();
    granear(ctx, 0, 0, ANCHO, ALTO, 0.14);
  },
}));

/* ---------- las hojas de una jam ---------- */

/** El nombre de la jam con la letra de su flyer y la fecha abajo. */
function rotulo(ctx, cap, m, { x, w, y, titulo, fechaC, cuerpo = m.cuerpo, lado = 'left' }) {
  ctx.save();
  ctx.textAlign = lado; ctx.textBaseline = 'alphabetic';
  const px = lado === 'left' ? x : x + w, nombre = m.mayus ? cap.titulo.toUpperCase() : cap.titulo;
  ctx.font = `800 ${cuerpo}px "${m.letra}"`;
  const c = Math.min(cuerpo, cuerpo * w / ctx.measureText(nombre).width);
  ctx.font = `800 ${c}px "${m.letra}"`;
  ctx.fillStyle = titulo; ctx.fillText(nombre, px, y);
  if (m.raya) { ctx.fillStyle = fechaC; ctx.globalAlpha = 0.5; ctx.fillRect(x, y + 24, w, 2); ctx.globalAlpha = 1; }
  ctx.font = `800 ${Math.max(25, cuerpo * 0.36)}px Outfit`;
  ctx.letterSpacing = '3px';
  ctx.fillStyle = fechaC;
  ctx.fillText((cap.bajada || larga(cap.fecha)).toUpperCase(), px, y + Math.max(44, cuerpo * 0.6) + (m.raya ? 22 : 0));
  ctx.letterSpacing = '0px';
  ctx.restore();
}

/** Lo que llevan abajo las fotos: qué jam es y quién la sacó. */
function epigrafe(ctx, cap, m, f, izq) {
  const s = ctx.createLinearGradient(0, ALTO - 330, 0, ALTO);
  s.addColorStop(0, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.82)');
  ctx.fillStyle = s; ctx.fillRect(0, ALTO - 330, ANCHO, 330);
  const { x, w } = caja(izq);
  if (f.nombre) {
    /* Los retratos: el nombre abajo a la derecha, y la jam del otro lado. */
    rotulo(ctx, { titulo: f.nombre, bajada: `Foto: ${f.credito}` }, { ...m, raya: false },
      { x: x + w * 0.4, w: w * 0.6, y: ALTO - 108, titulo: '#fff', fechaC: '#fff', cuerpo: m.cuerpo * 0.8, lado: 'right' });
    rotulo(ctx, cap, { ...m, raya: false }, { x, w: w * 0.36, y: ALTO - 108, titulo: '#fff', fechaC: '#fff', cuerpo: m.cuerpo * 0.4 });
    return;
  }
  rotulo(ctx, cap, { ...m, raya: false }, { x, w: w * 0.72, y: ALTO - 108, titulo: '#fff', fechaC: '#fff', cuerpo: m.cuerpo * 0.7 });
  pie(ctx, autoria(f), x + w, ALTO - 64, { color: '#fff', lado: 'right', cuerpo: 24, w: 360 });
}

const hojaDeFoto = (cap, m, f) => ({
  fotos: [f.archivo],
  dibujar(ctx, foto, izq) {
    fondo(ctx, m.papel);
    tapar(ctx, foto(f.archivo), 0, 0, ANCHO, ALTO);
    granear(ctx, 0, 0, ANCHO, ALTO, 0.14);
    epigrafe(ctx, cap, m, f, izq);
  },
});

const hojaDeTexto = (cap, m, t, pasaje, avance) => {
  const [desde, hasta] = m.texto, c = { ...m, ...(m.tintas && m.tintas(avance)) };
  const compuesto = componer(pasaje.texto, { ancho: ANCHO - CORTE - LOMO, alto: hasta - desde });
  return {
    folio: true, tintaFolio: m.folio || c.fecha, fotos: m.fotos,
    dibujar(ctx, foto, izq) {
      m.fondo(ctx, avance, foto);
      granear(ctx, 0, 0, ANCHO, ALTO, 0.1);
      const { x, w } = caja(izq);
      rotulo(ctx, cap, m, { x, w, y: m.nombre, titulo: c.titulo, fechaC: c.fecha });
      prosa(ctx, compuesto, x, desde + (hasta - desde - compuesto.alto) * 0.36, c.tinta);
    },
  };
};

const hojaDeFlyer = cap => ({
  fotos: [cap.flyer.archivo],
  dibujar(ctx, foto) { flyerEntero(ctx, foto(cap.flyer.archivo)); },
});

/** La jam que no tuvo flyer: uno hecho con una foto de esa noche. */
const hojaDeAfiche = (cap, m, f) => ({
  fotos: [f.archivo],
  dibujar(ctx, foto) {
    m.fondo(ctx, 0.55, foto);
    rotulo(ctx, cap, m, { x: CORTE, w: ANCHO - 2 * CORTE, y: m.nombre, titulo: m.titulo, fechaC: m.fecha });
    ctx.save();
    ctx.beginPath(); ctx.arc(500, 640, 400, 0, 7); ctx.clip();
    tapar(ctx, foto(f.archivo), 100, 60, 800, 1088);
    ctx.restore();
    paz(ctx, 500, 640, 400, m.titulo, 28);
    granear(ctx, 0, 0, ANCHO, ALTO, 0.12);
    pie(ctx, autoria(f), ANCHO - CORTE, m.nombre + 52, { color: m.tinta, cuerpo: 24, lado: 'right' });
  },
});

const portadilla = (cap, m) => ({
  fotos: m.fotos,
  dibujar(ctx, foto, izq) {
    m.portada(ctx, foto);
    granear(ctx, 0, 0, ANCHO, ALTO, 0.1);
    const { x, w } = caja(izq);
    let y = 96;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = m.portadaC || m.titulo;
    for (const r of cap.cartel.map(q => (m.mayus ? q.toUpperCase() : q))) {
      ctx.font = `800 100px "${m.letra}"`;
      const c = Math.min(270, 100 * w / ctx.measureText(r).width);
      ctx.font = `800 ${c}px "${m.letra}"`;
      const a = ctx.measureText(r);
      y += a.actualBoundingBoxAscent;
      ctx.fillText(r, x, y);
      y += c * 0.16;
    }
    ctx.fillStyle = m.fecha; ctx.font = '800 44px Outfit'; ctx.letterSpacing = '4px';
    ctx.fillText(larga(cap.fecha).toUpperCase(), x, y + 40);
    ctx.letterSpacing = '0px';
    const e = cap.textos[0];
    pie(ctx, `Escrito el ${fecha(e.escrito, { weekday: 'long' })} ${diaYMes(e.escrito)}, a las ${e.hora}`,
      x, y + 92, { color: m.tinta, cuerpo: 32, w });
  },
});

/* ---------- el reel ---------- */

/** Los fotogramas del reel, como una plancha de contactos. */
const plancha = (cap, m) => ({
  soloDeADos: true,
  fotos: [cap.reel.tira],
  dibujar(ctx, foto) {
    fondo(ctx, NEGRO);
    const x = CORTE, w = ANCHO - 2 * CORTE;
    const img = foto(cap.reel.tira), alto = w * 1268 / 976;
    if (img) ctx.drawImage(img, x, 60, w, alto);
    granear(ctx, 0, 0, ANCHO, ALTO, 0.12);
    rotulo(ctx, cap, { ...m, raya: false }, { x, w, y: ALTO - 78, titulo: '#fff', fechaC: '#fff', cuerpo: Math.min(m.cuerpo * 0.6, 62) });
  },
});

/** El reel de esa noche. Quieto muestra un cuadro y el botón; `cine` lo
    pone el libro mientras lo pasa: { video, estado }. */
const hojaDeReel = (cap, m) => ({
  fotos: [cap.reel.foto],
  reel: cap.reel.video,
  cine: null,
  zonas: [{ x: 200, y: 0, w: ANCHO - 400, h: ALTO, reel: true }],
  dibujar(ctx, foto, izq) {
    const { video, estado } = this.cine || {};
    fondo(ctx, NEGRO);
    if (video && video.readyState > 1 && !video.ended) {
      const e = ANCHO / video.videoWidth, alto = video.videoHeight * e;
      ctx.drawImage(video, 0, (ALTO - alto) / 2, ANCHO, alto);
    } else tapar(ctx, foto(cap.reel.foto), 0, 0, ANCHO, ALTO);
    if (estado === 'pasa') return;

    epigrafe(ctx, cap, m, {}, izq);
    const cx = ANCHO / 2, cy = ALTO * 0.68, r = 112;
    ctx.fillStyle = ROJO;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(cx - 36, cy - 58); ctx.lineTo(cx + 66, cy); ctx.lineTo(cx - 36, cy + 58); ctx.fill();
    const dice = { trae: 'Trayendo el video…', quieto: 'Seguir', falla: 'No pude traer el video' }[estado] || 'Ver el reel';
    ctx.font = '800 40px Outfit'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 18;
    ctx.fillText(dice, cx, cy + r + 66);
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  },
});

/* ---------- los temas de esa noche: solo con cuenta ---------- */

const hojaDeCita = (cap, m) => ({
  dibujar(ctx, _, izq) {
    fondo(ctx, m.titulo);
    const { x, w } = caja(izq);
    cartel(ctx, cap.cita.split('|'), { x, y: 80, w, h: ALTO - 160, color: m.papel, aire: 26, estira: 2 });
  },
});

const hojaDeTemas = (cap, m, temas) => ({
  folio: true, tintaFolio: m.fecha,
  dibujar(ctx, _, izq) {
    fondo(ctx, m.papel);
    const { x, w } = caja(izq);
    rotulo(ctx, cap, { ...m, raya: false }, { x, w, y: 150, titulo: m.titulo, fechaC: m.fecha });
    const cols = temas.length > 22 ? 2 : 1;
    const filas = Math.ceil(temas.length / cols);
    const paso = Math.min(46, 930 / filas), an = (w - 36 * (cols - 1)) / cols;
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    temas.forEach((t, i) => {
      const cx = x + Math.floor(i / filas) * (an + 36), cy = 300 + (i % filas) * paso;
      ctx.font = `${t.bloque ? 800 : 500} ${paso * 0.62}px ${PROSA}`;
      ctx.fillStyle = t.bloque ? m.acento : m.tinta;
      let s = t.texto;
      while (ctx.measureText(s).width > an && s.length > 4) s = s.slice(0, -2).trimEnd() + '…';
      ctx.fillText(s, cx, cy);
    });
  },
});

/* ---------- la pared ---------- */

const azar = n => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v); };

const empapelado = flyers => [0, 1].map(der => ({
  soloDeADos: !der,
  fotos: flyers.map(f => f.chico),
  dibujar(ctx, foto, izq, sola) {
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
    if (sola) cartel(ctx, ['La', 'pared'], { x: LOMO, y: 90, w: ANCHO - LOMO - CORTE, h: ALTO - 180, color: ROJO, estira: 1.2, aire: 30 });
    else cartel(ctx, [der ? 'pared' : 'La'], der
      ? { x: 40, y: 330, w: ANCHO - 100, h: 700, color: ROJO, estira: 2.4 }
      : { x: 330, y: 330, w: 610, h: 700, color: ROJO, estira: 2.4 });
  },
}));

/** De a una página la foto va entera, para que no falte nadie. */
const ultima = f => fotoDoble(f, (ctx, img) => {
  tapar(ctx, img, 0, 300, ANCHO, 668);
  pie(ctx, f.pie, LOMO, 1030, { color: '#fff', cuerpo: 34 });
});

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

const ALTO_FRANJA = ALTO / 5;

const indice = entradas => ({
  dibujar(ctx, _, izq) {
    const { x, w } = caja(izq);
    entradas.forEach((e, i) => {
      const y = i * ALTO_FRANJA, m = e.mundo;
      ctx.fillStyle = m.papel; ctx.fillRect(0, y, ANCHO, ALTO_FRANJA + 1);
      rotulo(ctx, e, { ...m, raya: false }, { x, w: w - 130, y: y + 142, titulo: m.titulo, fechaC: m.fecha });
      ctx.fillStyle = m.fecha; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
      ctx.font = '800 60px Outfit'; ctx.fillText(String(e.pagina + 1), x + w, y + 142);
    });
  },
  get zonas() { return entradas.map((e, i) => ({ x: 0, y: i * ALTO_FRANJA, w: ANCHO, h: ALTO_FRANJA, ir: e.pagina })); },
});

const colofon = lib => ({
  dibujar(ctx, _, izq) {
    fondo(ctx, BLANCO);
    const { x, w } = caja(izq);
    const partes = [['Prosas', lib.autor], ['Fotos', 'Alfon y otros'], ['Flyers', 'Portal Bosque']];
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

  poner(primera(lib, f.todos));
  poner(fotoDoble(f.frente));
  poner(grito(['Donde más', 'vas a encontrar', 'una banda', 'que te haga', 'esta música'], ROJO, NEGRO));
  /* Quienes cantaron y tocaron, uno por página. Si son impares, una lisa
     mantiene los pares: el capítulo que sigue arranca a la izquierda. */
  const quienes = (cap, m) => {
    const hojas = (cap.quienes || []).map(id => hojaDeFoto(cap, m, f[id]));
    return hojas.length % 2 ? [...hojas, lisa(m.papel)] : hojas;
  };
  const entradas = [];
  poner(indice(entradas));

  for (const cap of lib.capitulos) {
    const m = MUNDOS[cap.id];
    /* Una jam sin prosa: su flyer y las fotos, entre dos capítulos. */
    if (cap.antes) {
      const n = { papel: NEGRO, letra: 'Outfit', cuerpo: 86 };
      poner(hojaDeFlyer(cap.antes), hojaDeFoto(cap.antes, n, f[cap.antes.foto]), quienes(cap.antes, n));
    }
    entradas.push({ titulo: cap.titulo, fecha: cap.fecha, pagina: P.length, mundo: m });
    poner(cap.flyer ? hojaDeFlyer(cap) : hojaDeAfiche(cap, m, f[cap.afiche]), portadilla(cap, m));
    if (cap.reel) poner(plancha(cap, m), hojaDeReel(cap, m));

    const pasajes = cap.textos.flatMap(t => t.pasajes.map(p => [t, p]));
    pasajes.forEach(([t, p], i) => poner(
      hojaDeFoto(cap, m, f[p.foto]),
      hojaDeTexto(cap, m, t, p, i / (pasajes.length - 1)),
    ));

    poner(quienes(cap, m));

    const temas = temasDe(cap);
    if (temas && temas.length) poner(hojaDeCita(cap, m), hojaDeTemas(cap, m, temas));
  }

  entradas.push({ titulo: 'La pared', bajada: `${lib.flyers.length} flyers`, pagina: P.length,
    mundo: { papel: NEGRO, titulo: ROJO, fecha: BLANCO, letra: 'League Gothic', cuerpo: 110 } });
  poner(empapelado(lib.flyers));
  for (let i = 0; i < lib.flyers.length; i += 4) {
    poner(cuatro(lib.flyers.slice(i, i + 4), Math.floor((P.length + 1) / 2) % 2 === 1));
  }
  if (P.length % 2 === 1) poner(lisa(NEGRO));
  poner(colofon(lib));
  /* Termina con todos, a dos páginas; atrás queda la guarda. */
  poner(ultima(f.todos), lisa(ROJO));

  return { paginas: P, entradas };
}

/** Lo que llevan todas: el número y la sombra del lomo. */
export function imprimir(ctx, paginas, n, foto, sola) {
  const p = paginas[n], izq = !sola && n % 2 === 1;
  p.dibujar(ctx, foto, izq, sola);
  if (p.folio) {
    ctx.fillStyle = p.tintaFolio || (p.oscura ? '#fff' : NEGRO);
    ctx.font = p.tintaFolio ? '800 30px Outfit' : `38px ${GRITO}`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = izq ? 'left' : 'right';
    ctx.fillText(String(n + 1), izq ? CORTE : ANCHO - CORTE, ALTO - 44);
  }
  const s = ctx.createLinearGradient(izq ? ANCHO : 0, 0, izq ? ANCHO - 120 : 120, 0);
  s.addColorStop(0, 'rgba(0,0,0,.5)'); s.addColorStop(0.25, 'rgba(0,0,0,.2)'); s.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = s; ctx.fillRect(0, 0, ANCHO, ALTO);
}
