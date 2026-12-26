/* ============================================================
   clips.js — los videos de cada jam
   ------------------------------------------------------------
   No viajan con app_estado: son muchos y solo hacen falta en su
   pantalla. Al arrancar se pide nada más que cuántos tiene cada
   jam, para la grilla, y la lista entera recién al abrirla.

   Son de la banda. Afuera se ven solo con el link de Clips (db/33),
   que es de una jam y pide entrar con Google: deja votar, marcar
   favoritos, proponer, y corregir quién canta y qué canción es.

   La selección para redes es otra lista (db/36): pedacitos cortados,
   con un tope de votos por persona.
   ============================================================ */

import { store, norm } from './store.js';
import { PostgresDriver } from './drivers/postgres.js';

const FIRMA_SEG = 6 * 3600;      // lo que dura el permiso de cada miniatura
const FRESCO_MS = 3600 * 1000;   // pasado esto se vuelve a pedir la lista

let delLink = null;              // { driver, token, nombres } si se entró por el link
const driver = () => (delLink ? delLink.driver : store.driver);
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
  if (delLink) return (await clipsDelLink(delLink.token)).clips;
  const clips = await store.driver.clipsDe(jamId);
  const fotos = await store.driver.firmarMiniaturas(clips.map(c => c.miniatura).filter(Boolean), FIRMA_SEG)
    .catch(e => { console.warn('Clips sin miniatura:', e.message); return new Map(); });
  for (const c of clips) c.foto = fotos.get(c.miniatura) || '';
  listas.set(jamId, { cuando: Date.now(), clips });
  return clips;
}

/** Los de todas las jams, la más nueva primero. @returns {Promise<{jam, clips}[]>} */
export async function traerTodosLosClips() {
  if (!jamsConClips().length) await contarClips();
  return Promise.all(jamsConClips().map(async jam => ({ jam, clips: clipsLeidos(jam.id) || await traerClips(jam.id) })));
}

/* ---------- corregir ---------- */
/** Suena un video por vez en toda la pantalla: el que arranca frena al anterior. */
let frenar = null;
export function soloUno(comoFrenarlo) {
  if (frenar && frenar !== comoFrenarlo) frenar();
  frenar = comoFrenarlo;
}

/** Le falta una persona: la IA no supo quién canta, o no está segura. */
export const porRevisar = c => c.estado === 'sin identificar' || c.estado === 'dudoso';

/** Guarda la corrección y deja el clip como quedó en la base. */
export async function corregirClip(clip, cambios) {
  Object.assign(clip, delLink
    ? await delLink.driver.rpc('corregir_clip_publico', {
      t: delLink.token, p_id: clip.id, p_cambios: cambios, p_visto: clip.revisado_en || null })
    : await store.driver.corregirClip(clip.id, cambios, clip.revisado_en));
}

/** Cada uno tiene su estrella y el clip lleva la cuenta. Se ve al toque
    y, si no se pudo guardar, vuelve a como estaba. */
export async function marcarFavorito(clip, si) {
  clip.mio = si;
  try { clip.favoritos = await driver().marcarFavorito(clip.id, si); }
  catch (e) { clip.mio = !si; throw e; }
}

/** Lo propone para redes, o retira la propuesta. */
export async function proponerClip(clip, si) {
  clip.propuestas = await driver().proponerClip(clip.id, si);
  clip.propuse = si;
  if (clip.proponen) {
    const yo = driver().auth.email.toLowerCase();
    clip.proponen = clip.proponen.filter(p => p.quien !== yo).concat(si ? { quien: yo, nombre: '' } : []);
  }
}

/* ---------- la selección para redes ---------- */
export const VOTOS = 10;         // el tope de verdad está en la base (db/36)

/** Los pedacitos que eligió la IA, con el video listo para dar play. */
export async function traerParaRedes(jamId) {
  const lista = await driver().clipsParaRedes(jamId);
  const firmas = await driver().firmarMiniaturas(lista.flatMap(c => [c.video, c.foto]).filter(Boolean), FIRMA_SEG);
  for (const c of lista) { c.verVideo = firmas.get(c.video) || ''; c.verFoto = firmas.get(c.foto) || ''; }
  return lista;
}

export async function votarClip(c, si) {
  await driver().votarClip(c.id, si);
  c.mio = si;
  if (c.votaron) {
    const yo = driver().auth.email.toLowerCase();
    c.votaron = c.votaron.filter(v => v.mail !== yo).concat(si ? { mail: yo, nombre: '' } : []);
  }
}

/** Los nombres para elegir quién canta. */
export const gente = () => (delLink ? delLink.nombres
  : [...store.cantantes, ...store.musicos].map(p => p.nombre));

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
    const titulo = it.tema || store.song(it.songId)?.titulo;   // el link trae el nombre puesto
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

/** Quién canta ese tema según la lista de la jam. */
export const cantanElTema = (tema, temas) => temas.find(t => t.nombre === tema)?.cantan || [];

/** Los que se ven cantando en el video, el principal primero. */
export const seVenCantando = clip => (clip.estado === 'sin identificar' ? []
  : [...new Set([clip.canta, ...clip.tambien])].filter(Boolean));

/** Todos los que cantan en los clips que ya se trajeron. */
export const cantantesDeClips = clips => [...new Set([...clips, ...[...listas.values()].flatMap(l => l.clips)].flatMap(seVenCantando))]
  .sort((a, b) => a.localeCompare(b, 'es'));

/** Quién canta en el video: el que se ve o, si no se ve a nadie, quien
    lleva ese tema en la lista. */
export function quienCanta(clip, temas) {
  const seVe = seVenCantando(clip);
  return seVe.length ? seVe : cantanElTema(clip.tema, temas);
}

/** Quiénes pueden ser: los que cantan ese tema según la lista y, como el
    tema es aproximado, los del anterior y el siguiente. */
export function quienesPueden(clip, temas) {
  const i = temas.findIndex(t => t.nombre === clip.tema);
  if (i < 0) return [];
  return [...new Set([temas[i], temas[i - 1], temas[i + 1]].flatMap(t => (t ? t.cantan : [])))];
}

/** La página de cada cantante, con sus clips de todas las jams. */
export const rutaCantante = nombre => '#/clips/cantante/' + encodeURIComponent(nombre);

/* ---------- el link para compartir ---------- */
/** La dirección con los filtros puestos. Van en el hash, que no llega a
    ningún servidor. */
export function linkDeClips(token, filtros) {
  const puestos = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v)).toString();
  return `${location.origin}/#/c/${token}${puestos ? '?' + puestos : ''}`;
}

/** Lo que ve quien abre el link. La base lo anota, y desde ahí puede pedir
    los videos de esa jam. @returns {Promise<{jam, jamId, clips}|null>} null si lo cortaron */
export async function clipsDelLink(token, auth = delLink.driver.auth) {
  const d = new PostgresDriver({ ...store.configNube(), auth });
  const datos = await d.rpc('clips_del_link', { t: token });
  if (!datos) return null;
  delLink = { driver: d, token, nombres: datos.nombres };
  /* La miniatura de Drive se ve igual que el video. */
  for (const c of datos.clips) c.foto = `https://drive.google.com/thumbnail?id=${encodeURIComponent(c.id)}&sz=w400`;
  return { ...datos, jamId: datos.jam_id };
}

export const enDrive = c => `https://drive.google.com/file/d/${encodeURIComponent(c.id)}/view`;
export const paraVerAca = c => `https://drive.google.com/file/d/${encodeURIComponent(c.id)}/preview`;
export const bajarDeDrive = c => `https://drive.google.com/uc?export=download&id=${encodeURIComponent(c.id)}`;
