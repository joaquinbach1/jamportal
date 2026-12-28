/* ============================================================
   views/video-tema.js — el tema sonando mientras se leen los acordes
   ------------------------------------------------------------
   Es el reproductor de YouTube tal cual, en una esquina y chico. Más
   chico no se puede, ni esconderlo: YouTube pide 200 × 200 a la vista
   y nada encima (developers.google.com/youtube/terms/required-minimum-functionality).

   Vive en el body y no en la vista: la página se redibuja sola cuando
   otro cambia algo, y ahí la música se cortaría. Se va al salir del tema.
   ============================================================ */

import { h, toast } from '../ui.js';
import { buscarVideos, urlVideo, videoSabido } from '../youtube.js';

let abierto = null;             // { songId, caja, alCerrar }

function cerrar() {
  const a = abierto;
  abierto = null;
  a?.caja.remove();
  a?.alCerrar();
}

window.addEventListener('hashchange', () => {
  const [ruta] = location.hash.split('?');
  if (abierto && ruta !== '#/cifra/' + encodeURIComponent(abierto.songId)) cerrar();
});

function abrir(song, id, alCerrar) {
  const src = `https://www.youtube.com/embed/${id}?` + new URLSearchParams({ autoplay: 1, playsinline: 1, rel: 0 });
  const caja = h('div.video-tema', { role: 'region', 'aria-label': `Video de «${song.titulo}»` },
    h('div.video-tema-barra', {},
      h('a', { href: urlVideo(id), target: '_blank', rel: 'noopener' }, 'YouTube ↗'),
      h('button.icon-btn', { title: 'Cerrar el video', onclick: cerrar }, '✕')),
    h('iframe', {
      src, title: `YouTube: ${song.titulo}`, width: 200, height: 200,
      allow: 'autoplay; encrypted-media; fullscreen', referrerPolicy: 'strict-origin-when-cross-origin',
    }));
  document.body.append(caja);
  abierto = { songId: song.id, caja, alCerrar };
}

export function botonVideo(song) {
  /* Se busca al entrar, no al tocar: el celular solo deja que arranque
     solo si el video sale en el mismo toque. */
  let video = videoSabido(song);
  let error = null;
  const buscando = video ? null
    : buscarVideos([song], (_, r) => { video = r.video; error = r.error; });

  const boton = h('button.btn.sm', { onclick: async () => {
    if (abierto?.songId === song.id) { cerrar(); return; }
    if (!video) { boton.disabled = true; await buscando; boton.disabled = false; }
    if (!boton.isConnected) return;
    if (!video) { toast(error ? 'YouTube no contestó, probá de nuevo en un rato' : 'No encontré el video de este tema', 'err'); return; }
    abrir(song, video.id, pintar);
    pintar();
  } });
  function pintar() { boton.textContent = abierto?.songId === song.id ? '■ Cerrar video' : '▶ Escuchar'; }

  /* Si la página se redibujó con el video abierto, este botón es el que queda. */
  if (abierto?.songId === song.id) abierto.alCerrar = pintar;
  pintar();
  return boton;
}
