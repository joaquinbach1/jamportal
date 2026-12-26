/* ============================================================
   views/clips-cantantes.js — los clips de cada cantante
   ------------------------------------------------------------
   La grilla con todos los que se ven cantando en algún video, y
   la página de cada uno con los suyos de todas las jams. Cuentan
   también los videos donde hace la segunda voz; los que no tienen
   a nadie reconocido no aparecen acá.

   Las fotos son los retratos del librito. Quien no tiene va con
   la miniatura de su mejor clip.

   Es de la banda: el link de Clips sigue mostrando una sola jam.
   ============================================================ */

import { norm } from '../store.js';
import { h, clear, copiar, fechaLinda } from '../ui.js';
import { esqueletoCantantes, esqueletoClips, mientrasCarga } from '../esqueletos.js';
import { rutaCantante, seVenCantando, traerTodosLosClips } from '../clips.js';
import { leerLibrito, urlDeFoto } from '../librito.js';
import { abrirClip, cuantos } from './clip-ficha.js';
import { pestanias, tarjeta } from './clips.js';
import { personaPorNombre } from './ensayos.js';
import { linksInstagram } from '../instagram.js';

const MEJORES = 4;
const GRUPOS = ['Coro'];         // cantan, pero no son una persona: van al final

const porPuntaje = (a, b) => b.puntaje - a.puntaje;
const suyos = (clips, nombre) => clips.filter(c => seVenCantando(c).includes(nombre));

/** Los clips y los retratos. Sin librito se sigue: hay miniaturas. */
async function traer() {
  const [noches, librito] = await Promise.all([
    traerTodosLosClips(),
    leerLibrito().catch(e => { console.warn('Cantantes sin retratos:', e.message); return null; }),
  ]);
  const retratos = new Map();    // de cada uno queda el último que se cargó
  for (const f of Object.values(librito?.fotos || {})) if (f.nombre) retratos.set(norm(f.nombre), f.archivo);
  return { noches, retratos };
}

/** Todos los que cantan, el que tiene más clips primero. */
function cantantes(noches) {
  const todos = new Map();
  for (const c of noches.flatMap(n => n.clips)) {
    for (const n of seVenCantando(c)) todos.set(n, [...(todos.get(n) || []), c]);
  }
  return [...todos].map(([nombre, clips]) => ({ nombre, clips }))
    .sort((a, b) => GRUPOS.includes(a.nombre) - GRUPOS.includes(b.nombre)
      || b.clips.length - a.clips.length || a.nombre.localeCompare(b.nombre, 'es'));
}

function foto({ nombre, clips }, retratos) {
  const retrato = retratos.get(norm(nombre));
  /* Cloudinary lo manda chico y con la cara adentro del recorte. */
  const src = retrato ? urlDeFoto(retrato).replace('/image/upload/', '/image/upload/c_fill,g_face,w_400,h_500,q_auto,f_auto/')
    : [...clips].sort((a, b) => (b.canta === nombre) - (a.canta === nombre)
      || (b.muestra === 'cantante') - (a.muestra === 'cantante') || porPuntaje(a, b)).find(c => c.foto)?.foto;
  return h('div.cantante-foto', {}, src ? mientrasCarga(h('img', { src, alt: '', loading: 'lazy' })) : nombre.charAt(0));
}

/** Muestra las siluetas, trae todo y dibuja. */
function cargar(nodo, siluetas, cabecera, dibujar) {
  const intentar = () => {
    clear(nodo).append(cabecera(), siluetas());
    return traer().then(dibujar).catch(e => {
      console.error(e);
      clear(nodo).append(cabecera(), h('div.empty', {}, h('b', {}, 'No pude traer los clips'),
        h('div', {}, 'Puede ser la conexión.'),
        h('button.btn.sm', { style: { marginTop: '12px' }, onclick: intentar }, '↻ Reintentar')));
    });
  };
  intentar();
  return nodo;
}

/* ---------- la grilla ---------- */
export function vistaCantantes() {
  const nodo = h('div.clips');
  const cabecera = () => h('div.page-head', {}, h('div', {}, h('h1', {}, 'Clips'), pestanias('cantante')));
  return cargar(nodo, esqueletoCantantes, cabecera, ({ noches, retratos }) => {
    const todos = cantantes(noches);
    clear(nodo).append(cabecera(), todos.length
      ? h('div.cantantes', {}, todos.map(p => h('a.cantante-tarjeta', { href: rutaCantante(p.nombre) },
        foto(p, retratos), h('b', {}, p.nombre), h('small', {}, cuantos(p.clips.length)))))
      : h('div.empty', {}, h('b', {}, 'Todavía no hay clips con cantante')));
  });
}

/* ---------- la página de cada uno ---------- */
/** Un link mal copiado puede traer un % suelto. */
function leerNombre(enLaRuta) {
  try { return decodeURIComponent(enLaRuta); } catch { return enLaRuta; }
}

export function vistaCantante(enLaRuta) {
  const pedido = leerNombre(enLaRuta);
  const nodo = h('div.clips');
  const volver = () => h('a.btn.sm.ghost', { href: '#/clips/cantantes' }, '← Cantantes');
  const cabecera = () => h('div.page-head', {}, h('div', {}, volver(), h('div.cantante-cab', {}, h('h1', {}, pedido))));

  function dibujar({ noches, retratos }) {
    const todos = cantantes(noches);
    const persona = todos.find(p => norm(p.nombre) === norm(pedido));
    if (!persona) {
      clear(nodo).append(cabecera(), h('div.empty', {}, h('b', {}, `No hay clips de ${pedido}`),
        h('div', {}, 'Puede que se haya corregido quién canta.')));
      return;
    }
    const { nombre, clips } = persona;
    const conClips = noches.map(n => ({ ...n, suyos: suyos(n.clips, nombre) })).filter(n => n.suyos.length);
    const lista = conClips.flatMap(n => n.suyos);     // para «Anterior» y «Siguiente»
    const segunda = clips.filter(c => c.canta !== nombre).length;

    const verMas = n => (n === nombre ? null : () => { location.hash = rutaCantante(n); });
    /* Después de una corrección se rehace todo: el clip puede haber pasado
       a ser de otro. La pantalla se queda donde estaba. */
    const alCambiar = nuevos => {
      if (nuevos?.length) noches.find(n => n.jam.id === nuevos[0].jam_id).clips = nuevos;
      const y = window.scrollY;
      dibujar({ noches, retratos });
      window.scrollTo(0, y);
    };

    /* Un clip puede estar dos veces, arriba y en su jam: al marcar uno se
       rehace el otro. */
    const puestas = new Map(clips.map(c => [c, new Set()]));
    function poner(c, enLista) {
      const deEste = puestas.get(c);
      const ficha = { nodo: tarjeta(c, {
        abrir: () => abrirClip({ lista: enLista, i: enLista.indexOf(c), verMas, alCambiar,
          noche: x => noches.find(n => n.clips.includes(x)) }),
        alMarcar: () => {
          for (const f of [...deEste]) {
            if (f === ficha) continue;
            deEste.delete(f);
            f.nodo.replaceWith(poner(c, f.enLista));
          }
        },
        cantantes: seVenCantando(c),
        verMas,
        nombre: c.tema || 'Sin tema',
      }), enLista };
      deEste.add(ficha);
      return ficha.nodo;
    }
    const grilla = cuales => h('div.clips-grid', {}, cuales.map(c => poner(c, cuales === mejores ? mejores : lista)));

    /* Con pocos clips serían los mismos dos veces. */
    const mejores = clips.length > MEJORES
      ? clips.filter(c => c.reel === 'sí' && c.canta === nombre).sort(porPuntaje).slice(0, MEJORES) : [];

    clear(nodo).append(...[
      h('div.page-head', {},
        h('div', {}, volver(), h('div.cantante-cab', {}, foto(persona, retratos), h('div', {},
          h('h1', {}, nombre),
          h('p.sub', {}, [cuantos(clips.length), conClips.length > 1 ? `${conClips.length} jams` : '',
            segunda ? `en ${segunda} acompaña a otro` : ''].filter(Boolean).join(' · ')),
          h('p.sub', {}, linksInstagram(personaPorNombre(nombre)?.instagram))))),
        h('button.btn', { onclick: () => copiar(location.origin + '/' + rutaCantante(nombre)) }, '🔗 Copiar link')),
      mejores.length ? h('section.cantante-seccion', {}, h('h2', {}, 'Los mejores para redes'),
        h('p', {}, 'Los de más puntaje, según la IA.'), grilla(mejores)) : null,
      ...conClips.map(({ jam, suyos: deAca }) => h('section.cantante-seccion', {},
        h('h2', {}, h('a', { href: `#/jams/${jam.id}/clips` }, jam.nombre || 'Jam sin nombre')),
        h('p', {}, [jam.fecha && fechaLinda(jam.fecha), cuantos(deAca.length)].filter(Boolean).join(' · ')),
        grilla(deAca))),
      h('p.dim.clips-pie', {}, 'Quién canta lo reconoció una IA mirando cuadros del video y se puede corregir en cada ficha. '
        + 'La canción es aproximada: sale del orden del show.'),
    ].filter(Boolean));
  }

  return cargar(nodo, esqueletoClips, cabecera, dibujar);
}
