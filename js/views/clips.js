/* ============================================================
   views/clips.js — los clips de una jam
   ------------------------------------------------------------
   Todos los videos de la noche agrupados por tema, con filtros
   para encontrar los que sirven. Los que la IA no pudo resolver
   van marcados; se contestan y se corrigen en clip-ficha.js.

   Arriba va la selección que hizo la IA para redes, para votar
   (clips-redes.js).

   Los de cada cantante, de todas las jams juntas, van en
   clips-cantantes.js, con las mismas tarjetas.

   La misma pantalla se comparte con un link, que pide entrar con
   Google: ahí se corrige solo quién canta y qué canción es.
   ============================================================ */

import { store, norm } from '../store.js';
import { h, clear, select, fechaLinda } from '../ui.js';
import { icono } from '../iconos.js';
import { esqueletoClips, mientrasCarga } from '../esqueletos.js';
import { bajarDeDrive, cantanElTema, clipsDelLink, clipsLeidos, contarClips, cuantosClips, jamsConClips, paraVerAca, porRevisar, quienCanta, rutaCantante, soloUno, temasDelShow, traerClips } from '../clips.js';
import { abrirClip, botonProponer, cuantos, estrella, lineaCantante, mayus, SIN, titulo } from './clip-ficha.js';
import { dialogoLinkClips } from './compartir-jam.js';
import { seccionRedes } from './clips-redes.js';
import { botonGoogle } from './login.js';

const VACIO = { texto: '', canta: '', reel: '', mood: '', muestra: '', revision: '', favorito: '', propuesto: '', orden: '' };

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
    ? mientrasCarga(h('img', { src: c.foto, alt: '', loading: 'lazy' }))
    : h('span.clip-sinfoto', {}, c.archivo);
}

/* El reproductor de Drive necesita este ancho para que le entren los
   controles: en la tarjeta va achicado. */
const ANCHO_DRIVE = 330;

/** La miniatura: se toca y el video arranca ahí mismo. */
function fotoConPlay(c, abrir) {
  const caja = h('div.clip-foto');
  const quieta = () => { caja.classList.remove('esq'); clear(caja).append(...[
    h('button.clip-play', { 'aria-label': `Reproducir el clip ${c.archivo}, ${titulo(c)}`, onclick: andar }, foto(c), icono('play')),
    h('span.clip-puntaje' + (c.reel === 'sí' ? '.si' : ''), { title: `Puntaje de la IA para un reel: ${c.puntaje} de 10` }, `IA ${c.puntaje}/10`),
    porRevisar(c) ? h('button.clip-falta', { onclick: abrir }, c.estado === 'dudoso' ? '¿Es ' + c.canta + '?' : '¿Quién canta?') : null,
  ].filter(Boolean)); };
  function andar() {
    soloUno(quieta);
    const marco = h('iframe', { src: paraVerAca(c) + '?autoplay=1', title: `Clip ${c.archivo}`,
      allow: 'autoplay; fullscreen', allowFullscreen: true, style: { width: ANCHO_DRIVE + 'px' } });
    mientrasCarga(marco, caja);
    clear(caja).append(marco);
    marco.style.transform = `scale(${caja.clientWidth / ANCHO_DRIVE})`;
    marco.focus();
  }
  quieta();
  return caja;
}

/**
 * @param {object}   o
 * @param {Function} o.abrir      abre la ficha
 * @param {Function} o.alMarcar   después de guardar un favorito o una propuesta
 * @param {string[]} o.cantantes  a quiénes nombrar
 * @param {Function} o.verMas     cómo ir a los videos de cada uno
 * @param {string}   o.nombre     el título, si hace falta
 */
export function tarjeta(c, { abrir, alMarcar, cantantes, verMas, nombre }) {
  return h('div.clip-caja', {}, fotoConPlay(c, abrir),
    nombre ? h('b', {}, nombre) : null,
    lineaCantante(cantantes, verMas),
    h('small', {}, c.mood.join(', ')),
    estrella(c, alMarcar),
    h('div.clip-acciones', {},
      h('a', { href: bajarDeDrive(c), target: '_blank', rel: 'noopener', 'aria-label': `Bajar el clip ${c.archivo}` }, icono('bajar'), 'Bajar'),
      botonProponer(c, 'clip-proponer', alMarcar)),
    h('button.clip-abrir', { onclick: abrir, 'aria-label': `Ver la ficha del clip ${c.archivo}` }, icono('ficha'), 'Ver ficha'));
}

/* ---------- la pantalla ---------- */
/** Las dos maneras de mirar los clips. */
export const pestanias = cual => h('nav.clips-pestanias', { 'aria-label': 'Cómo ver los clips' },
  [['jam', '#/clips', 'Por jam'], ['cantante', '#/clips/cantantes', 'Por cantante']].map(([clave, href, texto]) =>
    h('a', { href, ...(clave === cual ? { 'aria-current': 'page' } : {}) }, texto)));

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
    clear(nodo).appendChild(vistaClips(elegida, h('div', {}, h('div.titulo-jam', {},
      h('h1', {}, 'Clips'),
      select(jams.map(j => ({ value: j.id, label: `${j.nombre || 'Jam sin nombre'} (${cuantosClips(j.id)})` })), {
        value: elegida, 'aria-label': 'De qué jam', class: 'clips-jam',
        onchange: e => { elegida = e.target.value; pintar(); },
      })), pestanias('jam'))));
  };
  if (jamsConClips().length) pintar();
  else { nodo.append(h('div.page-head', {}, h('h1', {}, 'Clips')), esqueletoClips()); contarClips().then(pintar); }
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
    jam, jamId, leidos: clipsLeidos(jamId), traer: () => traerClips(jamId),
    cabecera: cabecera || h('div.titulo-jam', {},
      h('a.btn.sm.ghost', { href: '#/jams/' + jam.id }, '← La jam'),
      h('h1', {}, 'Clips de ' + (jam.nombre || 'la jam'))),
  });
}

/** La puerta del link: hace falta una cuenta, para saber quién votó qué. */
function puertaDelLink(auth) {
  document.title = 'Clips de la JAM';
  const aviso = h('p.login-aviso', { role: 'alert' });
  return h('div.login', {}, h('div.login-caja', {},
    h('div.login-logo', {}, '🎬'),
    h('h1', {}, 'Clips de la JAM'),
    h('p.login-sub', {}, 'Entrá para ver los videos y votar los que van a redes.'),
    botonGoogle(auth, e => { aviso.textContent = e.message; }),
    aviso,
    h('p.dim', {}, 'La banda ve tu nombre y tu mail. Qué votaste lo ven solo quienes arman el post.')));
}

/** Lo que abre el link compartido, con los filtros que traía puestos. */
export async function vistaClipsDelLink(token, puestos, auth) {
  if (!auth.haySesion) return puertaDelLink(auth);
  let datos;
  try { datos = await clipsDelLink(token, auth); }
  catch (e) { if (e.sesion) return puertaDelLink(auth); throw e; }
  if (!datos) {
    return h('div.empty', { style: { maxWidth: '460px', margin: '14vh auto 0' } }, h('b', {}, 'Este link ya no sirve'),
      h('div', {}, 'O lo cortaron, o está mal copiado. Pedile uno nuevo a alguien de la banda.'));
  }
  const titulo = 'Clips de ' + (datos.jam.nombre || 'la jam');
  document.title = titulo;
  filtros = { ...VACIO };
  for (const [k, v] of new URLSearchParams(puestos)) if (k in VACIO && k !== 'revision') filtros[k] = v;
  return pantalla({ jam: datos.jam, jamId: datos.jamId, leidos: datos.clips, porLink: true, cabecera: h('h1', {}, titulo),
    salir: h('p.clips-yo', {}, auth.email, h('button.clip-link', { onclick: () => { auth.cerrarSesion(); location.reload(); } }, 'Salir')) });
}

/**
 * @param {object}   o
 * @param {object}   o.jam
 * @param {Node}     o.cabecera  el título
 * @param {object[]} o.leidos    los clips, si ya están
 * @param {Function} o.traer     cómo pedirlos si no
 * @param {boolean}  o.porLink   entró por el link
 * @param {Node}     o.salir     con qué cuenta entró y cómo salir, si es por el link
 */
function pantalla({ jam, jamId, cabecera, leidos, traer: pedir, porLink = false, salir = null }) {
  const cuenta = h('p.sub', {}, jam.fecha ? fechaLinda(jam.fecha) : '');
  const cuerpo = h('div');
  const nombreDeLista = h('h2', {}, 'Todos los clips');

  /* Lo que la selección de arriba necesita saber de los clips: de quién es
     cada video y cómo ir a los otros de esa persona. */
  let avisar;
  const guia = new Promise(r => { avisar = r; });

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
    /* La banda va a la página del cantante. Por el link se ve solo esta jam:
       ahí se filtra la lista de abajo. */
    const verMas = nombre => (!clips.some(c => cantan(c).includes(nombre)) ? null : !porLink ? () => { location.hash = rutaCantante(nombre); } : () => {
      filtros = { ...VACIO, canta: nombre };
      cuerpo.querySelector('.clips-filtros').replaceWith(armarFiltros());
      pintar();
      nombreDeLista.parentNode.scrollIntoView({ behavior: 'smooth' });
      nombreDeLista.focus({ preventScroll: true });
    });
    avisar({
      cantantes: r => [...new Set(clips.filter(c => r.clips.includes(c.id))
        .sort((a, b) => cantan(b).length - cantan(a).length).slice(0, 1).flatMap(c => quienCanta(c, temas)))],
      verMas,
    });

    function pintar() {
      const f = filtros;
      const palabras = norm(f.texto).split(' ').filter(Boolean);
      const lista = clips.filter(c =>
        (!f.canta || cantan(c).includes(f.canta)) && (!f.reel || c.reel === f.reel)
        && (!f.mood || c.mood.includes(f.mood)) && (!f.muestra || c.muestra === f.muestra)
        && (!f.revision || (f.revision === 'falta' ? porRevisar(c) : !!c.revisado_en))
        && (!f.favorito || (f.favorito === 'míos' ? c.mio : c.favoritos))
        && (!f.propuesto || (f.propuesto === 'míos' ? c.propuse : c.propuestas))
        && palabras.every(p => textos.get(c).includes(p)));
      const campo = { reel: 'puntaje', favoritos: 'favoritos' }[f.orden];
      if (campo) lista.sort((a, b) => b[campo] - a[campo] || a.orden - b.orden);

      cuenta.textContent = [jam.fecha && fechaLinda(jam.fecha),
        lista.length === clips.length ? cuantos(clips.length) : `${lista.length} de ${cuantos(clips.length)}`,
      ].filter(Boolean).join(' · ');

      nombreDeLista.textContent = f.canta && f.canta !== SIN ? 'Clips de ' + f.canta : 'Todos los clips';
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
        h('div.clips-grid', {}, g.map(c => tarjeta(c, {
          abrir: () => abrirClip({ jam, clips, lista: enPantalla, i: enPantalla.indexOf(c), porLink, verMas, alCambiar }),
          alMarcar: () => { if (filtros.favorito || filtros.propuesto) pintar(); },
          cantantes: c.estado === 'sin identificar' ? [] : quienCanta(c, temas),
          nombre: cantan(c).length && c.estado !== 'sin identificar' ? '' : titulo(c),
          verMas,
        }))))));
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
        { value: 'míos', label: '★ Mis favoritos' }, { value: 'sí', label: 'De todos' }]),
      elegir('propuesto', 'Para redes', [{ value: '', label: 'Todos' },
        { value: 'sí', label: 'Propuestos' }, { value: 'míos', label: 'Los que propuse' }]),
      elegir('orden', 'Orden', [{ value: '', label: 'Orden del show' }, { value: 'reel', label: 'Mejor puntaje de la IA' },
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
      h('button.btn.primary', { onclick: () => abrirClip({ jam, clips, lista: pendientes, i: 0, revisando: true, verMas, alCambiar }) }, 'Revisar')) : null;

    clear(cuerpo).append(...[aviso, armarFiltros(), resultado,
      h('p.dim.clips-pie', {}, 'La ficha de cada clip la hizo una IA mirando cuadros del video, sin audio' + (porLink ? ', y se puede corregir quién canta y la canción. ' : ', y se puede corregir. ')
        + 'El tema es aproximado: sale del orden del show.')].filter(Boolean));
    pintar();
  }

  const traer = () => { clear(cuerpo).appendChild(esqueletoClips()); return pedir().then(armar).catch(err => {
    console.error(err);
    cuenta.textContent = '';
    clear(cuerpo).appendChild(h('div.empty', {}, h('b', {}, 'No pude traer los clips'),
      h('div', {}, 'Puede ser la conexión.'),
      h('button.btn.sm', { style: { marginTop: '12px' }, onclick: traer }, '↻ Reintentar')));
  }); };

  nombreDeLista.tabIndex = -1;
  if (leidos) armar(leidos); else traer();

  return h('div.clips', {},
    h('div.page-head', {},
      h('div', {}, cabecera),
      porLink ? salir : h('button.btn', { onclick: () => dialogoLinkClips(jam, filtros) }, '🔗 Compartir')),
    seccionRedes(jamId, guia),
    h('div.clips-todos', {},
      nombreDeLista,
      cuenta,
      h('p.dim', {}, 'Los videos enteros, como salieron de la cámara. Marcá favoritos sin límite, bajalos o proponé otros para redes. «IA 8/10» es el puntaje que le puso la IA para un reel.')),
    cuerpo);
}
