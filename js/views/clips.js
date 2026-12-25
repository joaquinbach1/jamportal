/* ============================================================
   views/clips.js — los clips de una jam
   ------------------------------------------------------------
   Todos los videos de la noche agrupados por tema, con filtros
   para encontrar los que sirven. Los que la IA no pudo resolver
   van marcados; se contestan y se corrigen en clip-ficha.js.

   La misma pantalla se comparte con un link: ahí solo se cambia
   quién canta y qué canción es.
   ============================================================ */

import { store, norm } from '../store.js';
import { h, clear, select, fechaLinda } from '../ui.js';
import { cantanElTema, clipsDelLink, clipsLeidos, contarClips, cuantosClips, jamsConClips, porRevisar, temasDelShow, traerClips } from '../clips.js';
import { abrirClip, cuantos, estrella, mayus, SIN, titulo } from './clip-ficha.js';
import { dialogoLinkClips } from './compartir-jam.js';

const VACIO = { texto: '', canta: '', reel: '', mood: '', muestra: '', revision: '', favorito: '', orden: '' };

/* Afuera de la vista: si alguien edita una jam la pantalla se redibuja
   sola, y los filtros no tienen por qué perderse. */
let filtros = { ...VACIO };
let deQueJam = null;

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

function tarjeta(c, abrir, alMarcar, porLink) {
  /* La estrella va al lado y no adentro: un botón no puede tener otro. */
  return h('div.clip-caja', {}, h('button.clip', { onclick: abrir },
    h('span.clip-foto', {}, foto(c),
      h('span.clip-puntaje' + (c.reel === 'sí' ? '.si' : ''), { title: `Para el reel: ${c.reel}` }, c.puntaje),
      porRevisar(c) ? h('span.clip-falta', {}, c.estado === 'dudoso' ? '¿Es ' + c.canta + '?' : '¿Quién canta?') : null),
    h('b', {}, titulo(c)),
    c.tambien.length ? h('small', {}, 'con ' + c.tambien.join(', ')) : null,
    h('small', {}, c.mood.join(', '))),
  porLink ? null : estrella(c, alMarcar));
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
  return pantalla({
    jam, leidos: clipsLeidos(jamId), traer: () => traerClips(jamId),
    cabecera: cabecera || h('div.titulo-jam', {},
      h('a.btn.sm.ghost', { href: '#/jams/' + jam.id }, '← La jam'),
      h('h1', {}, 'Clips de ' + (jam.nombre || 'la jam'))),
  });
}

/** Lo que abre el link compartido: sin cuenta, con los filtros que traía
    puestos. */
export async function vistaClipsDelLink(token, puestos) {
  const datos = await clipsDelLink(token);
  if (!datos) {
    return h('div.empty', { style: { maxWidth: '460px', margin: '14vh auto 0' } }, h('b', {}, 'Este link ya no sirve'),
      h('div', {}, 'O lo cortaron, o está mal copiado. Pedile uno nuevo a alguien de la banda.'));
  }
  const titulo = 'Clips de ' + (datos.jam.nombre || 'la jam');
  document.title = titulo;
  filtros = { ...VACIO };
  for (const [k, v] of new URLSearchParams(puestos)) if (k in VACIO && k !== 'revision') filtros[k] = v;
  return pantalla({ jam: datos.jam, leidos: datos.clips, porLink: true, cabecera: h('h1', {}, titulo) });
}

/**
 * @param {object}   o
 * @param {object}   o.jam
 * @param {Node}     o.cabecera  el título
 * @param {object[]} o.leidos    los clips, si ya están
 * @param {Function} o.traer     cómo pedirlos si no
 * @param {boolean}  o.porLink   entró por el link
 */
function pantalla({ jam, cabecera, leidos, traer: pedir, porLink = false }) {
  const cuenta = h('p.sub', {}, [jam.fecha && fechaLinda(jam.fecha), 'Trayendo los clips…'].filter(Boolean).join(' · '));
  const cuerpo = h('div');

  function armar(clips) {
    /* Después de una corrección se rehace todo: cambian los filtros, los
       grupos y la cuenta de pendientes. La pantalla se queda donde estaba. */
    const alCambiar = nuevos => {
      const y = window.scrollY;
      armar(nuevos || clips);
      window.scrollTo(0, y);
    };
    if (!clips.length) {
      cuenta.textContent = jam.fecha ? fechaLinda(jam.fecha) : '';
      clear(cuerpo).appendChild(h('div.empty', {}, h('b', {}, 'Esta jam todavía no tiene clips')));
      return;
    }
    const textos = new Map(clips.map(c => [c, buscable(c)]));
    const temas = temasDelShow(jam, clips);
    const resultado = h('div', { 'aria-live': 'polite' });

    function pintar() {
      const f = filtros;
      const palabras = norm(f.texto).split(' ').filter(Boolean);
      const lista = clips.filter(c =>
        (!f.canta || cantan(c).includes(f.canta)) && (!f.reel || c.reel === f.reel)
        && (!f.mood || c.mood.includes(f.mood)) && (!f.muestra || c.muestra === f.muestra)
        && (!f.revision || (f.revision === 'falta' ? porRevisar(c) : !!c.revisado_en))
        && (!f.favorito || (f.favorito === 'míos' ? c.mio : c.favoritos))
        && palabras.every(p => textos.get(c).includes(p)));
      const campo = { reel: 'puntaje', favoritos: 'favoritos' }[f.orden];
      if (campo) lista.sort((a, b) => b[campo] - a[campo] || a.orden - b.orden);

      cuenta.textContent = [jam.fecha && fechaLinda(jam.fecha),
        lista.length === clips.length ? cuantos(clips.length) : `${lista.length} de ${cuantos(clips.length)}`,
      ].filter(Boolean).join(' · ');

      clear(resultado);
      if (!lista.length) {
        resultado.appendChild(h('div.empty', {}, h('b', {}, 'Ningún clip coincide'), h('div', {}, 'Probá sacando algún filtro.')));
        return;
      }
      const porTema = new Map();
      for (const c of lista) {
        const tema = f.orden ? '' : c.tema;
        if (!porTema.has(tema)) porTema.set(tema, []);
        porTema.get(tema).push(c);
      }
      const grupos = [...porTema.values()];
      const enPantalla = grupos.flat();      // para «Anterior» y «Siguiente»
      resultado.append(...grupos.map(g => h('section', {},
        f.orden ? null : h('h2.clips-tema', {}, g[0].tema || 'Sin tema',
          h('span', {}, [cantanElTema(g[0].tema, temas).join(', '), cuantos(g.length)].filter(Boolean).join(' · '))),
        h('div.clips-grid', {}, g.map(c => tarjeta(c, () => abrirClip({
          jam, clips, lista: enPantalla, i: enPantalla.indexOf(c), porLink, alCambiar }),
        () => { if (filtros.favorito) pintar(); }, porLink))))));
    }

    const elegir = (clave, nombre, ops) => {
      /* Un link viejo puede pedir un nombre que después se corrigió. */
      if (!ops.some(x => x.value === filtros[clave])) filtros[clave] = '';
      return h('label', {}, nombre,
        select(ops, { value: filtros[clave], onchange: e => { filtros[clave] = e.target.value; pintar(); } }));
    };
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
      porLink ? null : elegir('revision', 'Revisión', [{ value: '', label: 'Todos' },
        { value: 'falta', label: `Por revisar (${pendientes.length})` },
        { value: 'corregido', label: `Corregidos (${clips.filter(c => c.revisado_en).length})` }]),
      elegir('favorito', 'Favoritos', [{ value: '', label: 'Todos' },
        ...(porLink ? [] : [{ value: 'míos', label: '★ Mis favoritos' }]),
        { value: 'sí', label: 'De la banda' }]),
      elegir('orden', 'Orden', [{ value: '', label: 'Orden del show' }, { value: 'reel', label: 'Mejor puntaje de reel' },
        { value: 'favoritos', label: 'Más favoritos' }]),
      h('button.btn', { onclick: e => {
        filtros = { ...VACIO };
        e.target.parentNode.replaceWith(armarFiltros());
        pintar();
      } }, 'Limpiar'));

    const pendientes = clips.filter(porRevisar);
    const aviso = pendientes.length && !porLink ? h('div.clips-aviso', {},
      h('div', {}, h('b', {}, pendientes.length === 1 ? 'Falta revisar 1 clip' : `Falta revisar ${pendientes.length} clips`),
        h('span', {}, 'La IA no pudo reconocer quién canta. Lo contestás mirando el video.')),
      h('button.btn.primary', { onclick: () => abrirClip({ jam, clips, lista: pendientes, i: 0, revisando: true, alCambiar }) }, 'Revisar')) : null;

    clear(cuerpo).append(...[aviso, armarFiltros(), resultado,
      h('p.dim.clips-pie', {}, 'La ficha de cada clip la hizo una IA mirando cuadros del video, sin audio' + (porLink ? ', y se puede corregir quién canta y la canción. ' : ', y se puede corregir. ')
        + 'El tema es aproximado: sale del orden del show.')].filter(Boolean));
    pintar();
  }

  const traer = () => pedir().then(armar).catch(err => {
    console.error(err);
    cuenta.textContent = '';
    clear(cuerpo).appendChild(h('div.empty', {}, h('b', {}, 'No pude traer los clips'),
      h('div', {}, 'Puede ser la conexión.'),
      h('button.btn.sm', { style: { marginTop: '12px' }, onclick: traer }, '↻ Reintentar')));
  });

  if (leidos) armar(leidos); else traer();

  return h('div.clips', {},
    h('div.page-head', {},
      h('div', {}, cabecera, cuenta),
      porLink ? null : h('button.btn', { onclick: () => dialogoLinkClips(jam, filtros) }, '🔗 Compartir')),
    cuerpo);
}
