/* ============================================================
   views/clips-redes.js — votar lo que va a redes
   ------------------------------------------------------------
   Los pedacitos que eligió la IA, cada uno en un teléfono, como se
   va a ver la story: se toca para dar play y se vota abajo. Cada persona tiene 10 votos por jam. Quién votó qué
   lo ve solo la banda: la base no se lo manda a los demás (db/36).
   ============================================================ */

import { h, clear, toast } from '../ui.js';
import { traerParaRedes, votarClip, VOTOS } from '../clips.js';
import { deQuien } from './clip-ficha.js';

/** Si la jam todavía no tiene selección, no ocupa lugar. */
export function seccionRedes(jamId) {
  const nodo = h('section.redes');
  traerParaRedes(jamId)
    .then(lista => { if (lista.length) armar(nodo, lista); })
    .catch(e => {
      console.error(e);
      clear(nodo).append(h('div.empty', {}, h('b', {}, 'No pude traer los clips para votar'),
        h('button.btn.sm', { style: { marginTop: '12px' }, onclick: () => nodo.replaceWith(seccionRedes(jamId)) }, '↻ Reintentar')));
    });
  return nodo;
}

/** El video con lo de una story: la barrita de avance, quién canta y tocar para play. */
function story(c, videos) {
  const avance = h('i');
  const tocar = h('button.redes-play', { onclick: () => {
    if (video.paused) video.play().catch(e => { console.error(e); toast('No se pudo reproducir. Probá de nuevo.', 'err'); });
    else video.pause();
  } }, h('span', { 'aria-hidden': 'true' }, '▶'));
  const nombrar = () => tocar.setAttribute('aria-label', `${video.paused ? 'Reproducir' : 'Pausar'} ${c.quien}, ${c.tema}`);
  const estado = clase => () => { caja.classList.toggle('andando', !video.paused); caja.classList.toggle('cargando', clase === 'cargando' && !video.paused); nombrar(); };

  let cuadro = 0;
  function avanzar() {
    avance.style.transform = `scaleX(${video.duration ? video.currentTime / video.duration : 0})`;
    cuadro = video.paused ? 0 : requestAnimationFrame(avanzar);
  }

  const video = h('video', {
    src: c.verVideo, poster: c.verFoto, preload: 'none', playsInline: true, tabIndex: -1,
    onplay: () => { videos.forEach(v => { if (v !== video) v.pause(); }); if (!cuadro) avanzar(); },
    onwaiting: () => estado('cargando')(),
    onplaying: () => estado('')(),
    onpause: () => estado('')(),
    onended: () => { video.currentTime = 0; },
    // sin controles no habría con qué pausar en pantalla completa
    onfullscreenchange: () => { video.controls = document.fullscreenElement === video; },
    onseeked: () => { if (!cuadro) avanzar(); },
  });
  const grande = h('button.redes-grande', { 'aria-label': `Ver en pantalla completa: ${c.quien}, ${c.tema}`, onclick: () => {
    if (video.requestFullscreen) video.requestFullscreen().catch(e => console.error(e));
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    video.play().catch(e => console.error(e));
  } }, '⤢');
  const caja = h('div.redes-story', {}, video, tocar,
    h('div.redes-arriba', {}, h('div.redes-avance', { 'aria-hidden': 'true' }, avance), h('span', {}, c.quien)), grande);
  videos.push(video);
  nombrar();
  return { video, nodo: caja };
}

function armar(nodo, lista) {
  const banda = !!lista[0].votaron;
  let resultados = false;

  const quedan = h('p.redes-quedan', { 'aria-live': 'polite' });
  const grilla = h('ol.redes-grid');
  const videos = [];

  const fichas = lista.map(c => {
    const { video, nodo: historia } = story(c, videos);
    const boton = h('button.btn.redes-votar', { onclick: () => votar(c) });
    const votos = h('p.redes-votos');
    return { c, boton, votos, nodo: h('li', {},
      h('div.redes-telefono', {}, h('div.redes-pantalla', {}, historia, boton)),
      votos, h('b', {}, c.tema), h('p', {}, c.texto)) };
  });

  const puestos = () => lista.filter(c => c.mio).length;

  function pintar() {
    const n = VOTOS - puestos();
    quedan.textContent = n === VOTOS ? `Tenés ${VOTOS} votos` : n ? `Te ${n === 1 ? 'queda 1 voto' : `quedan ${n} votos`}` : `Ya usaste tus ${VOTOS} votos`;
    for (const { c, boton, votos } of fichas) {
      boton.textContent = c.mio ? '★ Votado' : '☆ Votar';
      boton.setAttribute('aria-pressed', String(c.mio));
      boton.setAttribute('aria-label', `${c.mio ? 'Sacar el voto a' : 'Votar'} ${c.quien}, ${c.tema}`);
      votos.hidden = !resultados;
      if (banda) {
        const de = c.votaron.map(v => deQuien(v.nombre, v.mail)).join(', ');
        votos.textContent = c.votaron.length ? `${c.votaron.length} voto${c.votaron.length > 1 ? 's' : ''}: ${de}` : 'Sin votos';
      }
    }
  }

  async function votar(c) {
    if (!c.mio && puestos() >= VOTOS) {
      toast(`Ya usaste tus ${VOTOS} votos. Sacá uno para votar este.`, 'err');
      return;
    }
    /* De a uno: con dos en camino, la cuenta de acá no sería la de la base. */
    const botones = fichas.map(f => f.boton);
    botones.forEach(b => { b.disabled = true; });
    try { await votarClip(c, !c.mio); }
    catch (e) {
      console.error(e);
      toast(/10 votos/.test(e.message) ? 'Ya usaste tus 10 votos desde otro lado. Recargá la página.'
        : 'No se guardó el voto: ' + e.message, 'err');
    }
    botones.forEach(b => { b.disabled = false; });
    pintar();
  }

  /* Cambiar el orden mueve los videos de lugar y los corta: solo pasa al
     tocar este botón, nunca al votar. */
  const ver = h('button.btn', { 'aria-pressed': 'false', onclick: () => {
    resultados = !resultados;
    ver.textContent = resultados ? 'Ocultar votos' : 'Ver votos';
    ver.setAttribute('aria-pressed', String(resultados));
    ordenar();
    pintar();
  } }, 'Ver votos');
  function ordenar() {
    const orden = resultados ? [...fichas].sort((a, b) => b.c.votaron.length - a.c.votaron.length) : fichas;
    grilla.append(...orden.map(f => f.nodo));
  }

  ordenar();
  pintar();
  clear(nodo).append(
    h('div.redes-titulo', {},
      h('div', {},
        h('h2', {}, 'Votá los clips para redes'),
        h('p', {}, `La IA eligió estos ${lista.length}. Tocalos para verlos y votá hasta ${VOTOS}: con los más votados armamos el post de Instagram.`)),
      banda ? ver : null),
    quedan, grilla);
}
