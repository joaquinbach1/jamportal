/* ============================================================
   spotify-sync.js — la jam como playlist de Spotify
   ------------------------------------------------------------
   Arma (o pone al día) una playlist en la cuenta de Spotify del
   que lo pide, con los temas de la jam en el orden de la lista.

   Sin servidor: es el flujo "Authorization Code con PKCE", que
   Spotify recomienda justamente para apps que viven en el
   navegador. No hay client secret; el Client ID es público como
   la clave de Supabase de config.js. El token queda en este
   navegador (localStorage) y no pasa por la base.

   Cómo encuentra cada tema:
     1. Si el tema tiene el link fijado (spotifyUrl /track/…), ese.
     2. Si ya lo encontró antes en este navegador, ese.
     3. Si no, busca título + artista y se queda con el primero.
   Lo que no encuentra lo muestra al final, para fijarlo a mano.

   La playlist de cada jam se recuerda (también en localStorage):
   volver a sincronizar REEMPLAZA su contenido por la lista actual,
   así que se puede reordenar la jam y sincronizar de nuevo.

   Ojo con Spotify (feb 2026): las apps en "Development Mode"
   necesitan que el dueño tenga Premium y aceptan hasta 5 usuarios,
   que hay que cargar a mano en el dashboard de la app.
   ============================================================ */

import { SPOTIFY_CLIENT_ID } from './config.js';

const API = 'https://api.spotify.com/v1';
const AUTH = 'https://accounts.spotify.com';
const SCOPES = 'playlist-modify-private playlist-modify-public';

const K_TOKEN = 'jamportal.spotify.token';        // { access, refresh, vence }
const K_VERIF = 'jamportal.spotify.verifier';     // sessionStorage, mientras dura el login
const K_VOLVER = 'jamportal.spotify.volver';      // sessionStorage: { hash, jamId }
const K_PLAYLIST = 'jamportal.spotify.playlists'; // { [jamId]: { id, url } }
const K_MATCH = 'jamportal.spotify.match';        // { [songId]: { uri, nombre, artista } }

export const spotifyConfigurado = () => !!SPOTIFY_CLIENT_ID;

/** La dirección a la que vuelve Spotify. Tiene que estar cargada tal cual en el dashboard. */
export const redirectUri = () => location.origin + '/spotify-callback';

const leer = (k, def, st = localStorage) => {
  try { return JSON.parse(st.getItem(k)) ?? def; } catch { return def; }
};
const escribir = (k, v, st = localStorage) => st.setItem(k, JSON.stringify(v));

/* ---------- login ---------- */

function azar(n) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map(x => abc[x % abc.length]).join('');
}

async function challenge(verifier) {
  const dig = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(dig)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Manda a Spotify a pedir permiso. Al volver, se abre de nuevo esta jam. */
export async function irALogin(jamId) {
  const verifier = azar(64);
  sessionStorage.setItem(K_VERIF, verifier);
  escribir(K_VOLVER, { hash: location.hash, jamId }, sessionStorage);
  const q = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri(),
    scope: SCOPES,
    code_challenge_method: 'S256',
    code_challenge: await challenge(verifier),
  });
  location.assign(`${AUTH}/authorize?${q}`);
}

function guardarToken(t) {
  const viejo = leer(K_TOKEN, {});
  escribir(K_TOKEN, {
    access: t.access_token,
    refresh: t.refresh_token || viejo.refresh,   // al refrescar a veces no viene uno nuevo
    vence: Date.now() + (t.expires_in - 60) * 1000,
  });
}

async function pedirToken(params) {
  const res = await fetch(`${AUTH}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...params }),
  });
  if (!res.ok) throw new Error('Spotify no dio el permiso (' + res.status + ')');
  guardarToken(await res.json());
}

/**
 * Lo corre spotify-callback.html: cambia el código por el token y
 * vuelve a la jam, que abre sola el diálogo de sincronizar.
 */
export async function terminarLogin() {
  const p = new URLSearchParams(location.search);
  const volver = leer(K_VOLVER, {}, sessionStorage);
  const destino = '/' + (volver.hash || '#/jams');
  if (p.get('error')) { location.replace(destino); return; }
  const verifier = sessionStorage.getItem(K_VERIF);
  if (!p.get('code') || !verifier) { location.replace(destino); return; }
  await pedirToken({
    grant_type: 'authorization_code',
    code: p.get('code'),
    redirect_uri: redirectUri(),
    code_verifier: verifier,
  });
  sessionStorage.removeItem(K_VERIF);
  if (volver.jamId) sessionStorage.setItem('jamportal.spotify.pendiente', volver.jamId);
  sessionStorage.removeItem(K_VOLVER);
  location.replace(destino);
}

/** ¿Hay que abrir el diálogo apenas se dibuja esta jam? (vuelta del login) */
export function tomarPendiente(jamId) {
  if (sessionStorage.getItem('jamportal.spotify.pendiente') !== jamId) return false;
  sessionStorage.removeItem('jamportal.spotify.pendiente');
  return true;
}

export const conectado = () => !!leer(K_TOKEN, {}).refresh || !!leer(K_TOKEN, {}).access;
export const desconectar = () => localStorage.removeItem(K_TOKEN);

async function token() {
  const t = leer(K_TOKEN, {});
  if (t.access && Date.now() < t.vence) return t.access;
  if (!t.refresh) throw new SinSesion();
  try {
    await pedirToken({ grant_type: 'refresh_token', refresh_token: t.refresh });
  } catch {
    desconectar();
    throw new SinSesion();
  }
  return leer(K_TOKEN, {}).access;
}

export class SinSesion extends Error { constructor() { super('Hay que entrar con Spotify'); } }

/* ---------- API ---------- */

const pausa = ms => new Promise(r => setTimeout(r, ms));

async function api(ruta, { method = 'GET', body } = {}, intento = 0) {
  const res = await fetch(ruta.startsWith('http') ? ruta : API + ruta, {
    method,
    headers: {
      Authorization: 'Bearer ' + await token(),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 429 && intento < 4) {
    await pausa((Number(res.headers.get('Retry-After')) || 2) * 1000);
    return api(ruta, { method, body }, intento + 1);
  }
  if (res.status === 401 && intento === 0) {
    const t = leer(K_TOKEN, {}); t.vence = 0; escribir(K_TOKEN, t);   // forzar refresh
    return api(ruta, { method, body }, 1);
  }
  if (!res.ok) {
    let msg = '';
    try { msg = (await res.json()).error?.message || ''; } catch { /* sin cuerpo */ }
    const e = new Error(`Spotify ${res.status}${msg ? ': ' + msg : ''}`);
    e.status = res.status;
    throw e;
  }
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}

/* ---------- encontrar cada tema ---------- */

/** 'https://open.spotify.com/intl-es/track/4uLU6hMCjMI75M1A2tKUQC?si=…' → 'spotify:track:4uLU…' */
export function uriDeLink(url) {
  const m = String(url || '').match(/track[/:]([A-Za-z0-9]{22})/);
  return m ? 'spotify:track:' + m[1] : '';
}

const limpiar = t => String(t || '')
  .replace(/\(.*?\)|\[.*?\]/g, ' ')          // "(en vivo)", "[remaster]"
  .replace(/["“”]/g, '')
  .replace(/\s+/g, ' ').trim();

async function buscar(song) {
  const titulo = limpiar(song.titulo);
  const artista = limpiar(String(song.artista || '').split(/[,/&]| feat\.? | ft\.? /i)[0]);
  const intentos = [
    artista ? `track:"${titulo}" artist:"${artista}"` : '',
    [titulo, artista].filter(Boolean).join(' '),
  ].filter(Boolean);
  for (const q of intentos) {
    const r = await api('/search?' + new URLSearchParams({ q, type: 'track', limit: '5' }));
    const t = r?.tracks?.items?.[0];
    if (t) return { uri: t.uri, nombre: t.name, artista: (t.artists || []).map(a => a.name).join(', ') };
  }
  return null;
}

/** Los temas de la jam, en orden, con los de los medleys desplegados. Sin repetir. */
export function temasDeLaJam(jam, store) {
  const ids = [];
  for (const it of jam.items || []) {
    if (it.tipo === 'song' && it.songId) ids.push(it.songId);
    if (it.tipo === 'medley') for (const ms of it.songs || []) if (ms.songId) ids.push(ms.songId);
  }
  return [...new Set(ids)].map(id => store.song(id)).filter(Boolean);
}

/**
 * Sincroniza. `alAvanzar(i, total, song)` para la barrita.
 * Devuelve { playlist: { id, url }, filas: [{ song, match, origen }] }.
 */
export async function sincronizar(jam, store, { nueva = false, alAvanzar = () => {} } = {}) {
  const songs = temasDeLaJam(jam, store);
  const cache = leer(K_MATCH, {});
  const filas = [];

  for (let i = 0; i < songs.length; i++) {
    const s = songs[i];
    alAvanzar(i, songs.length, s);
    const fijo = uriDeLink(s.spotifyUrl);
    if (fijo) { filas.push({ song: s, match: { uri: fijo }, origen: 'fijo' }); continue; }
    const c = cache[s.id];
    /* el cache se invalida si cambiaron título o artista del tema */
    if (c && c.clave === s.titulo + '|' + s.artista) {
      filas.push({ song: s, match: c, origen: 'recordado' }); continue;
    }
    const m = await buscar(s);
    if (m) cache[s.id] = { ...m, clave: s.titulo + '|' + s.artista };
    filas.push({ song: s, match: m, origen: m ? 'buscado' : null });
  }
  escribir(K_MATCH, cache);
  alAvanzar(songs.length, songs.length, null);

  const playlists = leer(K_PLAYLIST, {});
  let pl = nueva ? null : playlists[jam.id];
  const nombre = 'JAM · ' + [jam.nombre, jam.fecha].filter(Boolean).join(' · ');
  const descripcion = 'La lista de la jam, armada desde JAM Portal.';

  if (pl) {
    /* si la borraron (o la dejó de seguir) en Spotify, se arma otra */
    try {
      await api(`/playlists/${pl.id}?fields=id`);
      await api(`/playlists/${pl.id}`, { method: 'PUT', body: { name: nombre } });
    } catch (e) {
      if (e instanceof SinSesion) throw e;
      pl = null;
    }
  }
  if (!pl) {
    const p = await api('/me/playlists', {
      method: 'POST',
      body: { name: nombre, description: descripcion, public: false },
    });
    pl = { id: p.id, url: p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}` };
    playlists[jam.id] = pl;
    escribir(K_PLAYLIST, playlists);
  }

  /* PUT reemplaza todo (hasta 100); el resto se agrega de a 100 */
  const uris = filas.filter(f => f.match).map(f => f.match.uri);
  await api(`/playlists/${pl.id}/items`, { method: 'PUT', body: { uris: uris.slice(0, 100) } });
  for (let i = 100; i < uris.length; i += 100) {
    await api(`/playlists/${pl.id}/items`, { method: 'POST', body: { uris: uris.slice(i, i + 100) } });
  }

  return { playlist: pl, filas };
}

/** La playlist que ya tiene esta jam, si alguna vez se sincronizó en este navegador. */
export const playlistDe = jamId => leer(K_PLAYLIST, {})[jamId] || null;
