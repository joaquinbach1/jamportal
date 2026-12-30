/* ============================================================
   api/_consultas.js — lo que ChatGPT le puede preguntar a la jam
   ------------------------------------------------------------
   Cada consulta recibe el estado que arma chatgpt_estado() (db/44) y
   devuelve un objeto chico, ya con nombres en vez de ids. La
   descripción es lo que lee el modelo para decidir cuál usar.

   El guion bajo del nombre es para que Vercel no lo publique como
   función. Se prueba con `node scripts/probar-chatgpt.mjs`.
   ============================================================ */

import { SITIO } from '../js/chatgpt.js';
import { PUESTOS, puestosOcupados } from '../js/musicos.js';
import { ESTADOS, estadoDe } from '../js/ensayada.js';
import { duracionLinda } from '../js/duracion.js';

/* ---------- ayudas ---------- */
export const plano = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const contiene = (texto, buscado) => plano(buscado).split(/\s+/).every(p => plano(texto).includes(p));
export const noEsta = mensaje => Object.assign(new Error(mensaje), { paraElModelo: true });
/** Sin lo vacío: menos para leer, y no parece un dato. */
const limpio = o => Object.fromEntries(Object.entries(o)
  .filter(([, v]) => v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && !v.length)));
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
const yaFue = jam => jam.historica || (!!jam.fecha && jam.fecha < hoy());
const conFechaAlLado = jam => jam.nombre + (jam.fecha ? ` (${jam.fecha})` : '');
const recortar = (lista, limite = 50) => lista.slice(0, Math.min(Math.max(1, limite), 200));

/** Los temas de una jam, uno por uno, también los de adentro de un medley. */
const temasDe = jam => (jam.items || []).flatMap(it =>
  (it.tipo === 'medley' ? (it.songs || []).map(s => ({ ...s, medley: it.titulo || 'Medley' }))
    : it.tipo === 'song' ? [it] : []));

export const indice = estado => new Map(estado.songs.map(s => [s.id, s]));
export const linkDe = jam => `${SITIO}/#/jams/${jam.id}`;

/** Vientos y coros son del tema, no de la jam. Sin marcar no dice nada. */
const queLleva = s => ({ lleva_vientos: s.vientos || null, lleva_coros: s.coros || null });

export function verTema(it, songs) {
  const s = songs.get(it.songId) || {};
  return limpio({
    titulo: s.titulo, artista: s.artista, cantantes: it.cantantes,
    musicos: puestosOcupados(it.musicos)
      .map(p => `${p.label}: ${it.musicos[p.clave].nombre}${it.musicos[p.clave].solo ? ' (solo)' : ''}`),
    duracion: s.duracionSec ? duracionLinda(s.duracionSec) : '',
    ...queLleva(s),
    ensayado: estadoDe(it) === 'no' ? '' : ESTADOS.find(e => e.clave === estadoDe(it)).label,
    notas: it.notas, nota_tecnica: it.notaTecnica,
  });
}

const resumenDeJam = jam => limpio({
  id: jam.id, nombre: jam.nombre, fecha: jam.fecha, hora: jam.hora, lugar: jam.lugar,
  temas: temasDe(jam).length, link: linkDe(jam),
});

/** Por id, por 'proxima' / 'ultima', por fecha o por parte del nombre. */
export function buscarJam({ jams }, cual) {
  const conFecha = jams.filter(j => j.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const q = plano(cual);
  if (q === 'proxima') {
    const j = conFecha.find(x => x.fecha >= hoy());
    if (!j) throw noEsta('No hay ninguna jam próxima cargada.');
    return j;
  }
  if (q === 'ultima') {
    const j = conFecha.filter(x => x.fecha < hoy()).pop();
    if (!j) throw noEsta('No hay ninguna jam pasada cargada.');
    return j;
  }
  const exacta = jams.find(j => j.id === cual || (j.fecha && j.fecha === cual) || plano(j.nombre) === q);
  if (exacta) return exacta;
  const parecidas = q ? jams.filter(j => contiene(j.nombre, cual)) : [];
  if (parecidas.length === 1) return parecidas[0];
  throw noEsta(parecidas.length
    ? `Hay varias jams que coinciden: ${parecidas.map(j => `${j.nombre} (id ${j.id})`).join('; ')}. Pedí una por su id.`
    : `No hay ninguna jam que coincida con "${cual}". Usá listar_jams para ver cuáles hay.`);
}

/** El nombre exacto de una persona, a partir de lo que se escribió. */
export function buscarPersona(estado, nombre) {
  const nombres = new Set(estado.personas.map(p => p.nombre));
  for (const j of estado.jams) for (const it of temasDe(j)) {
    for (const c of it.cantantes || []) nombres.add(c);
    for (const p of puestosOcupados(it.musicos)) nombres.add(it.musicos[p.clave].nombre);
  }
  const exacto = [...nombres].find(n => plano(n) === plano(nombre));
  if (exacto) return exacto;
  const parecidos = plano(nombre) ? [...nombres].filter(n => contiene(n, nombre)) : [];
  if (parecidos.length === 1) return parecidos[0];
  throw Object.assign(noEsta(parecidos.length
    ? `Hay varias personas que coinciden: ${parecidos.join(', ')}. Pedí una por su nombre completo.`
    : `No hay nadie que coincida con "${nombre}". Usá listar_personas para ver los nombres.`), { nadie: !parecidos.length });
}

/** Un tema, por id, por título o por parte del título y el artista. */
export function buscarTema({ songs }, cual) {
  let hallados = songs.filter(s => s.id === cual);
  if (!hallados.length) hallados = songs.filter(s => plano(s.titulo) === plano(cual));
  if (!hallados.length && plano(cual)) hallados = songs.filter(s => contiene(`${s.titulo} ${s.artista}`, cual));
  if (hallados.length === 1) return hallados[0];
  throw noEsta(hallados.length
    ? `Hay varios temas que coinciden: ${hallados.slice(0, 15).map(s => `${s.titulo} — ${s.artista} (id ${s.id})`).join('; ')}. Pedí uno por su id.`
    : `No hay ningún tema que coincida con "${cual}" en el repertorio ni en las ideas.`);
}

/** Todas las veces que se tocó cada tema: id → [{ jam, it }], la más nueva primero. */
function historial(jams) {
  const m = new Map();
  for (const jam of [...jams].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))) {
    for (const it of temasDe(jam)) {
      if (!m.has(it.songId)) m.set(it.songId, []);
      m.get(it.songId).push({ jam, it });
    }
  }
  return m;
}

const LIMITE = { type: 'integer', minimum: 1, maximum: 200, description: 'Cuántos traer como máximo. Por defecto 50.' };

/* ---------- las consultas ---------- */
export const CONSULTAS = [
  {
    nombre: 'listar_jams',
    titulo: 'Ver las jams',
    descripcion: 'Las jams (shows) de la banda, pasadas y por venir, con fecha, lugar y cantidad de temas. '
      + 'Usala para saber qué jams hay o encontrar el id de una.',
    parametros: {
      cuando: { type: 'string', enum: ['todas', 'proximas', 'pasadas'], description: 'Por defecto todas.' },
    },
    correr({ jams }, { cuando = 'todas' }) {
      return { hoy: hoy(), jams: jams
        .filter(j => cuando === 'todas' || (cuando === 'pasadas') === yaFue(j))
        .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
        .map(resumenDeJam) };
    },
  },
  {
    nombre: 'ver_jam',
    titulo: 'Ver la lista de una jam',
    descripcion: 'La lista de temas de una jam en orden, con quién canta y quién toca cada uno, los bloques, breaks y '
      + 'medleys, si lleva vientos o coros, las notas y los ensayos. Los puestos son G1 y G2 (guitarras), Bajo, Bat, Percu, T1 y T2 (teclados) y '
      + 'Saxo. La formación arranca con los titulares ya puestos: en jams viejas puede no ser la que tocó de verdad.',
    parametros: {
      jam: { type: 'string', description: '"proxima", "ultima", el id, la fecha (AAAA-MM-DD) o parte del nombre.' },
    },
    obligatorios: ['jam'],
    correr(estado, { jam: cual }) {
      const jam = buscarJam(estado, cual), songs = indice(estado);
      let n = 0;
      return limpio({
        ...resumenDeJam(jam),
        notas: jam.notas,
        orden_confirmado: jam.conOrden,
        participan: [...new Set([...(jam.musicos || []), ...(jam.musicosExtra || [])])],
        lista: jam.items.map(it => {
          if (it.tipo === 'bloque') return { bloque: it.label };
          if (it.tipo === 'break') return limpio({ break: it.label || 'Break', minutos: it.minutos });
          n++;
          if (it.tipo === 'medley') {
            return limpio({ numero: n, medley: it.titulo || 'Medley', notas: it.notas,
              temas: (it.songs || []).map(s => verTema(s, songs)) });
          }
          return { numero: n, ...verTema(it, songs) };
        }),
        ensayos: (jam.ensayos || []).map(e => limpio({
          fecha: e.fecha, hora: e.hora, hasta: e.horaFin, lugar: e.lugar, notas: e.notas,
          convocados: (e.convocados || []).map(c => limpio({ nombre: c.nombre, hora: c.hora, instrumento: c.instrumento })),
        })),
      });
    },
  },
  {
    nombre: 'buscar_temas',
    titulo: 'Buscar temas',
    descripcion: 'Busca en el repertorio por título, artista, categoría, quién lo cantó o si lleva vientos o coros, y dice cuántas veces se '
      + 'tocó, cuándo fue la última y si está en una jam que viene. Sin filtros trae los más tocados. Las ideas son temas propuestos que todavía no '
      + 'entraron al repertorio.',
    parametros: {
      texto: { type: 'string', description: 'Parte del título o del artista.' },
      cantante: { type: 'string', description: 'Solo temas que cantó o tiene asignados esta persona.' },
      categoria: { type: 'string', description: 'Parte del nombre de la categoría, por ejemplo "cumbia" o "rock nacional".' },
      vientos: { type: 'boolean', description: 'true: solo los marcados con vientos (caños, saxo). false: solo los que no '
        + 'están marcados. Se marca a mano, así que puede faltar alguno. No lo mandes si no se preguntó por eso.' },
      coros: { type: 'boolean', description: 'Lo mismo, con los coros.' },
      estado: { type: 'string', enum: ['repertorio', 'ideas', 'todos'], description: 'Por defecto repertorio.' },
      limite: LIMITE,
    },
    correr(estado, { texto, cantante, categoria, vientos, coros, estado: cuales = 'repertorio', limite }) {
      const veces = historial(estado.jams);
      const quien = cantante ? buscarPersona(estado, cantante) : null;
      const temas = estado.songs
        .filter(s => cuales === 'todos' || !!s.esIdea === (cuales === 'ideas'))
        .filter(s => !texto || contiene(`${s.titulo} ${s.artista}`, texto))
        .filter(s => !categoria || contiene(s.categoria, categoria))
        .filter(s => vientos === undefined || !!s.vientos === vientos)
        .filter(s => coros === undefined || !!s.coros === coros)
        .map(s => ({ s, usos: (veces.get(s.id) || []).filter(u => !quien || (u.it.cantantes || []).includes(quien)) }))
        .filter(({ s, usos }) => !quien || usos.length || (s.cantantes || []).includes(quien))
        .map(t => ({ ...t, tocado: t.usos.filter(u => yaFue(u.jam)), viene: t.usos.filter(u => !yaFue(u.jam)),
          justo: !!texto && plano(`${t.s.titulo} ${t.s.artista}`).includes(plano(texto)) }))
        .sort((a, b) => b.justo - a.justo || b.tocado.length - a.tocado.length || a.s.titulo.localeCompare(b.s.titulo));
      return {
        total: temas.length,
        temas: recortar(temas, limite).map(({ s, usos, tocado, viene }) => limpio({
          id: s.id, titulo: s.titulo, artista: s.artista, categoria: s.categoria, anio: s.anio, bpm: s.bpm,
          idea: s.esIdea || null, ...queLleva(s), veces_tocado: tocado.length,
          ultima_vez: tocado[0] && conFechaAlLado(tocado[0].jam),
          en_jams_que_vienen: [...new Set(viene.map(u => conFechaAlLado(u.jam)))],
          cantantes: [...new Set(usos.flatMap(u => u.it.cantantes || []))],
        })),
      };
    },
  },
  {
    nombre: 'ver_tema',
    titulo: 'Ver un tema',
    descripcion: 'La ficha de un tema: artista, tempo, duración, sonidos de teclado, links y en qué jams estuvo, con '
      + 'quién lo cantó y quién lo tocó en cada una.',
    parametros: { tema: { type: 'string', description: 'El id que da buscar_temas, o el título (se puede sumar el artista).' } },
    obligatorios: ['tema'],
    correr(estado, { tema }) {
      const s = buscarTema(estado, tema), songs = indice(estado);
      return limpio({
        id: s.id, titulo: s.titulo, artista: s.artista, categoria: s.categoria, idea: s.esIdea || null,
        anio: s.anio, album: s.album, bpm: s.bpm, duracion: s.duracionSec ? duracionLinda(s.duracionSec) : '',
        sonidos_de_teclado: s.patches, invitados: s.invitados,
        ...queLleva(s), notas: s.notas,
        cifra: s.cifraUrl, spotify: s.spotifyUrl,
        en_jams: (historial(estado.jams).get(s.id) || []).map(({ jam, it }) => {
          const { cantantes, musicos, notas, nota_tecnica } = verTema(it, songs);
          return limpio({ jam: jam.nombre, fecha: jam.fecha, medley: it.medley, cantantes, musicos, notas, nota_tecnica });
        }),
      });
    },
  },
  {
    nombre: 'listar_personas',
    titulo: 'Ver quiénes son',
    descripcion: 'Los cantantes y músicos de la banda, con cuántos temas cantó cada uno y en cuántas jams, sin contar '
      + 'las que vienen. Usala para '
      + 'encontrar cómo figura el nombre de alguien o ver quién canta más.',
    correr(estado) {
      const canto = new Map();
      for (const j of estado.jams.filter(yaFue)) for (const it of temasDe(j)) for (const c of it.cantantes || []) {
        if (!canto.has(c)) canto.set(c, { temas: 0, jams: new Set() });
        canto.get(c).temas++; canto.get(c).jams.add(j.id);
      }
      return { personas: estado.personas
        .filter(p => p.activo || canto.has(p.nombre))
        .map(p => limpio({
          nombre: p.nombre, rol: p.rol === 'voz' ? 'cantante' : 'músico', instrumentos: p.instrumentos,
          instagram: p.instagram, veces_que_canto: canto.get(p.nombre)?.temas || 0,
          jams_en_que_canto: canto.get(p.nombre)?.jams.size || 0,
        }))
        .sort((a, b) => b.veces_que_canto - a.veces_que_canto) };
    },
  },
  {
    nombre: 'ver_persona',
    titulo: 'Ver qué canta y toca alguien',
    descripcion: 'Qué canta y qué toca una persona, jam por jam, de la más nueva a la más vieja. Sirve para "qué canto '
      + 'en la próxima jam" si se sabe el nombre, y para repasar lo que ya hizo. Lo que toca sale de la formación, que '
      + 'arranca con los titulares ya puestos: en jams viejas puede no ser exacto.',
    parametros: {
      persona: { type: 'string', description: 'El nombre o apodo, como figura en la jam.' },
      jam: { type: 'string', description: 'Solo esta jam: "proxima", "ultima", el id, la fecha o parte del nombre.' },
    },
    obligatorios: ['persona'],
    correr(estado, { persona, jam }) {
      const nombre = buscarPersona(estado, persona), songs = indice(estado);
      const jams = jam ? [buscarJam(estado, jam)]
        : [...estado.jams].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
      const titulo = it => { const s = songs.get(it.songId) || {}; return `${s.titulo} — ${s.artista}`; };
      return {
        nombre,
        jams: jams.map(j => {
          const temas = temasDe(j), toca = {};
          for (const p of PUESTOS) {
            const suyos = temas.filter(it => puestosOcupados(it.musicos).includes(p) && it.musicos[p.clave].nombre === nombre);
            /* La jam entera en un puesto se dice con una palabra, no con cuarenta títulos. */
            if (suyos.length) toca[p.label] = suyos.length === temas.length ? 'todos los temas' : suyos.map(titulo);
          }
          return limpio({ jam: j.nombre, fecha: j.fecha, canta: temas.filter(it => (it.cantantes || []).includes(nombre)).map(titulo),
            toca: Object.keys(toca).length ? toca : null });
        }).filter(j => jam || j.canta || j.toca),
      };
    },
  },
];
