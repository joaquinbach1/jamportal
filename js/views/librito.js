/* ============================================================
   views/librito.js — La Portal Jam Band, un libro
   ------------------------------------------------------------
   Acá está lo que rodea al libro: los botones, el índice y el texto
   corrido. El libro en sí se dibuja en js/librito/, con three.js, que se
   baja recién al entrar porque el resto del portal no lo usa.

   La lista de temas sale de la jam misma y no del librito. Quien lee sin
   cuenta no tiene las jams: esa página no va.
   ============================================================ */

import { store } from '../store.js';
import { h, clear } from '../ui.js';
import { leerLibrito, urlDeFoto } from '../librito.js';
import { letrasListas } from '../librito/tinta.js';
import { armarPaginas } from '../librito/paginas.js';
import { crearLibro } from '../librito/libro3d.js';
import { esNavidad } from '../librito/navidad.js';

const quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function temasDe(cap) {
  const jam = store.jam(cap.jam);
  if (!jam) return null;
  const nombre = id => {
    const s = store.song(id);
    return s ? s.titulo + (s.artista ? `, ${s.artista}` : '') : '?';
  };
  return (jam.items || []).flatMap(it => {
    if (it.tipo === 'bloque') return [{ bloque: true, texto: it.label || '' }];
    if (it.tipo === 'break') return [{ bloque: true, texto: it.label || 'Break' }];
    if (it.tipo === 'medley') return [{ texto: it.titulo || 'Medley' }, ...(it.songs || []).map(x => ({ texto: nombre(x.songId) }))];
    return [{ texto: nombre(it.songId) }];
  });
}

/* En el libro cada hoja lleva un pasaje. Los que tienen `sigue` son del
   mismo párrafo que el anterior: acá se vuelven a unir. */
const parrafosDe = t => t.pasajes
  .map((p, i) => (i ? (p.sigue ? ' ' : '\n') : '') + p.texto).join('').split('\n');
const fecha = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Todo lo escrito, sin libro: para lectores de pantalla y para quien
    prefiera leerlo de corrido. */
const textoCorrido = lib => h('article.lib-corrido', {},
  h('h1', {}, lib.titulo), h('p', {}, 'Prosas de ' + lib.autor),
  lib.capitulos.map(c => h('section', {}, h('h2', {}, c.titulo), h('p', {}, fecha(c.fecha)),
    c.reel && h('video', { src: urlDeFoto(c.reel.video), poster: urlDeFoto(c.reel.foto), controls: true, preload: 'none', playsinline: true, 'aria-label': `Reel de ${c.titulo}` }),
    c.textos.flatMap(parrafosDe).map(p => h('p', {}, p.replace(/[*~]/g, ''))))));

/* El libro sigue vivo mientras se lo mira: si alguien edita una jam la
   vista se redibuja, y no tiene por qué cerrarse solo. */
let vivo = null;
let trayendo = null;                    // el nodo, mientras el libro se arma
let dondeIba = null;

function soltarSiSeFue() {
  setTimeout(() => {
    if (!vivo || vivo.nodo.isConnected) return;
    dondeIba = vivo.libro.pagina;
    vivo.libro.soltar();
    document.removeEventListener('keydown', vivo.tecla);
    window.removeEventListener('hashchange', soltarSiSeFue);
    vivo = null;
  }, 0);
}

async function montar(nodo, lib) {
  const [THREE] = await Promise.all([import('../../vendor/three.js'), letrasListas()]);
  const { paginas, entradas } = armarPaginas(lib, temasDe);

  const lienzo = h('canvas', { 'aria-hidden': 'true' });
  const donde = h('output');
  const atras = h('button', { 'aria-label': 'Página anterior', onclick: () => libro.volver() }, '‹');
  const sigue = h('button', { 'aria-label': 'Página siguiente', onclick: () => libro.avanzar() }, '›');
  const pista = h('p.lib-pista', {}, 'Tocá la tapa para abrirlo');
  const reabrir = () => { panel.close(); libro.abrir(); };
  const otraVez = h('button.lib-otra', { onclick: reabrir, hidden: true }, 'Volver a empezar');
  const ir = n => () => { panel.close(); libro.irAPagina(n); };
  const panel = h('dialog.lib-panel', { 'aria-label': 'Índice', onclick: e => { if (e.target === panel) panel.close(); } },
    h('ol', {}, h('li', {}, h('button', { onclick: reabrir }, h('b', {}, 'Tapa'))), entradas.map(e => h('li', {}, h('button', { onclick: ir(e.pagina) }, h('b', {}, e.titulo), h('span', {}, String(e.pagina + 1)))))),
    h('button.lib-otro', { onclick: () => { panel.close(); nodo.classList.add('en-texto'); nodo.scrollTo(0, 0); libro.callar(); } }, 'Leer solo el texto'),
    h('button.lib-otro', { onclick: () => panel.close() }, 'Cerrar'));

  clear(nodo).append(
    h('div.lib-mesa', {}, lienzo, pista, otraVez,
      h('nav.lib-barra', { 'aria-label': 'El libro' }, atras, donde, sigue,
        h('button.lib-ver', { onclick: () => panel.showModal() }, 'Índice'))),
    panel,
    h('button.lib-volver', { onclick: () => nodo.classList.remove('en-texto') }, 'Volver al libro'),
    textoCorrido(lib));

  const libro = crearLibro({
    THREE, lienzo, paginas, lib, urlDeFoto, quieto, inicio: dondeIba ?? -1, navidad: esNavidad(),
    alCambiar({ alPrincipio, alFinal, vistas }) {
      donde.textContent = alPrincipio ? 'Tapa' : alFinal ? 'Contratapa' : vistas.map(n => n + 1).join(' y ');
      atras.disabled = alPrincipio; sigue.disabled = alFinal;
      pista.classList.toggle('va', alPrincipio);
      otraVez.hidden = !alFinal;
    },
  });

  const tecla = e => {
    if (panel.open || nodo.classList.contains('en-texto') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); libro.avanzar(); }
    if (e.key === ' ' && e.target.tagName !== 'BUTTON' && libro.reel()) e.preventDefault();
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); libro.volver(); }
  };
  document.addEventListener('keydown', tecla);
  window.addEventListener('hashchange', soltarSiSeFue);
  vivo = { nodo, libro, tecla };
  trayendo = null;
  soltarSiSeFue();                      // por si se fue mientras cargaba
}

export function vistaLibrito() {
  if (vivo) return vivo.nodo;
  if (trayendo) return trayendo;

  const nodo = h('div.librito', {}, h('p.lib-espera', {}, 'Trayendo el libro…'));
  const traer = () => leerLibrito()
    .then(lib => montar(nodo, lib).catch(err => {
      /* Sin 3D igual se puede leer. */
      console.error(err);
      trayendo = null;
      nodo.classList.add('en-texto', 'sin-libro');
      clear(nodo).appendChild(textoCorrido(lib));
    }))
    .catch(err => {
      console.error(err);
      clear(nodo).appendChild(h('div.lib-espera', {},
        h('p', {}, 'No pude traer el libro. Puede ser la conexión.'),
        h('button', { onclick: traer }, 'Reintentar')));
    });
  trayendo = nodo;
  traer();
  return nodo;
}
