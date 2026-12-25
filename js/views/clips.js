/* ============================================================
   views/clips.js — los clips de una jam
   ------------------------------------------------------------
   Todos los videos de la noche agrupados por tema, con filtros
   para encontrar los que sirven. El video se ve desde Drive.
   ============================================================ */

import { store, norm } from '../store.js';
import { h, clear, modal, select, fechaLinda } from '../ui.js';
import { clipsLeidos, contarClips, cuantosClips, jamsConClips, traerClips, enDrive, paraVerAca } from '../clips.js';

const SIN = 'Sin identificar';
const VACIO = { texto: '', canta: '', reel: '', mood: '', muestra: '', orden: '' };

/* Afuera de la vista: si alguien edita una jam la pantalla se redibuja
   sola, y los filtros no tienen por qué perderse. */
let filtros = { ...VACIO };
let deQueJam = null;

const mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
const cuantos = n => (n === 1 ? '1 clip' : `${n} clips`);
const tiempo = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function titulo(c) {
  if (c.estado === 'no se ve') return mayus(c.muestra);
  if (c.estado === 'sin identificar') return SIN;
  return c.canta + (c.estado === 'dudoso' ? ' (a confirmar)' : '');
}

const cantan = c => [c.estado === 'sin identificar' ? SIN : c.canta, ...c.tambien].filter(Boolean);

const buscable = c => norm([c.archivo, titulo(c), c.tambien, c.otros, c.tema, c.mood, c.muestra, c.motivo,
  c.momentos.map(m => m.texto)].flat(2).join(' '));

/** Los valores que hay, con cuántos clips tiene cada uno. */
function opciones(clips, de, todos) {
  const cuenta = new Map();
  for (const c of clips) for (const v of new Set(de(c))) cuenta.set(v, (cuenta.get(v) || 0) + 1);
  return [{ value: '', label: todos },
    ...[...cuenta].sort((a, b) => a[0].localeCompare(b[0], 'es'))
      .map(([v, n]) => ({ value: v, label: `${mayus(v)} (${n})` }))];
}

function foto(c) {
  return c.foto
    ? h('img', { src: c.foto, alt: '', loading: 'lazy' })
    : h('span.clip-sinfoto', {}, c.archivo);
}

/* ---------- el detalle ---------- */
function abrir(lista, i) {
  const c = lista[i];
  const dato = (nombre, valor) => (valor ? [h('dt', {}, nombre), h('dd', {}, valor)] : null);

  /* El reproductor de Drive va directo: ya trae su botón de play, y ponerle
     otro adelante obligaría a tocar dos veces. La miniatura queda detrás
     mientras carga. */
  const pantalla = h('div.clip-pantalla', c.foto ? { style: { backgroundImage: `url("${c.foto}")` } } : {},
    h('iframe', { src: paraVerAca(c), title: `Clip ${c.archivo}`, allow: 'autoplay; fullscreen', allowFullscreen: true }));

  const m = modal({
    title: titulo(c),
    wide: true,
    body: h('div.clip-detalle', {},
      pantalla,
      h('div', {},
        h('dl', {},
          dato('Tema aproximado', c.tema),
          dato('También cantan', c.tambien.join(', ')),
          dato('Aparecen', c.otros.join(', ')),
          dato('Muestra', c.muestra),
          dato('Mood', c.mood.join(', ')),
          dato('Para el reel', `${c.reel}, ${c.puntaje}/10`),
          dato('Archivo', c.archivo)),
        h('p', {}, c.motivo),
        h('ol', {}, c.momentos.map(x => h('li', {}, h('b', {}, tiempo(x.seg)), h('span', {}, x.texto)))))),
    footer: [
      h('button.btn.ghost', { disabled: i === 0, onclick: () => abrir(lista, i - 1) }, '‹ Anterior'),
      h('button.btn.ghost', { disabled: i === lista.length - 1, onclick: () => abrir(lista, i + 1) }, 'Siguiente ›'),
      h('a.btn.primary', { href: enDrive(c), target: '_blank', rel: 'noopener' }, 'Abrir en Drive'),
    ],
  });
  m.box.classList.add('clip-modal');
}

function tarjeta(c, lista) {
  return h('button.clip', { onclick: () => abrir(lista, lista.indexOf(c)) },
    h('span.clip-foto', {}, foto(c),
      h('span.clip-puntaje' + (c.reel === 'sí' ? '.si' : ''), { title: `Para el reel: ${c.reel}` }, c.puntaje)),
    h('b', {}, titulo(c)),
    c.tambien.length ? h('small', {}, 'con ' + c.tambien.join(', ')) : null,
    h('small', {}, c.mood.join(', ')));
}

/* ---------- la pantalla ---------- */
/** Desde el menú: la última jam con clips, y arriba para cambiar a otra. */
let elegida = null;
export function vistaMenuClips() {
  const nodo = h('div');
  const pintar = () => {
    const jams = jamsConClips();
    if (!jams.length) {
      clear(nodo).append(h('div.page-head', {}, h('h1', {}, 'Clips')),
        h('div.empty', {}, h('b', {}, 'Todavía no hay clips cargados')));
      return;
    }
    if (!jams.some(j => j.id === elegida)) elegida = jams[0].id;
    clear(nodo).appendChild(vistaClips(elegida, h('div.titulo-jam', {},
      h('h1', {}, 'Clips'),
      select(jams.map(j => ({ value: j.id, label: `${j.nombre || 'Jam sin nombre'} (${cuantosClips(j.id)})` })), {
        value: elegida, 'aria-label': 'De qué jam', class: 'clips-jam',
        onchange: e => { elegida = e.target.value; pintar(); },
      }))));
  };
  if (jamsConClips().length) pintar();
  else { nodo.appendChild(h('p.dim', {}, 'Trayendo los clips…')); contarClips().then(pintar); }
  return nodo;
}

export function vistaClips(jamId, cabecera = null) {
  const jam = store.jam(jamId);
  if (!jam) {
    return h('div.empty', {}, h('b', {}, 'No encontramos esa jam'),
      h('a.btn.sm', { href: '#/jams', style: { marginTop: '12px' } }, 'Volver a Jams'));
  }
  if (deQueJam !== jamId) { filtros = { ...VACIO }; deQueJam = jamId; }

  const cuenta = h('p.sub', {}, [jam.fecha && fechaLinda(jam.fecha), 'Trayendo los clips…'].filter(Boolean).join(' · '));
  const cuerpo = h('div');

  function armar(clips) {
    if (!clips.length) {
      cuenta.textContent = jam.fecha ? fechaLinda(jam.fecha) : '';
      clear(cuerpo).appendChild(h('div.empty', {}, h('b', {}, 'Esta jam todavía no tiene clips')));
      return;
    }
    const textos = new Map(clips.map(c => [c, buscable(c)]));
    const resultado = h('div', { 'aria-live': 'polite' });

    function pintar() {
      const f = filtros;
      const palabras = norm(f.texto).split(' ').filter(Boolean);
      const lista = clips.filter(c =>
        (!f.canta || cantan(c).includes(f.canta)) && (!f.reel || c.reel === f.reel)
        && (!f.mood || c.mood.includes(f.mood)) && (!f.muestra || c.muestra === f.muestra)
        && palabras.every(p => textos.get(c).includes(p)));
      if (f.orden) lista.sort((a, b) => b.puntaje - a.puntaje || a.orden - b.orden);

      cuenta.textContent = [jam.fecha && fechaLinda(jam.fecha),
        lista.length === clips.length ? cuantos(clips.length) : `${lista.length} de ${cuantos(clips.length)}`,
      ].filter(Boolean).join(' · ');

      clear(resultado);
      if (!lista.length) {
        resultado.appendChild(h('div.empty', {}, h('b', {}, 'Ningún clip coincide'), h('div', {}, 'Probá sacando algún filtro.')));
        return;
      }
      const grupos = [];
      for (const c of lista) {
        const g = grupos.at(-1);
        if (g && (f.orden || g[0].tema === c.tema)) g.push(c); else grupos.push([c]);
      }
      resultado.append(...grupos.map(g => h('section', {},
        f.orden ? null : h('h2.clips-tema', {}, g[0].tema || 'Sin tema', h('span', {}, cuantos(g.length))),
        h('div.clips-grid', {}, g.map(c => tarjeta(c, lista))))));
    }

    const elegir = (clave, nombre, ops) => h('label', {}, nombre,
      select(ops, { value: filtros[clave], onchange: e => { filtros[clave] = e.target.value; pintar(); } }));
    const armarFiltros = () => h('div.clips-filtros', {},
      h('label', {}, 'Buscar', h('input', {
        type: 'search', placeholder: 'guitarra, baila…', value: filtros.texto,
        oninput: e => { filtros.texto = e.target.value; pintar(); },
      })),
      elegir('canta', 'Quién canta', opciones(clips, cantan, 'Todos')),
      elegir('reel', 'Para el reel', [{ value: '', label: 'Todos' }, { value: 'sí', label: 'Sí' },
        { value: 'quizás', label: 'Quizás' }, { value: 'no', label: 'No' }]),
      elegir('mood', 'Mood', opciones(clips, c => c.mood, 'Todos')),
      elegir('muestra', 'Qué muestra', opciones(clips, c => [c.muestra].filter(Boolean), 'Todo')),
      elegir('orden', 'Orden', [{ value: '', label: 'Orden del show' }, { value: 'reel', label: 'Mejor puntaje de reel' }]),
      h('button.btn', { onclick: e => {
        filtros = { ...VACIO };
        e.target.parentNode.replaceWith(armarFiltros());
        pintar();
      } }, 'Limpiar'));

    clear(cuerpo).append(armarFiltros(), resultado,
      h('p.dim.clips-pie', {}, 'La ficha de cada clip la hizo una IA mirando cuadros del video, sin audio. '
        + 'El tema es aproximado: sale del orden del show.'));
    pintar();
  }

  const traer = () => traerClips(jamId).then(armar).catch(err => {
    console.error(err);
    cuenta.textContent = '';
    clear(cuerpo).appendChild(h('div.empty', {}, h('b', {}, 'No pude traer los clips'),
      h('div', {}, 'Puede ser la conexión.'),
      h('button.btn.sm', { style: { marginTop: '12px' }, onclick: traer }, '↻ Reintentar')));
  });

  const ya = clipsLeidos(jamId);
  if (ya) armar(ya); else traer();

  return h('div.clips', {},
    h('div.page-head', {},
      h('div', {},
        cabecera || h('div.titulo-jam', {},
          h('a.btn.sm.ghost', { href: '#/jams/' + jam.id }, '← La jam'),
          h('h1', {}, 'Clips de ' + (jam.nombre || 'la jam'))),
        cuenta)),
    cuerpo);
}
