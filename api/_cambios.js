/* ============================================================
   api/_cambios.js — lo que ChatGPT puede cambiar en la jam
   ------------------------------------------------------------
   Agregar un tema a la lista de una jam o cambiarlo, y crear o corregir
   un tema del repertorio. Nada borra.

   Los que tocan una lista devuelven los ítems nuevos y no tocan los que
   recibieron: si otro guardó en el medio, mcp.js vuelve a leer y los
   corre de nuevo sobre la lista fresca. Los permisos y los límites los
   pone la base (db/45).

   Se prueba con `node scripts/probar-chatgpt.mjs`.
   ============================================================ */

import { PUESTOS, formacionPorDefecto, puestosOcupados } from '../js/musicos.js';
import { buscarJam, buscarPersona, buscarTema, indice, linkDe, noEsta, plano, verTema } from './_consultas.js';

const NUEVAS = { type: 'boolean', description: 'true solo si la persona confirmó que un cantante que no figura es alguien nuevo.' };
const CANTANTES = { type: 'array', items: { type: 'string' }, description: 'Quiénes lo cantan, como figuran en la jam.' };
const JAM = { type: 'string', description: '"proxima", el id, la fecha (AAAA-MM-DD) o parte del nombre.' };

function abierta(estado, cual) {
  const jam = buscarJam(estado, cual);
  if (jam.historica || jam.cerrada) {
    throw noEsta(`${jam.nombre} está cerrada y desde acá no se puede cambiar. Se abre en ${linkDe(jam)}.`);
  }
  return jam;
}

/** Los nombres como figuran. Uno que no está suele ser un error de tipeo: se pregunta antes de crearlo. */
const cantantesDe = (estado, nombres, nuevas) => [...new Set(nombres.map(n => {
  try { return buscarPersona(estado, n); }
  catch (e) {
    if (nuevas && e.nadie && n.trim()) return n.trim();
    throw e.nadie ? noEsta(`${e.message} Si es alguien nuevo, preguntale a la persona y volvé a llamar con personas_nuevas en true.`) : e;
  }
}))];

/** Dónde meter algo para que quede con ese número. Los bloques y breaks no llevan número. */
function lugarDe(items, numero) {
  let n = 0;
  for (const [i, it] of items.entries()) {
    if (it.tipo !== 'song' && it.tipo !== 'medley') continue;
    if (++n === numero) return i;
  }
  return items.length;
}

const numeroDe = (items, it) => items.filter(x => x.tipo === 'song' || x.tipo === 'medley')
  .findIndex(x => x === it || (x.songs || []).includes(it)) + 1;

/** Lo que se anotó la última vez vale también para la próxima, como en jam-editor.js. */
function notasDeLaUltima(estado, jam, songId) {
  const previas = estado.jams
    .filter(j => j.id !== jam.id && j.fecha && (!jam.fecha || j.fecha <= jam.fecha))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  for (const j of previas) for (const x of j.items || []) for (const it of x.songs || [x]) {
    if (it.songId === songId && (it.notas || it.notaTecnica)) return { notas: it.notas || '', notaTecnica: it.notaTecnica || '' };
  }
  return { notas: '', notaTecnica: '' };
}

const firma = quien => ({ agregadoPor: quien, agregadoEl: new Date().toISOString() });

function ponerMusicos(estado, de, cambios) {
  const m = { ...(de && !Array.isArray(de) ? de : {}) };
  for (const p of PUESTOS) {
    if (cambios[p.clave] === undefined) continue;
    const nombre = cambios[p.clave].trim();
    m[p.clave] = { ...(m[p.clave] || { solo: false }), nombre: nombre && buscarPersona(estado, nombre) };
  }
  return m;
}

const BPM = { type: 'integer', minimum: 40, maximum: 260 };
const ANIO = { type: 'integer', minimum: 1900, maximum: 2100 };

function categoriaDe({ categorias }, cual) {
  const halladas = categorias.filter(c => plano(c) === plano(cual));
  if (!halladas.length && plano(cual)) halladas.push(...categorias.filter(c => plano(c).includes(plano(cual))));
  if (halladas.length !== 1) throw noEsta(`La categoría tiene que ser una de estas: ${categorias.join('; ')}.`);
  return halladas[0];
}

function sinRepetir({ songs }, titulo, artista, salvo) {
  const igual = songs.find(s => s.id !== salvo && plano(s.titulo) === plano(titulo) && plano(s.artista) === plano(artista));
  if (igual) throw noEsta(`Ese tema ya está: ${igual.titulo} — ${igual.artista} (id ${igual.id}).`);
}

export const CAMBIOS = [
  {
    nombre: 'agregar_temas_a_jam',
    titulo: 'Agregar temas a una jam',
    descripcion: 'Suma uno o más temas del repertorio a la lista de una jam, con quién los canta. Si un tema no está en '
      + 'el repertorio, primero hay que crearlo con crear_tema. Arranca con los músicos titulares y con las notas de la '
      + 'última vez que se tocó.',
    parametros: {
      jam: JAM,
      temas: { type: 'array', minItems: 1, maxItems: 60, items: {
        type: 'object', additionalProperties: false, required: ['tema'],
        properties: { tema: { type: 'string', description: 'El id que da buscar_temas, o el título.' }, cantantes: CANTANTES,
          notas: { type: 'string', description: 'Notas para todos.' } },
      } },
      posicion: { type: 'integer', minimum: 1, description: 'El número que va a tener el primero en la lista. Sin esto van al final.' },
      personas_nuevas: NUEVAS,
    },
    obligatorios: ['jam', 'temas'],
    correr(estado, { jam: cual, temas, posicion, personas_nuevas }, quien) {
      const jam = abierta(estado, cual), songs = indice(estado);
      const ya = new Set(jam.items.flatMap(it => (it.songs || [it]).map(x => x.songId)).filter(Boolean));
      const nuevos = temas.map(t => {
        const s = buscarTema(estado, t.tema);
        if (ya.has(s.id)) throw noEsta(`${s.titulo} ya está en ${jam.nombre}. No se agregó nada.`);
        ya.add(s.id);
        const previas = notasDeLaUltima(estado, jam, s.id);
        return { tipo: 'song', songId: s.id, cantantes: cantantesDe(estado, t.cantantes || [], personas_nuevas),
          musicos: formacionPorDefecto(), ensayada: 'no', ...previas, ...(t.notas === undefined ? {} : { notas: t.notas }), ...firma(quien) };
      });
      const items = [...jam.items];
      items.splice(posicion ? lugarDe(items, posicion) : items.length, 0, ...nuevos);
      return { lista: { jam, items }, datos: { jam: jam.nombre, link: linkDe(jam),
        agregados: nuevos.map(it => ({ numero: numeroDe(items, it), ...verTema(it, songs) })) } };
    },
  },
  {
    nombre: 'cambiar_tema_de_jam',
    titulo: 'Cambiar un tema de una jam',
    pisa: true,
    descripcion: 'Cambia un tema que ya está en la lista de una jam: quién lo canta, quién lo toca, las notas, el lugar, '
      + 'o lo reemplaza por otro tema. Solo cambia lo que se manda. Los cantantes que se mandan reemplazan a los que había.',
    parametros: {
      jam: JAM,
      tema: { type: 'string', description: 'El tema que está en la lista: su número, su título o su id.' },
      reemplazar_por: { type: 'string', description: 'El tema del repertorio que va en su lugar: id o título. Quedan los mismos cantantes, salvo que se manden otros.' },
      cantantes: CANTANTES,
      musicos: { type: 'object', additionalProperties: false, description: 'Quién toca en cada puesto que cambia. Vacío deja el puesto libre.',
        properties: Object.fromEntries(PUESTOS.map(p => [p.clave, { type: 'string', description: p.label }])) },
      notas: { type: 'string', description: 'Notas para todos. Vacío las borra.' },
      nota_tecnica: { type: 'string', description: 'Nota para sonido y luces. Vacío la borra.' },
      posicion: { type: 'integer', minimum: 1, description: 'El número que va a tener en la lista.' },
      personas_nuevas: NUEVAS,
    },
    obligatorios: ['jam', 'tema'],
    correr(estado, a, quien) {
      const jam = abierta(estado, a.jam), songs = indice(estado);
      const viejo = enLaLista(jam, a.tema, songs);
      const nuevo = { ...viejo };
      if (a.reemplazar_por !== undefined) {
        const s = buscarTema(estado, a.reemplazar_por);
        if (jam.items.some(it => (it.songs || [it]).some(x => x.songId === s.id))) throw noEsta(`${s.titulo} ya está en ${jam.nombre}.`);
        Object.assign(nuevo, { songId: s.id, ensayada: 'no' }, notasDeLaUltima(estado, jam, s.id), firma(quien));
      }
      if (a.cantantes) nuevo.cantantes = cantantesDe(estado, a.cantantes, a.personas_nuevas);
      if (a.musicos) nuevo.musicos = ponerMusicos(estado, viejo.musicos, a.musicos);
      if (a.notas !== undefined) nuevo.notas = a.notas;
      if (a.nota_tecnica !== undefined) nuevo.notaTecnica = a.nota_tecnica;

      let items = jam.items.map(it => (it === viejo ? nuevo
        : (it.songs || []).includes(viejo) ? { ...it, songs: it.songs.map(x => (x === viejo ? nuevo : x)) } : it));
      if (a.posicion) {
        if (!items.includes(nuevo)) throw noEsta('Ese tema está adentro de un medley: el lugar se cambia desde jamportal.');
        items = items.filter(x => x !== nuevo);
        items.splice(lugarDe(items, a.posicion), 0, nuevo);
      }
      const ver = (lista, it) => ({ numero: numeroDe(lista, it), ...verTema(it, songs) });
      const antes = ver(jam.items, viejo), ahora = ver(items, nuevo);
      if (JSON.stringify(antes) === JSON.stringify(ahora)) throw noEsta('Con esos datos el tema queda igual. No se cambió nada.');
      return { lista: { jam, items }, datos: { jam: jam.nombre, link: linkDe(jam), antes, ahora } };
    },
  },
  {
    nombre: 'crear_tema',
    titulo: 'Crear un tema en el repertorio',
    descripcion: 'Suma un tema nuevo al repertorio de la banda, o a las ideas. No lo pone en ninguna jam: para eso está '
      + 'agregar_temas_a_jam. Antes conviene buscarlo con buscar_temas, por si ya está.',
    parametros: {
      titulo: { type: 'string' }, artista: { type: 'string' },
      categoria: { type: 'string', description: 'Una de las categorías de la banda. Si no coincide, la respuesta dice cuáles hay.' },
      idea: { type: 'boolean', description: 'true para dejarlo como idea y no en el repertorio.' },
      anio: ANIO, bpm: BPM, notas: { type: 'string' },
    },
    obligatorios: ['titulo', 'artista', 'categoria'],
    correr(estado, a) {
      sinRepetir(estado, a.titulo, a.artista);
      const id = 'song-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      const campos = { ...a, categoria: categoriaDe(estado, a.categoria) };
      return { tema: { id, nuevo: true, campos }, datos: { creado: { id, ...campos } } };
    },
  },
  {
    nombre: 'editar_tema',
    titulo: 'Corregir la ficha de un tema',
    pisa: true,
    descripcion: 'Corrige los datos de un tema del repertorio: título, artista, categoría, año, tempo, notas, o si es una '
      + 'idea. Vale para todas las jams. Solo cambia lo que se manda. Para cambiar quién lo canta en una jam está '
      + 'cambiar_tema_de_jam.',
    parametros: {
      tema: { type: 'string', description: 'El id que da buscar_temas, o el título.' },
      titulo: { type: 'string' }, artista: { type: 'string' }, categoria: { type: 'string' },
      idea: { type: 'boolean' }, anio: ANIO, bpm: BPM, notas: { type: 'string', description: 'Vacío las borra.' },
    },
    obligatorios: ['tema'],
    correr(estado, { tema, ...cambios }) {
      const s = buscarTema(estado, tema);
      if (!Object.keys(cambios).length) throw noEsta('Falta decir qué se cambia.');
      if (cambios.categoria !== undefined) cambios.categoria = categoriaDe(estado, cambios.categoria);
      if (cambios.titulo !== undefined || cambios.artista !== undefined) {
        sinRepetir(estado, cambios.titulo ?? s.titulo, cambios.artista ?? s.artista, s.id);
      }
      const antes = Object.fromEntries(Object.keys(cambios).map(k => [k, k === 'idea' ? !!s.esIdea : s[k] ?? null]));
      return { tema: { id: s.id, nuevo: false, campos: cambios },
        datos: { tema: `${s.titulo} — ${s.artista}`, id: s.id, antes, ahora: cambios } };
    },
  },
];

function enLaLista(jam, cual, songs) {
  const numerados = jam.items.filter(it => it.tipo === 'song' || it.tipo === 'medley');
  if (/^\d+$/.test(cual.trim())) {
    const it = numerados[+cual - 1];
    if (it?.tipo === 'song') return it;
    /* Un título puede ser un número («1979»): si no hay ese lugar, se sigue buscando. */
    if (it) throw noEsta(`El ${cual} es un medley: decí el título del tema que hay que cambiar.`);
  }
  const todos = numerados.flatMap(it => it.songs || [it]);
  const texto = it => { const s = songs.get(it.songId) || {}; return `${s.titulo} — ${s.artista}`; };
  let hallados = todos.filter(it => it.songId === cual);
  if (!hallados.length) hallados = todos.filter(it => plano(songs.get(it.songId)?.titulo) === plano(cual));
  if (!hallados.length && plano(cual)) hallados = todos.filter(it => plano(texto(it)).includes(plano(cual)));
  if (hallados.length === 1) return hallados[0];
  throw noEsta(hallados.length
    ? `Hay varios que coinciden en ${jam.nombre}: ${hallados.map(it => `${numeroDe(jam.items, it)}. ${texto(it)}`).join('; ')}. Pedí uno por su número.`
    : `"${cual}" no está en la lista de ${jam.nombre}. Mirala con ver_jam.`);
}
