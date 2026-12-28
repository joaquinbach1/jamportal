/* ============================================================
   youtube-jam.js — copiar los links de YouTube de toda la jam
   ------------------------------------------------------------
   Busca el video de cada tema, muestra cuál encontró para poder
   corregirlo, y copia todos los links en el orden de la lista.

   La copia sale de un toque y no sola al terminar: el navegador
   solo deja escribir en el portapapeles justo después de un clic.
   ============================================================ */

import { h, modal, toast, copiar } from '../ui.js';
import { temasDeLaJam } from '../spotify-sync.js';
import { buscarVideos, fijarVideo, idDeLink, urlVideo } from '../youtube.js';

const K_NOMBRES = 'jamportal.youtube.nombres';

export function dialogoYoutube(jam, store) {
  const songs = temasDeLaJam(jam, store);
  if (!songs.length) { toast('La jam todavía no tiene temas', 'err'); return; }

  const filas = songs.map(song => ({ song, video: null, error: null, listo: false }));
  let abierto = true;

  const estado = h('div.method-hint', { 'aria-live': 'polite' });
  const lista = h('div.yt-lista');
  const nombres = h('input', { type: 'checkbox', checked: localStorage.getItem(K_NOMBRES) === '1' });
  nombres.onchange = () => localStorage.setItem(K_NOMBRES, nombres.checked ? '1' : '');
  const btnReintentar = h('button.btn.ghost', { onclick: () => buscarFaltantes() }, 'Buscar de nuevo');
  const btnCopiar = h('button.btn.primary', { onclick: copiarLinks });

  function copiarLinks() {
    copiar(filas.filter(f => f.video).map(f => (nombres.checked
      ? [f.song.titulo, f.song.artista].filter(Boolean).join(' — ') + ': ' : '')
      + urlVideo(f.video.id)).join('\n'));
  }

  function pintarEstado() {
    const listos = filas.filter(f => f.listo).length;
    const con = filas.filter(f => f.video).length;
    const buscando = listos < filas.length;
    const sin = listos - con;
    estado.textContent = buscando
      ? `Buscando en YouTube: ${listos} de ${filas.length}…`
      : sin ? `${con} de ${filas.length} temas con link. Los que faltan no se copian: podés pegarles el link con ✎.`
        : `Los ${filas.length} temas tienen link. Si alguno no es el que va, cambialo con ✎.`;
    btnCopiar.disabled = buscando || !con;
    btnCopiar.textContent = con === 1 ? 'Copiar 1 link' : `Copiar ${con} links`;
    btnReintentar.style.display = !buscando && filas.some(f => f.error) ? '' : 'none';
  }

  function pintarFila(f) {
    const { song, video } = f;
    const detalle = !f.listo ? 'buscando…'
      : video ? h('a', { href: urlVideo(video.id), target: '_blank', rel: 'noopener' },
          video.fijo ? 'link puesto a mano' : [video.titulo, video.canal].filter(Boolean).join(' · '))
        : f.error ? 'no se pudo buscar' : 'no encontrado';
    f.nodo.replaceChildren(
      h('div.yt-tema', {},
        h('div', {}, h('b', {}, song.titulo), song.artista ? ' — ' + song.artista : ''),
        h('div.yt-video' + (f.listo && !video ? '.falta' : ''), {}, detalle)),
      h('button.icon-btn', {
        title: 'Poner otro link', 'aria-label': 'Poner otro link a ' + song.titulo,
        onclick: () => editarFila(f),
      }, '✎'));
  }

  function editarFila(f) {
    const campo = h('input', {
      type: 'text', inputMode: 'url', placeholder: 'Pegá el link de YouTube', 'aria-label': 'Link de YouTube de ' + f.song.titulo,
    });
    const guardar = () => {
      const id = idDeLink(campo.value);
      if (!id) { toast('Ese no es un link de un video de YouTube', 'err'); campo.focus(); return; }
      Object.assign(f, { video: fijarVideo(f.song, id), error: null, listo: true });
      pintarFila(f);
      pintarEstado();
    };
    campo.onkeydown = e => {
      if (e.key === 'Enter') guardar();
      if (e.key === 'Escape') { e.stopPropagation(); pintarFila(f); }
    };
    f.nodo.replaceChildren(
      h('div.yt-tema', {}, h('div', {}, h('b', {}, f.song.titulo)), campo),
      h('button.btn.sm', { onclick: guardar }, 'Guardar'));
    campo.focus();
  }

  async function buscarFaltantes() {
    const faltan = filas.filter(f => !f.video);
    faltan.forEach(f => { f.listo = false; f.error = null; pintarFila(f); });
    pintarEstado();
    await buscarVideos(faltan.map(f => f.song), (i, { video, error }) => {
      const f = faltan[i];
      if (f.listo) return;                    // le pegaron un link mientras buscaba
      Object.assign(f, { video, error: error || null, listo: true });
      if (!f.nodo.querySelector('input')) pintarFila(f);
      pintarEstado();
    }, () => abierto);
  }

  filas.forEach(f => { f.nodo = h('div.yt-fila'); lista.appendChild(f.nodo); });
  modal({
    title: 'Links de YouTube',
    wide: true,
    foco: false,
    body: [estado, lista, h('label.yt-nombres', {}, nombres, 'Copiar también el nombre de cada tema')],
    footer: [btnReintentar, btnCopiar],
    onClose: () => { abierto = false; },
  });
  buscarFaltantes();
}
