/* ============================================================
   views/librito.js — La Portal Jam Band
   ------------------------------------------------------------
   Se entra por el aro de luces del escenario, que se abre al bajar.
   Después, un mundo por jam: los colores salen de su flyer y las
   cosas que se mueven, de la prosa. Al final, la pared empapelada
   con todos los flyers.

   La lista de temas sale de la jam misma y no del librito, así que
   si alguien la corrige, acá también queda corregida. Quien lee sin
   cuenta no tiene las jams: ve todo lo demás.
   ============================================================ */

import { store } from '../store.js';
import { h, clear, fechaLinda } from '../ui.js';
import { libritoLeido, leerLibrito, urlDeFoto } from '../librito.js';
import { conGestos } from '../librito-gestos.js';

/* Qué dejó abierto quien lee: si alguien edita una jam la vista se
   redibuja, y no tiene por qué cerrárselo. */
const abiertas = new Set();
let enjabonado = false;

const quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const entre = (v, a, b) => Math.min(b, Math.max(a, v));

/** Las prosas vienen de WhatsApp, con su formato: *negrita* y ~tachado~. */
const conFormato = texto => texto.split(/(\*[^*\n]+\*|~[^~\n]+~)/).map(t =>
  /^\*.+\*$/.test(t) ? h('b', {}, t.slice(1, -1))
    : /^~.+~$/.test(t) ? h('s', {}, t.slice(1, -1))
      : t);

const fecha = (iso, forma) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', forma);
const diaYMes = iso => fecha(iso, { day: 'numeric', month: 'long' });

function alVer(nodo, hacer, margen) {
  const ojo = new IntersectionObserver(vistos => {
    if (!vistos.some(v => v.isIntersecting)) return;
    ojo.disconnect();
    hacer(nodo);
  }, { rootMargin: margen });
  ojo.observe(nodo);
}

/* ---------- fotos ---------- */

/* Se bajan al acercarse, no todas juntas: desde el celular, con datos,
   abrir el librito no tiene por qué costar todos los megas. */
function imagen(foto, alt, archivo = foto.archivo) {
  const img = h('img', { alt, width: foto.ancho, height: foto.alto });
  alVer(img, () => { img.src = urlDeFoto(archivo); }, '600px');
  return img;
}

function ampliar(foto) {
  const antes = document.activeElement;
  const cerrar = () => {
    capa.remove();
    document.removeEventListener('keydown', tecla);
    window.removeEventListener('hashchange', cerrar);
    if (antes) antes.focus({ preventScroll: true });
  };
  const tecla = e => { if (e.key === 'Escape') cerrar(); };
  const boton = h('button.lib-cerrar', { 'aria-label': 'Cerrar' }, '✕');
  const jam = foto.fecha && store.jam(foto.jam);
  const capa = h('div.lib-ampliada', {
    onclick: cerrar, role: 'dialog', 'aria-modal': 'true', 'aria-label': foto.pie,
  }, imagen(foto, foto.pie),
    foto.fecha ? h('p', {}, `${foto.pie}, ${fecha(foto.fecha, { day: 'numeric', month: 'long', year: 'numeric' })}. `,
      jam ? h('a', { href: '#/jams/' + jam.id }, 'Abrir la jam') : null) : null,
    boton);
  document.body.appendChild(capa);
  document.addEventListener('keydown', tecla);
  window.addEventListener('hashchange', cerrar);
  boton.focus();
}

const RAZON = { luna: 1, huevo: 0.72, ventana: 0.8 };

function figura(f, clase = '') {
  const razon = RAZON[f.forma] || f.ancho / f.alto;
  const img = imagen(f, f.pie);
  if (f.foco) img.style.objectPosition = f.foco;
  return h('figure' + clase, { style: { flex: `${100 * razon} 1 0` } },
    h('button.lib-foto' + (f.forma ? '.' + f.forma : ''), {
      title: 'Ver entera', style: { aspectRatio: String(razon) }, onclick: () => ampliar(f),
    }, img),
    h('figcaption', {}, f.pie, ' ', h('span', {}, `La compartió ${f.credito}.`)));
}

/** Las dos versiones de la foto de los teclados: la verdadera y la de los
    platos. Se pasa de una a la otra con espuma. */
function lavado([antes, despues]) {
  const texto = () => (enjabonado ? 'Enjuagar' : 'Enjabonar');
  const pie = () => (enjabonado ? despues : antes);
  const cap = h('figcaption');
  const decir = () => clear(cap).append(pie().pie + ' ',
    h('span', {}, enjabonado ? `Montaje que compartió ${despues.credito}.` : `La compartió ${antes.credito}.`));
  const boton = h('button.lib-jabon', { onclick: () => {
    enjabonado = !enjabonado;
    caja.classList.toggle('sucia', !enjabonado);
    boton.textContent = texto();
    decir();
  } }, texto());
  const caja = h('div.lib-pileta', { style: { aspectRatio: `${antes.ancho} / ${antes.alto}` } },
    imagen(antes, antes.pie),
    h('div.lib-limpia', {}, imagen(despues, despues.pie)),
    h('div.lib-burbujas', { 'aria-hidden': 'true' }, Array.from({ length: 16 }, (_, i) => {
      const b = h('i');
      b.style.setProperty('--x', `${(i * 41) % 96}%`);
      b.style.setProperty('--t', `${14 + (i * 23) % 46}px`);
      b.style.setProperty('--d', `${(i * 7) % 13 / 10}s`);
      return b;
    })), boton);
  caja.classList.toggle('sucia', !enjabonado);
  decir();
  return h('figure.lib-lavado', {}, caja, cap);
}

/* ---------- lo que se tocó ---------- */

function listaDeTemas(cap) {
  const jam = store.jam(cap.jam);
  if (!jam) return null;                 // la borraron: queda la prosa
  const nombre = id => {
    const s = store.song(id);
    return s ? [s.titulo, s.artista ? h('span', {}, ' ' + s.artista) : null] : ['?'];
  };

  let n = 0;
  const filas = (jam.items || []).map(it => {
    if (it.tipo === 'bloque') return h('li.lib-bloque', {}, it.label || '');
    if (it.tipo === 'break') return h('li.lib-bloque', {}, it.label || 'Break');
    n++;
    return it.tipo === 'medley'
      ? h('li', {}, it.titulo || 'Medley',
          h('ul', {}, (it.songs || []).map(x => h('li', {}, nombre(x.songId)))))
      : h('li', {}, nombre(it.songId));
  });
  if (!n) return null;

  return h('details.lib-temas', {
    open: abiertas.has(cap.id),
    ontoggle: e => { e.currentTarget.open ? abiertas.add(cap.id) : abiertas.delete(cap.id); },
  },
    h('summary', {}, `Los ${n} temas de esa noche`),
    h('ul', {}, filas),
    h('a.lib-ir', { href: '#/jams/' + jam.id }, 'Abrir la jam'));
}

/* ---------- lo que se mueve en cada mundo ---------- */

const elipses = () => h('div.lib-carrete', {
  html: '<svg viewBox="-100 -100 200 200">' + [96, 84, 72, 60, 48, 36, 24, 12].map(r =>
    `<ellipse rx="${r * 0.66}" ry="${r}"/>`).join('') + '</svg>',
});

const FONDO = {
  agosto: () => [elipses(), elipses()],
  septiembre: () => [h('div.lib-sol')],
  diciembre: () => [h('div.lib-pelota')],
};

const REMATE = {
  /* Cinco velas que se van apagando al bajar, y quién queda mirando. */
  junio: () => h('div.lib-velas', { 'aria-hidden': 'true' },
    Array.from({ length: 5 }, () => h('div.lib-vela', {}, h('i'))),
    [[8, 30], [31, 74], [57, 22], [82, 60]].map(([x, y]) =>
      h('div.lib-ojos', { style: { left: x + '%', top: y + '%' } }, h('i'), h('i')))),
  diciembre: () => h('div.lib-crater', { 'aria-hidden': 'true' }),
};

/* ---------- las partes ---------- */

function tapa(lib) {
  const angosta = window.innerWidth < window.innerHeight;
  const foto = angosta ? lib.portada.alta : lib.portada.ancha;
  const [fx, fy] = foto.foco;
  const img = imagen(foto, '');
  img.style.objectPosition = img.style.transformOrigin = `${fx}% ${fy}%`;
  const hueco = h('div.lib-hueco', {}, img);
  const vuelta = h('div.lib-vuelta', {
    style: { left: fx + '%', top: fy + '%' }, role: 'img', 'aria-label': lib.vuelta,
    html: '<svg viewBox="-120 -120 240 240" aria-hidden="true"><path id="libAro" fill="none" '
      + 'd="M0-104a104 104 0 1 1-.01 0"/><text><textPath href="#libAro" textLength="640"></textPath></text></svg>',
  });
  vuelta.querySelector('textPath').textContent = lib.vuelta + ' ☾ ';

  const palabras = lib.titulo.split(' ');
  const escena = h('div.lib-escena', {}, hueco, vuelta,
    h('h1', { 'aria-label': lib.titulo }, palabras.map((p, i) => h('span', { 'aria-hidden': 'true', class: 'p' + i }, p + ' '))),
    h('div.lib-abajo', {},
      h('p', {}, 'Prosas de ' + lib.autor),
      h('button', { onclick: () => {
        const alto = caja.offsetHeight - escena.offsetHeight;
        window.scrollTo({ top: caja.getBoundingClientRect().top + scrollY + alto, behavior: quieto() ? 'auto' : 'smooth' });
      } }, `Entrar ${lib.entrada}`)));
  const caja = h('header.lib-tapa', {}, escena);

  caja.mover = () => {
    const W = escena.clientWidth, H = escena.clientHeight;
    if (!W) return;
    const p = quieto() ? 0 : entre(-(caja.getBoundingClientRect().top - escena.offsetTop) / (caja.offsetHeight - H || 1), 0, 1);
    const q = p * p * (3 - 2 * p);
    const r0 = Math.min(W * 0.33, H * 0.235);
    const aro = Math.max(W, H * foto.ancho / foto.alto) * foto.aro;   // el radio del aro en pantalla, sin zoom
    const zoom = r0 / aro;
    hueco.style.clipPath = `circle(${r0 + (Math.hypot(W, H) - r0) * q ** 1.6}px at ${fx}% ${fy}%)`;
    img.style.transform = `scale(${zoom + (1 - zoom) * q})`;
    vuelta.style.width = vuelta.style.height = `${r0 * 2.42}px`;
    vuelta.style.transform = `translate(-50%, -50%) scale(${1 + q * 3}) rotate(${p * 200}deg)`;
    vuelta.style.opacity = 1 - q * 1.6;
    escena.style.setProperty('--abre', q);
  };
  return caja;
}

function indice(lib) {
  const irA = id => () => document.getElementById('librito-' + id)
    .scrollIntoView({ behavior: quieto() ? 'auto' : 'smooth' });
  return h('nav.lib-indice', { 'aria-label': 'Capítulos' },
    lib.capitulos.map(c => h('button.' + c.id, { onclick: irA(c.id) },
      h('b', {}, c.frase), h('span', {}, `${c.titulo}, ${diaYMes(c.fecha)}`))),
    h('button.pared', { onclick: irA('pared') },
      h('b', {}, 'La pared'), h('span', {}, `${lib.flyers.length} flyers, de 2024 al verano que viene`)));
}

function bloque(b, t) {
  if (b.fotos) return h('div.lib-fotos' + (b.fotos.length === 1 ? '.sola' : ''), {}, b.fotos.map(f => figura(f)));
  if (b.lavado) return lavado(b.lavado);
  return [b.flota ? figura(b.flota, '.lib-flota') : null,
    h('p', {}, conGestos(b.p, t.gestos, conFormato))];
}

function mundo(cap) {
  const fondo = FONDO[cap.id], remate = REMATE[cap.id];
  return h('section.lib-mundo.' + cap.id, { id: 'librito-' + cap.id },
    fondo ? h('div.lib-fondo', { 'aria-hidden': 'true' }, h('div.lib-pegado', {}, fondo())) : null,
    h('div.lib-cabeza', {},
      h('div', {}, h('h2', {}, cap.titulo), h('p', {}, fechaLinda(cap.fecha))),
      cap.flyer ? h('button.lib-flyer', { title: 'Ver el flyer', onclick: () => ampliar(cap.flyer) },
        imagen(cap.flyer, 'Flyer: ' + cap.flyer.pie)) : null),
    cap.textos.map(t => h('article.lib-texto', {},
      h('p.lib-cuando', {}, `Escrito el ${fecha(t.escrito, { weekday: 'long' })} ${diaYMes(t.escrito)}, a las ${t.hora}`),
      t.bloques.map(b => bloque(b, t)))),
    cap.id === 'junio' ? remate() : null,
    listaDeTemas(cap),
    cap.id !== 'junio' && remate ? remate() : null);
}

/* Los flyers van pegados uno contra otro, cada uno en la columna que
   venga más corta: así quedan en orden de fecha y sin huecos. */
function pared(lib) {
  const n = window.innerWidth < 600 ? 2 : window.innerWidth < 1100 ? 4 : 6;
  const cols = Array.from({ length: n }, () => ({ alto: 0, nodo: h('div') }));
  for (const f of lib.flyers) {
    const c = cols.reduce((a, b) => (b.alto < a.alto - 0.01 ? b : a));
    c.alto += f.alto / f.ancho;
    c.nodo.appendChild(h('button', {
      title: `${f.pie}, ${diaYMes(f.fecha)}`, onclick: () => ampliar(f),
    }, imagen(f, `${f.pie}, ${diaYMes(f.fecha)}`, f.chico)));
  }
  return h('section.lib-pared', { id: 'librito-pared' },
    h('h2', {}, 'La pared'), h('div.lib-papeles', {}, cols.map(c => c.nodo)));
}

/* ---------- el librito ---------- */

function dibujar(lib) {
  const portada = tapa(lib);
  const mundos = lib.capitulos.map(mundo);
  const raiz = h('div.librito', {}, portada, indice(lib), mundos, pared(lib));

  /* Todo lo que se mueve al bajar pasa por acá, una vez por cuadro. */
  const velas = [...raiz.querySelectorAll('.lib-vela')];
  const cajaVelas = raiz.querySelector('.lib-velas');
  let pedido = false;
  const mover = () => {
    pedido = false;
    if (!raiz.isConnected) { window.removeEventListener('scroll', pedir); window.removeEventListener('resize', pedir); return; }
    const H = window.innerHeight;
    portada.mover();
    for (const m of mundos) {
      const r = m.getBoundingClientRect();
      if (r.bottom < -H || r.top > 2 * H) continue;
      const p = entre(-r.top / (r.height - H), 0, 1);
      m.style.setProperty('--p', p.toFixed(4));
      /* El sol baja hasta casi tocar el agua y vuelve a subir. */
      m.style.setProperty('--sol', Math.sin(Math.PI * entre(p * 1.15, 0, 1)).toFixed(4));
      /* La pelota pica en cada escalón, hasta que se la traga el cráter. */
      m.style.setProperty('--pica', Math.abs(Math.sin(p * Math.PI * 14)).toFixed(4));
      m.style.setProperty('--cabe', entre((1 - p) * 40, 0, 1).toFixed(4));
    }
    if (cajaVelas) {
      const r = cajaVelas.getBoundingClientRect();
      const apagadas = quieto() ? 3 : Math.floor(entre((H * 0.72 - r.top) / (H * 0.5), 0, 1) * 5.99);
      velas.forEach((v, i) => v.classList.toggle('apagada', i < apagadas));
      cajaVelas.classList.toggle('a-oscuras', apagadas >= 5);
    }
  };
  const pedir = () => { if (!pedido) { pedido = true; requestAnimationFrame(mover); } };
  window.addEventListener('scroll', pedir, { passive: true });
  window.addEventListener('resize', pedir);
  requestAnimationFrame(mover);

  raiz.querySelectorAll('.g').forEach(g => alVer(g, x => x.classList.add('viva'), '0px 0px -22% 0px'));
  return raiz;
}

export function vistaLibrito() {
  if (libritoLeido()) return dibujar(libritoLeido());

  const cont = h('div', {}, h('p.dim', {}, 'Abriendo el librito…'));
  const traer = () => leerLibrito()
    .then(lib => clear(cont).appendChild(dibujar(lib)))
    .catch(err => {
      console.error(err);
      clear(cont).appendChild(h('div.empty', {},
        h('b', {}, 'No pude abrir el librito'),
        h('div', {}, 'Puede ser la conexión. Probá de nuevo en un rato.'),
        h('button.btn.sm', { style: { marginTop: '12px' }, onclick: traer }, 'Reintentar')));
    });
  traer();
  return cont;
}
