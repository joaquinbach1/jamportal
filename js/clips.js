/* ============================================================
   clips.js — los videos de cada jam
   ------------------------------------------------------------
   No viajan con app_estado: son muchos y solo hacen falta en su
   pantalla. Al arrancar se pide nada más que cuántos tiene cada
   jam, para la grilla, y la lista entera recién al abrirla.

   Por un link compartido no se ven: son de la banda.
   ============================================================ */

import { store } from './store.js';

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

export const enDrive = c => `https://drive.google.com/file/d/${encodeURIComponent(c.id)}/view`;
export const paraVerAca = c => `https://drive.google.com/file/d/${encodeURIComponent(c.id)}/preview`;
