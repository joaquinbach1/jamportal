/* ============================================================
   spotify-jam.js — el diálogo de "Sincronizar con Spotify"
   ------------------------------------------------------------
   Tres estados: falta configurar la app (no hay Client ID), falta
   entrar con Spotify, o listo para sincronizar. Al terminar muestra
   qué tema quedó con qué, y lo que no apareció.
   ============================================================ */

import { h, modal, toast } from '../ui.js';
import {
  spotifyConfigurado, redirectUri, irALogin, conectado, desconectar,
  sincronizar, playlistDe, temasDeLaJam, SinSesion,
} from '../spotify-sync.js';

const p = (txt, extra = {}) => h('p', { style: { margin: 0, color: 'var(--txt-2)', lineHeight: '1.6', ...extra } }, txt);

export function dialogoSpotify(jam, store) {
  if (!spotifyConfigurado()) {
    const m = modal({
      title: 'Spotify todavía no está configurado',
      body: [
        p('Para crear playlists hace falta registrar la app en Spotify una vez:'),
        h('ol', { style: { margin: 0, paddingLeft: '20px', lineHeight: '1.8', color: 'var(--txt-2)' } },
          h('li', {}, 'Entrar a developer.spotify.com/dashboard y crear una app (Web API).'),
          h('li', {}, ['Cargar como Redirect URI: ', h('code', {}, redirectUri())]),
          h('li', {}, 'Copiar el Client ID a js/config.js (SPOTIFY_CLIENT_ID).'),
          h('li', {}, 'En User Management, sumar el mail de Spotify de cada persona que lo va a usar (hasta 5).')),
      ],
      footer: [h('button.btn.primary', { onclick: () => m.close() }, 'Entendido')],
    });
    return;
  }

  const songs = temasDeLaJam(jam, store);
  const previa = playlistDe(jam.id);

  if (!conectado()) {
    const m = modal({
      title: 'Sincronizar con Spotify',
      body: [
        p(`Arma una playlist en tu cuenta de Spotify con los ${songs.length} temas de esta jam, en orden.`),
        p('Primero hay que entrar con tu cuenta. Spotify te pregunta si das permiso y volvés acá.',
          { fontSize: '13px' }),
      ],
      footer: [
        h('button.btn.ghost', { onclick: () => m.close() }, 'Cancelar'),
        h('button.btn.primary', { onclick: () => irALogin(jam.id) }, 'Entrar con Spotify'),
      ],
    });
    return;
  }

  const estado = h('div.method-hint');
  const lista = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '46vh', overflowY: 'auto' } });
  const btnSync = h('button.btn.primary');
  const btnNueva = h('button.btn.ghost', { title: 'Dejar la playlist anterior como está y armar otra' }, 'Crear otra playlist');
  let corriendo = false;

  function pintarInicio() {
    estado.textContent = previa
      ? `Esta jam ya tiene playlist. Sincronizar la reemplaza por la lista de ahora (${songs.length} temas).`
      : `Se crea una playlist privada con los ${songs.length} temas de la jam, en orden.`;
    btnSync.textContent = previa ? '♫ Volver a sincronizar' : '♫ Crear playlist';
    btnNueva.style.display = previa ? '' : 'none';
  }

  async function correr(nueva) {
    if (corriendo) return;
    corriendo = true;
    btnSync.disabled = btnNueva.disabled = true;
    lista.replaceChildren();
    try {
      const r = await sincronizar(jam, store, {
        nueva,
        alAvanzar: (i, total, s) => {
          estado.textContent = s ? `Buscando ${i + 1} de ${total}: ${s.titulo}…` : 'Armando la playlist…';
        },
      });
      const faltan = r.filas.filter(f => !f.match);
      estado.replaceChildren(
        h('b', {}, `Listo: ${r.filas.length - faltan.length} de ${r.filas.length} temas en la playlist. `),
        h('a', { href: r.playlist.url, target: '_blank', rel: 'noopener' }, 'Abrir en Spotify ↗'),
        faltan.length ? h('div', { style: { marginTop: '6px' } },
          `${faltan.length} no aparecieron: se pueden fijar con el link de Spotify en la ficha del tema.`) : null);
      for (const f of r.filas) {
        lista.appendChild(h('div', { style: { display: 'flex', gap: '8px', fontSize: '13px', alignItems: 'baseline' } },
          h('span', { style: { width: '16px', color: f.match ? 'var(--ok, #2a7)' : 'var(--danger, #c33)' } }, f.match ? '✓' : '✕'),
          h('span', { style: { flex: '1' } },
            h('b', {}, f.song.titulo), ' — ', f.song.artista || ''),
          h('span', { style: { color: 'var(--txt-3, #888)', fontSize: '12px', textAlign: 'right' } },
            !f.match ? 'no encontrado'
              : f.origen === 'fijo' ? 'link fijado'
              : f.match.nombre ? `${f.match.nombre} · ${f.match.artista}` : '')));
      }
      btnSync.textContent = '♫ Volver a sincronizar';
      btnNueva.style.display = '';
      toast('Playlist sincronizada', 'ok');
    } catch (e) {
      if (e instanceof SinSesion) { irALogin(jam.id); return; }
      console.error(e);
      estado.textContent = 'No se pudo: ' + e.message
        + (e.status === 403 ? ' — ¿tu mail de Spotify está cargado en la app (User Management)?' : '');
    } finally {
      corriendo = false;
      btnSync.disabled = btnNueva.disabled = false;
    }
  }

  btnSync.onclick = () => correr(false);
  btnNueva.onclick = () => correr(true);
  pintarInicio();

  const m = modal({
    title: 'Sincronizar con Spotify',
    wide: true,
    body: [estado, lista],
    footer: [
      h('button.btn.ghost', {
        title: 'Olvidar tu cuenta de Spotify en este navegador',
        onclick: () => { desconectar(); toast('Spotify desconectado'); m.close(); },
      }, 'Desconectar'),
      btnNueva,
      btnSync,
    ],
  });
}
