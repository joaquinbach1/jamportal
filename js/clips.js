/* ============================================================
   clips.js — los videos de cada jam
   ------------------------------------------------------------
   No viajan con app_estado: son muchos y solo hacen falta en su
   pantalla. Al arrancar se pide nada más que cuántos tiene cada
   jam, para la grilla, y la lista entera recién al abrirla.

   Son de la banda. Afuera se ven solo con el link de Clips
   (db/33), que es de una jam y de solo lectura.
   ============================================================ */

import { store, norm } from './store.js';
import { PublicoDriver } from './drivers/publico.js';

const FIRMA_SEG = 6 * 3600;      // lo que dura el permiso de cada miniatura
const FRESCO_MS = 3600 * 1000;   // pasado esto se vuelve a pedir la lista

let cuentas = {};
const listas = new Map();        // jamId → { cuando, clips }

export const cuantosClips = jamId => cuentas[jamId] || 0;

/** Las jams que tienen clips, la más nueva primero. */
export const jamsConClips = () => store.jams.filter(j => cuantosClips(j.id))
  .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));

/** Trae las cuentas. Si la base todavía no tiene la tabla, no hay clips. */
export async function contarClips() {
  if (store.publico || !store.driver) return false;
  try { cuentas = (await store.driver.rpc('clips_por_jam')) || {}; }
  catch (e) { console.warn('No pude contar los clips:', e.message); }
  return Object.keys(cuentas).length > 0;
}

/** Los clips ya traídos, para dibujar sin esperar. */
export function clipsLeidos(jamId) {
  const l = listas.get(jamId);
  return l && Date.now() - l.cuando < FRESCO_MS ? l.clips : null;
}

export async function traerClips(jamId) {
  const clips = await store.driver.clipsDe(jamId);
  const fotos = await store.driver.firmarMiniaturas(clips.map(c => c.miniatura).filter(Boolean), FIRMA_SEG)
    .catch(e => { console.warn('Clips sin miniatura:', e.message); return new Map(); });
  for (const c of clips) c.foto = fotos.get(c.miniatura) || '';
  listas.set(jamId, { cuando: Date.now(), clips });
  return clips;
}

/* ---------- corregir ---------- */
/** Le falta una persona: la IA no supo quién canta, o no está segura. */
export const porRevisar = c => c.estado === 'sin identificar' || c.estado === 'dudoso';

/** Guarda la corrección y deja el clip como quedó en la base. */
export async function corregirClip(clip, cambios) {
  Object.assign(clip, await store.driver.corregirClip(clip.id, cambios, clip.revisado_en));
}

/** La estrella es de toda la banda. Se ve al toque y, si no se pudo
    guardar, vuelve a como estaba. */
export async function marcarFavorito(clip, si) {
  clip.favorito = si;
  try { await store.driver.marcarFavorito(clip.id, si); }
  catch (e) { clip.favorito = !si; throw e; }
}

/** «All Night Long (2003 Edit)» → «all night long»; «12. Perra» → «perra». */
const pelado = t => norm((t || '').replace(/^\d+[a-z]?\. /, '').replace(/\s*\([^)]*\)\s*$/, ''));

/**
 * Los temas de la jam en el orden del show, con quién los canta según la
 * lista. Se numeran como en los clips («12. Perra», «25a. Azúcar amargo»)
 * y, si un clip ya usa ese tema, se respeta su nombre.
 */
export function temasDelShow(jam, clips) {
  const usados = new Map(clips.map(c => [pelado(c.tema), c.tema]));
  const temas = [];
  const sumar = (it, numero) => {
    const titulo = store.song(it.songId)?.titulo;
    if (!titulo) return;
    temas.push({
      nombre: usados.get(pelado(titulo)) || `${numero}. ${titulo.replace(/\s*\([^)]*\)\s*$/, '')}`,
      cantan: (it.cantantes || []).filter(Boolean),
    });
  };
  let n = 0;
  for (const it of jam.items || []) {
    if (it.tipo === 'song') sumar(it, ++n);
    if (it.tipo === 'medley') {
      n++;
      (it.songs || []).forEach((s, i) => sumar(s, n + String.fromCharCode(97 + i)));
    }
  }
  return temas;
}

/** Quiénes pueden ser: los que cantan ese tema según la lista y, como el
    tema es aproximado, los del anterior y el siguiente. */
export function quienesPueden(clip, temas) {
  const i = temas.findIndex(t => t.nombre === clip.tema);
  if (i < 0) return [];
  return [...new Set([temas[i], temas[i - 1], temas[i + 1]].flatMap(t => (t ? t.cantan : [])))];
}

/* ---------- el link para compartir ---------- */
/** La dirección con los filtros puestos. Van en el hash, que no llega a
    ningún servidor. */
export function linkDeClips(token, filtros) {
  const puestos = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v)).toString();
  return `${location.origin}/#/c/${token}${puestos ? '?' + puestos : ''}`;
}

/** Lo que ve quien abre el link. @returns {Promise<{jam, clips}|null>} null si lo cortaron */
export async function clipsDelLink(token) {
  const datos = await new PublicoDriver({ ...store.configNube(), token }).rpc('clips_publicos', { t: token });
  /* La miniatura nuestra es privada; la de Drive se ve igual que el video. */
  for (const c of datos ? datos.clips : []) c.foto = `https://drive.google.com/thumbnail?id=${encodeURIComponent(c.id)}&sz=w400`;
  return datos;
}

export const enDrive = c => `https://drive.google.com/file/d/${encodeURIComponent(c.id)}/view`;
export const paraVerAca = c => `https://drive.google.com/file/d/${encodeURIComponent(c.id)}/preview`;
