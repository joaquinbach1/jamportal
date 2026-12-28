/* ============================================================
   youtube.js — el video de YouTube de cada tema
   ------------------------------------------------------------
   Los temas no tienen el link cargado: se busca título + artista
   (api/youtube.js) y se elige el candidato que mejor coincide.

   Lo elegido se recuerda en este navegador, como los temas de
   Spotify. Si el video no es el bueno se pega otro a mano, y ese
   manda hasta que se lo saque.

   Elegir es matemática pura, sin DOM ni red: se prueba con
   `node scripts/probar-youtube.mjs`.
   ============================================================ */

const K = 'jamportal.youtube';        // { [songId]: { id, titulo, canal, clave, fijo? } }
const A_LA_VEZ = 4;

const leer = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch { return {}; } };
const anotar = (songId, v) => {
  const todo = leer();
  if (v) todo[songId] = v; else delete todo[songId];
  try { localStorage.setItem(K, JSON.stringify(todo)); } catch { /* sin lugar: se busca de nuevo */ }
};

export const urlVideo = id => 'https://www.youtube.com/watch?v=' + id;

/** El id de un link de YouTube, en cualquiera de sus formas. '' si no es uno. */
export function idDeLink(link) {
  let u;
  try { u = new URL(String(link || '').trim().replace(/^(?!https?:)/i, 'https://')); } catch { return ''; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = '';
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com') id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/) || [])[1];
  return /^[\w-]{11}$/.test(id || '') ? id : '';
}

/* ---------- elegir ---------- */

const plano = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const sinAclarar = t => String(t || '').replace(/\s*[([][^)\]]*[)\]]/g, '').trim() || String(t || '');
const primerArtista = a => sinAclarar(a).split(/\s*[,/&]\s*|\s+(?:feat|ft)\.?\s+/i)[0];

/** Qué parte de las palabras de `a` están en `b`, de 0 a 1. */
function cuantoEsta(a, b) {
  const pal = plano(a).split(' ').filter(Boolean);
  const en = new Set(plano(b).split(' '));
  return pal.length ? pal.filter(x => en.has(x)).length / pal.length : 0;
}

/* Lo que no es el tema. Si la palabra está en el título del tema, no cuenta. */
const OTRA_COSA = ['karaoke', 'cover', 'tutorial', 'instrumental', 'reaction', 'reaccion',
  'lesson', 'backing track', 'como tocar', 'how to play', 'full album', 'album completo',
  'nightcore', 'slowed', 'sped up', '8d', 'remix', 'mashup'];
const EN_VIVO = ['en vivo', 'live', 'en directo', 'ao vivo'];

function puntos(song, v, puesto) {
  const titulo = ` ${plano(v.titulo)} `, tema = ` ${plano(song.titulo)} `;
  const dice = p => titulo.includes(` ${p} `) && !tema.includes(` ${p} `);
  let n = -puesto * 0.3;                                    // YouTube ya los trae ordenados
  n += cuantoEsta(sinAclarar(song.titulo), v.titulo) * 6;
  n += cuantoEsta(primerArtista(song.artista), v.titulo + ' ' + v.canal) * 4;
  if (OTRA_COSA.some(dice)) n -= 6;
  if (EN_VIVO.some(dice)) n -= 1.5;
  if (song.duracionSec && v.segundos) {
    const dif = Math.abs(v.segundos - song.duracionSec) / song.duracionSec;
    n -= Math.min(dif, 1) * 3;
  }
  return n;
}

/** El mejor candidato, o null si ninguno se parece al tema. */
export function elegir(song, videos) {
  const sirven = (videos || []).map((v, i) => ({ v, n: puntos(song, v, i) }))
    .filter(x => cuantoEsta(sinAclarar(song.titulo), x.v.titulo) >= 0.5)
    .sort((a, b) => b.n - a.n);
  return sirven[0]?.v || null;
}

/* ---------- buscar ---------- */

const claveDe = s => s.titulo + '|' + (s.artista || '');

/** Lo que ya se sabe del tema, sin salir a la red. Si le cambiaron el nombre, nada. */
export function videoSabido(song) {
  const v = leer()[song.id];
  return v && (v.fijo || v.clave === claveDe(song)) ? v : null;
}

export function fijarVideo(song, id) {
  const v = { id, titulo: '', canal: '', fijo: true };
  anotar(song.id, v);
  return v;
}

async function buscar(song) {
  const q = [sinAclarar(song.titulo), primerArtista(song.artista)].filter(Boolean).join(' ');
  const r = await fetch('/api/youtube?' + new URLSearchParams({ q }));
  if (!r.ok) throw new Error('YouTube no contestó');
  const v = elegir(song, (await r.json()).videos);
  if (!v) return null;
  const sabido = { id: v.id, titulo: v.titulo, canal: v.canal, clave: claveDe(song) };
  anotar(song.id, sabido);
  return sabido;
}

/**
 * El video de cada tema, de a pocos a la vez. `alTener(i, { video, error })`
 * avisa a medida que aparecen, que no es en orden.
 */
export async function buscarVideos(songs, alTener, seguir = () => true) {
  let prox = 0;
  const obrero = async () => {
    while (prox < songs.length && seguir()) {
      const i = prox++;
      let r;
      try { r = { video: videoSabido(songs[i]) || await buscar(songs[i]) }; }
      catch (e) { r = { video: null, error: e }; }
      if (seguir()) alTener(i, r);
    }
  };
  await Promise.all(Array.from({ length: A_LA_VEZ }, obrero));
}
