/* ============================================================
   cifra.js — links a Cifra Club (acordes / partituras)
   ------------------------------------------------------------
   Cifra Club expone su buscador en solr.sscdn.co con CORS
   abierto, así que se puede consultar desde el navegador.
   La respuesta viene envuelta en paréntesis: `({...})`.

   Cada resultado trae:
     m = título · a = artista · d = slug de artista · u = slug del tema
   y la página es https://www.cifraclub.com/{d}/{u}/

   De algunos temas los acordes ya están en la base (tabla `cifra`,
   db/42): esos se abren adentro, en #/cifra/:id.
   ============================================================ */

import { norm, store } from './store.js';

const API = 'https://solr.sscdn.co/cc/h2/';
const cache = new Map();

/** Saca aclaraciones entre paréntesis: "(tocan la vers. HIM)", "(feat. X)". */
function limpiarTitulo(t) {
  return (t || '').replace(/\s*[([][^)\]]*[)\]]/g, '').trim() || t || '';
}

/** "Pappo / Riff / Pappo's Blues" → ["Pappo / Riff…", "Pappo", "Riff", …] */
function variantesArtista(a) {
  const partes = (a || '').split(/\s*[/&]\s*|\s+ft\.?\s+|\s+feat\.?\s+/i)
    .map(s => s.trim())
    .filter(s => s && !['tropical', 'cumbia', 'cuarteto'].includes(s.toLowerCase()));
  const todas = [a, ...partes];
  const vistos = new Set();
  return todas.filter(v => {
    const n = norm(v);
    if (!n || vistos.has(n)) return false;
    vistos.add(n);
    return true;
  });
}

async function consultar(q, limit = 12) {
  if (cache.has(q)) return cache.get(q);
  const res = await fetch(`${API}?q=${encodeURIComponent(q)}&limit=${limit}`);
  if (!res.ok) throw new Error('cifraclub ' + res.status);
  let texto = (await res.text()).trim();
  if (texto.startsWith('(')) texto = texto.slice(1, -1);      // desenvolver
  const docs = (JSON.parse(texto).response?.docs || [])
    .filter(d => d.t === '2' && d.d && d.u);                   // t=2 → cifra de un tema
  cache.set(q, docs);
  return docs;
}

function artistaCoincide(deCifra, variantes) {
  const n = norm(deCifra);
  return variantes.some(v => {
    const nv = norm(v);
    return nv && (n === nv || n.includes(nv) || nv.includes(n));
  });
}

/**
 * Busca la cifra de un tema.
 * @returns {Promise<{url, artista, confianza:'alta'|'media'}|null>}
 *          'media' = el título coincide pero la cifra es de otro artista (cover).
 */
export async function buscarCifra(titulo, artista) {
  const t = limpiarTitulo(titulo);
  const nt = norm(t);
  if (!nt) return null;
  const vars = variantesArtista(artista);

  const consultas = [...vars.slice(0, 3).map(v => `${t} ${v}`), t];

  for (const q of consultas) {
    let docs;
    try { docs = await consultar(q); } catch { continue; }

    // 1) título exacto + artista coincidente
    const exacta = docs.find(d => norm(d.m) === nt && artistaCoincide(d.a, vars));
    if (exacta) return armar(exacta, 'alta');

    // 2) artista coincidente y título contenido (versiones, "solo", etc.)
    const parcial = docs.find(d => artistaCoincide(d.a, vars) && (nt.includes(norm(d.m)) || norm(d.m).includes(nt)));
    if (parcial) return armar(parcial, 'alta');
  }

  // 3) último recurso: título exacto de otro artista → se marca como dudosa
  try {
    const docs = await consultar(t);
    const cover = docs.find(d => norm(d.m) === nt);
    if (cover) return armar(cover, 'media');
  } catch { /* sin red */ }

  return null;
}

function armar(d, confianza) {
  return { url: `https://www.cifraclub.com/${d.d}/${d.u}/`, artista: d.a, confianza };
}

/** Link de búsqueda manual, para cuando no encontramos nada. */
export function urlBusqueda(titulo, artista) {
  return 'https://www.cifraclub.com/?q=' + encodeURIComponent(`${titulo} ${artista || ''}`.trim());
}

/* ---------- los que ya están en la base ---------- */
let conCifra = new Set();

/** Qué temas tienen los acordes adentro. Si la base todavía no tiene la tabla, ninguno. */
export async function contarCifras() {
  if (store.publico || !store.driver) return false;
  try { conCifra = new Set(await store.driver.rpc('temas_con_cifra')); }
  catch (e) { console.warn('No pude ver qué temas tienen acordes:', e.message); }
  return conCifra.size > 0;
}

export const tieneCifra = songId => conCifra.has(songId);

/** Todas las versiones de un tema, en el orden de Cifra Club. */
export const traerCifras = songId => store.driver.cifrasDe(songId);

/**
 * Guarda las partes corregidas y las deja puestas en la versión; con null
 * vuelve a la de Cifra Club. Si otro la corrigió mientras tanto no lo pisa:
 * trae lo suyo y tira un error con `conflicto`.
 */
export async function guardarPartes(version, partes) {
  const quedo = await store.driver.guardarPartes(version, partes);
  if (quedo) { Object.assign(version, quedo); return; }
  const actual = (await traerCifras(version.song_id)).find(v => v.version === version.version);
  if (actual) Object.assign(version, actual);
  throw Object.assign(new Error('Otro corrigió esta versión'), { conflicto: true });
}

let guardando = Promise.resolve();

/** Recuerda en la cuenta la versión y el tono elegidos. De a uno, para que
    quede el último aunque se toque rápido. */
export function elegirCifra(version, semitonos) {
  guardando = guardando.then(() => store.driver.elegirCifra(version, semitonos))
    .catch(e => console.warn('No pude recordar la versión elegida:', e.message));
}

/** Abre la cifra que ya se conoce: adentro si está, y si no en Cifra Club.
    Con la jam de donde se viene se ven las notas de esa jam.
    Devuelve false si no hay ninguna y hay que buscarla. */
export function abrirCifra(song, jamId) {
  if (tieneCifra(song.id)) {
    location.hash = '#/cifra/' + encodeURIComponent(song.id) + (jamId ? '?jam=' + encodeURIComponent(jamId) : '');
    return true;
  }
  if (song.cifraUrl) { window.open(song.cifraUrl, '_blank', 'noopener'); return true; }
  return false;
}
