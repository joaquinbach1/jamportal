/* ============================================================
   views/video-tema.js — el tema sonando mientras se leen los acordes
   ------------------------------------------------------------
   Es el reproductor de YouTube tal cual, en una esquina y chico. Más
   chico no se puede, ni esconderlo: YouTube pide 200 × 200 a la vista
   y nada encima (developers.google.com/youtube/terms/required-minimum-functionality).

   Vive en el body y no en la vista: la página se redibuja sola cuando
   otro cambia algo, y ahí la música se cortaría. Se va al salir del tema.

   Los minutos de las partes son de una grabación en particular: si los
   acordes salieron de un video, es ese el que suena y no el del buscador.
   ============================================================ */

import { h, toast } from '../ui.js';
import { buscarVideos, urlVideo, videoSabido } from '../youtube.js';

let abierto = null;             // { songId, caja, ir, reloj, alternar, sonando, sinApi }
const videos = new Map();       // songId → { video, error, buscando }
const grabaciones = new Map();  // songId → el id del video de donde salieron los acordes

/** Este tema suena con este video, que es el de sus minutos. */
export function usarGrabacion(songId, id) { if (id) grabaciones.set(songId, id); }

let api = null;
/** La API del reproductor de YouTube: hace falta para saltar sin recargarlo. */
function traerApi() {
  api ||= new Promise((listo, mal) => {
    window.onYouTubeIframeAPIReady = () => listo(window.YT);
    document.head.append(h('script', { src: 'https://www.youtube.com/iframe_api', onerror: () => { api = null; mal(new Error('sin API de YouTube')); } }));
  });
  return api;
}

function cerrar() {
  const a = abierto;
  abierto = null;
  a?.caja.remove();
  avisar();
}

window.addEventListener('hashchange', () => {
  const [ruta] = location.hash.split('?');
  if (abierto && ruta !== '#/cifra/' + encodeURIComponent(abierto.songId)) cerrar();
});

function abrir(song, id, desde) {
  const src = s => `https://www.youtube.com/embed/${id}?` + new URLSearchParams({
    autoplay: 1, playsinline: 1, rel: 0, enablejsapi: 1, origin: location.origin, start: s,
  });
  const marco = h('iframe', {
    src: src(desde), title: `YouTube: ${song.titulo}`, width: 200, height: 200,
    allow: 'autoplay; encrypted-media; fullscreen', referrerPolicy: 'strict-origin-when-cross-origin',
  });
  const caja = h('div.video-tema', { role: 'region', 'aria-label': `Video de «${song.titulo}»` },
    h('div.video-tema-barra', {},
      h('a', { href: urlVideo(id), target: '_blank', rel: 'noopener' }, 'YouTube ↗'),
      h('button.icon-btn', { title: 'Cerrar el video', onclick: cerrar }, '✕')),
    marco);
  document.body.append(caja);

  /* Hasta que la API conteste, saltar es volver a cargarlo desde ahí. */
  const este = { songId: song.id, caja, ir: s => { marco.src = src(s); } };
  abierto = este;
  traerApi().then(YT => {
    if (abierto !== este) return;
    const anotar = estado => {
      este.sonando = estado === YT.PlayerState.PLAYING || estado === YT.PlayerState.BUFFERING;
      if (abierto === este) avisar();
    };
    const p = new YT.Player(marco, { events: {
      onReady: () => {
        este.ir = s => { p.seekTo(s, true); p.playVideo(); };
        este.reloj = relojDe(p);
        este.alternar = () => (este.sonando ? p.pauseVideo() : p.playVideo());
        anotar(p.getPlayerState());
      },
      onStateChange: e => anotar(e.data),
    } });
  }).catch(e => {
    console.warn(e.message);
    este.sinApi = true;
    if (abierto === este) avisar();
  });
}

/** YouTube avisa por dónde va cada tanto: en el medio se cuenta acá. */
function relojDe(p) {
  let dicho = null, cuando = 0;
  return () => {
    const s = p.getCurrentTime();
    if (s !== dicho) { dicho = s; cuando = performance.now(); }
    if (p.getPlayerState() !== window.YT.PlayerState.PLAYING) return s;
    return s + Math.min((performance.now() - cuando) / 1000 * p.getPlaybackRate(), 1);
  };
}

/** Por qué segundo va el tema, o null si no hay video abierto. */
export const segundoDelVideo = song => (abierto?.songId === song.id && abierto.reloj ? abierto.reloj() : null);

/* Se busca al entrar, no al tocar: el celular solo deja que arranque solo
   si el video sale en el mismo toque. */
function preparar(song) {
  const v = { video: videoSabido(song), error: null, buscando: null };
  if (!v.video) v.buscando = buscarVideos([song], (_, r) => { v.video = r.video; v.error = r.error; });
  videos.set(song.id, v);
}

/** Pone el tema desde ese segundo; si ya está sonando, salta. */
export async function tocarDesde(song, segundos) {
  if (abierto?.songId === song.id) { abierto.ir(segundos); return; }
  const v = videos.get(song.id);
  let id = grabaciones.get(song.id) || v?.video?.id;
  if (!id) {
    const aca = location.hash;
    await v?.buscando;
    if (location.hash !== aca || abierto) return;
    id = v?.video?.id;
  }
  if (!id) { toast(v?.error ? 'YouTube no contestó, probá de nuevo en un rato' : 'No encontré el video de este tema', 'err'); return; }
  abrir(song, id, segundos);
  avisar();
}

/* El botón de la página abierta. Si se redibuja, manda el nuevo. */
let avisar = () => {};

/** Play y pausa de todo el tema, siempre a mano en la esquina libre. */
export function botonVideo(song) {
  preparar(song);
  const boton = h('button.btn.primary.play-tema', { onclick: () => {
    if (abierto?.songId !== song.id) tocarDesde(song, 0);
    else if (abierto.alternar) abierto.alternar();
    else if (abierto.sinApi) cerrar();
  } });
  avisar = () => {
    const a = abierto?.songId === song.id ? abierto : null;
    boton.textContent = !a ? '▶ Escuchar' : a.sinApi ? '■ Cerrar' : !a.alternar ? 'Cargando…' : a.sonando ? '❚❚ Pausa' : '▶ Seguir';
  };
  avisar();
  return boton;
}
