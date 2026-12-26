/* ============================================================
   views/clips-redes.js — votar lo que va a redes
   ------------------------------------------------------------
   Los pedacitos que eligió la IA, cada uno en un teléfono, como se
   va a ver la story: se toca para dar play y se vota abajo. El otro
   botón los muestra como un post de Instagram, que se pasa con swipe
   y recorta los videos a 4:5. Cada persona tiene 10 votos por jam. Quién votó qué
   lo ven solo los de la tabla ve_votos: la base no se lo manda a los demás (db/38).
   ============================================================ */

import { h, clear, toast } from '../ui.js';
import { icono } from '../iconos.js';
import { perfilSvg } from '../librito/logo.js';
import { esqueletoRedes, mientrasCargaPoster } from '../esqueletos.js';
import { soloUno, traerParaRedes, votarClip, VOTOS } from '../clips.js';
import { deQuien, lineaCantante } from './clip-ficha.js';

let vista = 'stories';   // o 'post'; queda elegida mientras no se recargue

/**
 * Si la jam todavía no tiene selección, no ocupa lugar.
 * @param {Promise} guia  cuando llegan los clips: quién canta en cada uno y cómo ver más de esa persona
 */
export function seccionRedes(jamId, guia) {
  const nodo = h('section.redes', {}, esqueletoRedes());
  traerParaRedes(jamId)
    .then(lista => { clear(nodo); if (lista.length) armar(nodo, lista, guia); })
    .catch(e => {
      console.error(e);
      clear(nodo).append(h('div.empty', {}, h('b', {}, 'No pude traer los clips para votar'),
        h('button.btn.sm', { style: { marginTop: '12px' }, onclick: () => nodo.replaceWith(seccionRedes(jamId, guia)) }, '↻ Reintentar')));
    });
  return nodo;
}

/** El video y el botón que lo tapa entero: se toca para dar play o pausar. */
function reproductor(c, alAvanzar = () => {}) {
  const tocar = h('button.redes-play', { onclick: () => {
    if (video.paused) video.play().catch(e => { console.error(e); toast('No se pudo reproducir. Probá de nuevo.', 'err'); });
    else video.pause();
  } }, icono('play'));
  const caja = h('div.redes-video');
  const callar = () => video.pause();
  const nombrar = () => tocar.setAttribute('aria-label', `${video.paused ? 'Reproducir' : 'Pausar'} ${c.quien}, ${c.tema}`);
  const estado = clase => () => { caja.classList.toggle('andando', !video.paused); caja.classList.toggle('cargando', clase === 'cargando' && !video.paused); nombrar(); };

  let cuadro = 0;
  function avanzar() {
    alAvanzar(video.duration ? video.currentTime / video.duration : 0);
    cuadro = video.paused ? 0 : requestAnimationFrame(avanzar);
  }

  const video = h('video', {
    src: c.verVideo, poster: c.verFoto, preload: 'none', playsInline: true, tabIndex: -1,
    onplay: () => { soloUno(callar); if (!cuadro) avanzar(); },
    onwaiting: () => estado('cargando')(),
    onplaying: () => estado('')(),
    onpause: () => estado('')(),
    onended: () => { video.currentTime = 0; },
    // sin controles no habría con qué pausar en pantalla completa
    onfullscreenchange: () => { video.controls = document.fullscreenElement === video; },
    onseeked: () => { if (!cuadro) avanzar(); },
  });
  caja.append(video, tocar);
  mientrasCargaPoster(c.verFoto, caja);
  nombrar();
  return { video, caja };
}

/** La cuenta de Instagram de la banda, para que el celular se vea como va a quedar. */
const USUARIO = 'portaljamband';
const perfil = () => h('span.redes-avatar', { html: perfilSvg() });

/** Lo que tiene una story: la barrita de avance, la cuenta y quién canta. */
function story(c) {
  const avance = h('i');
  const { video, caja } = reproductor(c, x => { avance.style.transform = `scaleX(${x})`; });
  const grande = h('button.redes-grande', { 'aria-label': `Ver en pantalla completa: ${c.quien}, ${c.tema}`, onclick: () => {
    if (video.requestFullscreen) video.requestFullscreen().catch(e => console.error(e));
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    video.play().catch(e => console.error(e));
  } }, icono('grande'));
  caja.classList.add('redes-story');
  caja.append(h('div.redes-arriba', {}, h('div.redes-avance', { 'aria-hidden': 'true' }, avance),
    h('div.redes-quien', {}, perfil(), h('div', {}, USUARIO, h('span', {}, c.quien)))), grande);
  return caja;
}

/**
 * El carrusel, con todo lo que rodea a un post en el celular. El voto y la
 * descripción son los del video que está a la vista.
 */
function post(lista, votar) {
  let cual = 0;
  let orden = [];
  const tira = h('div.redes-tira', { tabIndex: 0, role: 'group', 'aria-label': 'Videos del post', onscroll: mirar });
  const cuenta = h('span.redes-cuenta');
  const puntos = h('div.redes-puntos', { 'aria-hidden': 'true' });
  const corazon = h('button.redes-corazon', { tabIndex: -1, 'aria-hidden': 'true', onclick: () => votar(orden[cual].c) }, icono('corazon'));
  const boton = h('button.btn.redes-votar', { onclick: () => votar(orden[cual].c) });
  const votos = h('p.redes-votos');
  const pie = h('div.redes-pie', { 'aria-live': 'polite' });
  const flecha = (texto, nombre, paso) => h(`button.redes-flecha${paso > 0 ? '.sigue' : ''}`, { 'aria-label': nombre, onclick: () => ir(cual + paso) }, texto);
  const antes = flecha('‹', 'Video anterior', -1);
  const sigue = flecha('›', 'Video siguiente', 1);

  const laminas = lista.map(c => ({ c, ...reproductor(c) }));

  function ir(n, comportamiento = 'smooth') {
    tira.scrollTo({ left: n * tira.clientWidth, behavior: comportamiento });
  }

  /* Al pasar de video sigue sonando el nuevo, como en Instagram. */
  function mirar() {
    const n = Math.min(orden.length - 1, Math.max(0, Math.round(tira.scrollLeft / (tira.clientWidth || 1))));
    if (n === cual) return;
    const andaba = !orden[cual].video.paused;
    orden[cual].video.pause();
    cual = n;
    if (andaba) orden[cual].video.play().catch(e => console.error(e));
    mostrar();
  }

  let pintarVoto = () => {};
  let cantanteDe = () => null;
  function mostrar() {
    const { c } = orden[cual];
    cuenta.textContent = `${cual + 1}/${orden.length}`;
    [...puntos.children].forEach((p, i) => p.classList.toggle('este', i === cual));
    antes.hidden = cual === 0;
    sigue.hidden = cual === orden.length - 1;
    clear(pie).append(...[h('b', {}, c.quien), ' ' + c.tema, cantanteDe(c), h('p', {}, c.texto)].filter(Boolean));
    pintarVoto(c, boton, votos);
    corazon.classList.toggle('puesto', c.mio);
  }

  const nodo = h('div.redes-post', {}, h('div.redes-telefono', {}, h('div.redes-pantalla', {},
    h('div.redes-cuentaig', {}, perfil(), h('b', {}, USUARIO)),
    h('div.redes-marco', {}, tira, cuenta, antes, sigue),
    puntos,
    h('div.redes-iconos', {}, corazon, icono('comentar'), icono('enviar'), h('i'), icono('guardar')),
    pie, votos, boton)));

  return {
    nodo,
    ordenar(clips) {
      orden = clips.map(c => laminas.find(l => l.c === c));
      tira.append(...orden.map(l => l.caja));
      clear(puntos).append(...orden.map(() => h('i')));
      cual = 0;
      ir(0, 'instant');
    },
    pintar(como) { pintarVoto = como; mostrar(); },
    conCantante(como) { cantanteDe = como; mostrar(); },
    /* Escondido pierde la posición del carrusel. */
    volver() { ir(cual, 'instant'); },
    nodos: [boton, corazon],
  };
}

function armar(nodo, lista, guia) {
  const veVotos = !!lista[0].votaron;
  let resultados = false;

  const quedan = h('p.redes-quedan', { 'aria-live': 'polite' });
  const grilla = h('ol.redes-grid');

  const fichas = lista.map(c => {
    const boton = h('button.btn.redes-votar', { onclick: () => votar(c) });
    const votos = h('p.redes-votos');
    const cantante = h('div');
    return { c, cantante, boton, votos, nodo: h('li', {},
      h('div.redes-telefono', {}, h('div.redes-pantalla', {}, story(c), boton)),
      votos, cantante, h('b', {}, c.tema), h('p', {}, c.texto)) };
  });

  const comoPost = post(lista, votar);
  guia.then(({ cantantes, verMas }) => {
    /* Se frena el video: lo que sigue queda más abajo. */
    const ver = n => { const ir = verMas(n); return ir && (() => { soloUno(null); ir(); }); };
    const cantanteDe = c => lineaCantante(cantantes(c), ver);
    for (const f of fichas) f.cantante.append(...[cantanteDe(f.c)].filter(Boolean));
    comoPost.conCantante(cantanteDe);
  });

  const puestos = () => lista.filter(c => c.mio).length;

  function pintar() {
    const n = VOTOS - puestos();
    quedan.textContent = n === VOTOS ? `Tenés ${VOTOS} votos` : n ? `Te ${n === 1 ? 'queda 1 voto' : `quedan ${n} votos`}` : `Ya usaste tus ${VOTOS} votos`;
    for (const { c, boton, votos } of fichas) pintarVoto(c, boton, votos);
    comoPost.pintar(pintarVoto);
  }

  function pintarVoto(c, boton, votos) {
    boton.textContent = c.mio ? '★ Votado' : '☆ Votar';
    boton.setAttribute('aria-pressed', String(c.mio));
    boton.setAttribute('aria-label', `${c.mio ? 'Sacar el voto a' : 'Votar'} ${c.quien}, ${c.tema}`);
    votos.hidden = !resultados;
    if (veVotos) {
      const de = c.votaron.map(v => deQuien(v.nombre, v.mail)).join(', ');
      votos.textContent = c.votaron.length ? `${c.votaron.length} voto${c.votaron.length > 1 ? 's' : ''}: ${de}` : 'Sin votos';
    }
  }

  async function votar(c) {
    if (!c.mio && puestos() >= VOTOS) {
      toast(`Ya usaste tus ${VOTOS} votos. Sacá uno para votar este.`, 'err');
      return;
    }
    /* De a uno: con dos en camino, la cuenta de acá no sería la de la base. */
    const botones = [...fichas.map(f => f.boton), ...comoPost.nodos];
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
  const ver = h('button.btn.redes-ver', { 'aria-pressed': 'false', onclick: () => {
    resultados = !resultados;
    ver.textContent = resultados ? 'Ocultar votos' : 'Ver votos';
    ver.setAttribute('aria-pressed', String(resultados));
    ordenar();
    pintar();
  } }, 'Ver votos');
  function ordenar() {
    const orden = resultados ? [...fichas].sort((a, b) => b.c.votaron.length - a.c.votaron.length) : fichas;
    grilla.append(...orden.map(f => f.nodo));
    comoPost.ordenar(orden.map(f => f.c));
  }

  const cambiar = h('button.btn.redes-cambiar', { onclick: () => {
    vista = vista === 'post' ? 'stories' : 'post';
    soloUno(null);
    mostrarVista();
  } });
  function mostrarVista() {
    const esPost = vista === 'post';
    clear(cambiar).append(icono('instagram'), esPost ? 'Ver como stories' : 'Ver como post');
    grilla.hidden = esPost;
    comoPost.nodo.hidden = !esPost;
    if (esPost) comoPost.volver();
  }

  ordenar();
  pintar();
  mostrarVista();
  clear(nodo).append(
    h('div.redes-titulo', {},
      h('div', {},
        h('h2', {}, 'Votá los clips para redes'),
        h('p', {}, `La IA eligió estos ${lista.length}. Tocalos para verlos y votá hasta ${VOTOS}: con los más votados armamos el post de Instagram.`)),
      h('div.redes-botones', {}, veVotos ? ver : null, cambiar)),
    quedan, grilla, comoPost.nodo);
}
