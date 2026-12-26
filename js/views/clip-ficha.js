/* ============================================================
   views/clip-ficha.js — un clip: verlo, contestar y corregir
   ------------------------------------------------------------
   Si la IA no supo quién canta, arriba va la pregunta con los que
   pueden ser según la lista de la jam: se contesta de un toque.
   «Corregir» abre la ficha entera. El video no se corta mientras
   tanto, porque solo cambia lo que está al lado.

   Por el link compartido se corrigen dos cosas: quién canta y qué
   canción es. El límite lo pone la base (db/35).
   ============================================================ */

import { h, clear, confirmar, modal, field, input, nombreDeMail, personPicker, select, toast } from '../ui.js';
import { icono } from '../iconos.js';
import { mientrasCarga } from '../esqueletos.js';
import { bajarDeDrive, cantanElTema, corregirClip, enDrive, gente, marcarFavorito, paraVerAca, porRevisar, proponerClip, quienesPueden, soloUno, temasDelShow, traerClips } from '../clips.js';

export const SIN = 'Sin identificar';
export const mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
export const cuantos = n => (n === 1 ? '1 clip' : `${n} clips`);

const MUESTRA = ['cantante', 'banda', 'escenario general', 'público', 'ambiente'];
const MOODS = ['festivo', 'rockero', 'eufórico', 'relajado', 'intenso', 'divertido', 'íntimo', 'emotivo', 'romántico'];

const tiempo = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
/** «1:05» o «65» → 65. null si no se entiende. */
function segundos(texto) {
  const m = texto.trim().match(/^(?:(\d+):)?(\d+)$/);
  return m ? Number(m[1] || 0) * 60 + Number(m[2]) : null;
}

export function titulo(c) {
  if (c.estado === 'no se ve') return c.muestra === 'cantante' ? 'Cantante sin ver' : mayus(c.muestra);
  if (c.estado === 'sin identificar') return SIN;
  return c.canta + (c.estado === 'dudoso' ? ' (a confirmar)' : '');
}

/**
 * «Cantante: Ale, Mati», y cada nombre lleva a sus otros videos.
 * @param {(nombre: string) => Function|null} verMas  null si no tiene videos para mostrar
 */
export function lineaCantante(nombres, verMas) {
  if (!nombres.length) return null;
  return h('p.cantante', {}, nombres.length > 1 ? 'Cantan: ' : 'Cantante: ', nombres.flatMap((n, i) => {
    const ver = verMas(n);
    return [i ? ', ' : null, ver ? h('button.clip-link', { title: `Ver los videos de ${n}`, onclick: ver }, n) : n];
  }));
}

/** El botón de la estrella. `alCambiar` corre después de guardar. */
export function estrella(c, alCambiar) {
  const pintar = () => {
    b.textContent = c.mio ? '★' : '☆';
    b.title = c.mio ? 'Sacar de mis favoritos' : 'Marcar como favorito';
    b.setAttribute('aria-pressed', String(!!c.mio));
    b.setAttribute('aria-label', `Favorito, clip ${c.archivo}`);
  };
  const b = h('button.clip-estrella', { onclick: async () => {
    b.disabled = true;               // dos toques rápidos se cruzarían en la base
    const guardado = marcarFavorito(c, !c.mio);
    pintar();
    try { await guardado; alCambiar(); }
    catch (e) { console.error(e); toast('No se guardó el favorito: ' + e.message, 'err'); pintar(); }
    finally { b.disabled = false; }
  } });
  pintar();
  return b;
}

/** «Proponer para redes». `alCambiar` corre después de guardar. */
export function botonProponer(c, clase, alCambiar) {
  const pintar = () => {
    clear(b).append(icono(c.propuse ? 'puesto' : 'proponer'), c.propuse ? 'Propuesto' : 'Proponer');
    b.title = c.propuse ? 'Retirar la propuesta' : 'Proponerlo para redes';
    b.setAttribute('aria-pressed', String(!!c.propuse));
    b.setAttribute('aria-label', `${b.title}, clip ${c.archivo}`);
  };
  const b = h('button.' + clase, { onclick: async () => {
    b.disabled = true;
    try { await proponerClip(c, !c.propuse); pintar(); alCambiar(); }
    catch (e) { console.error(e); toast('No se guardó la propuesta: ' + e.message, 'err'); }
    finally { b.disabled = false; }
  } });
  pintar();
  return b;
}

/** El que entró con Google trae su nombre; si no, sale del mail. */
export const deQuien = (nombre, mail) => nombre || nombreDeMail(mail);

/** Todos los nombres que se pueden elegir, sin repetir. */
const nombres = clips => [...new Set([
  ...gente(), ...clips.flatMap(c => [c.canta, ...c.tambien, ...c.otros]),
].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

/**
 * @param {object}   o
 * @param {object[]} o.clips      todos los de la jam
 * @param {Function} o.noche      si la lista mezcla jams, de cada clip: { jam, clips }
 * @param {object[]} o.lista      los que se recorren con Anterior y Siguiente
 * @param {boolean}  o.revisando  al contestar pasa solo al que sigue
 * @param {boolean}  o.porLink    entró por el link: corrige solo quién canta y la canción
 * @param {Function} o.verMas     por cada cantante, cómo ir a sus videos
 * @param {Function} o.alCambiar  después de guardar; recibe la lista si se volvió a traer
 */
export function abrirClip(o) {
  const { lista, i, revisando = false, porLink = false, verMas = () => null, alCambiar } = o;
  const c = lista[i];
  const { jam, clips } = o.noche ? o.noche(c) : o;
  soloUno(null);
  const ir = j => abrirClip({ ...o, i: j });

  const pregunta = h('div.clip-pregunta');
  const panel = h('div.clip-panel');
  const pie = h('div.clip-pie');

  /* El reproductor de Drive va directo: ya trae su botón de play, y ponerle
     otro adelante obligaría a tocar dos veces. La miniatura queda detrás
     mientras carga. */
  const pantalla = h('div.clip-pantalla', c.foto ? { style: { backgroundImage: `url("${c.foto}")` } } : {},
    h('iframe', { src: paraVerAca(c), title: `Clip ${c.archivo}`, allow: 'autoplay; fullscreen', allowFullscreen: true }));

  if (!c.foto) mientrasCarga(pantalla.firstChild, pantalla);

  const m = modal({ title: titulo(c), wide: true, body: h('div.clip-detalle', {}, pregunta, pantalla, panel), footer: pie });
  m.box.classList.add('clip-modal');
  m.box.querySelector('.modal-head h3').after(estrella(c, () => { alCambiar(); contar(); }));

  const favoritos = h('dd');
  const contar = () => {
    favoritos.textContent = c.favoritos ? `${c.favoritos} persona${c.favoritos > 1 ? 's' : ''}` : 'nadie todavía';
  };

  let guardando = false;
  /** @returns {Promise<boolean>} si quedó guardado */
  async function guardar(cambios) {
    if (guardando) return false;
    guardando = true;
    m.box.classList.add('guardando');
    try {
      await corregirClip(c, cambios);
      alCambiar();
      return true;
    } catch (e) {
      if (e.conflicto) {
        toast('Alguien más corrigió este clip recién. Traje lo último.', 'err');
        m.close();
        traerClips(jam.id).then(alCambiar).catch(err => console.error(err));
      } else {
        console.error(e);
        toast('No se guardó: ' + e.message, 'err');
      }
      return false;
    } finally {
      guardando = false;
      m.box.classList.remove('guardando');
    }
  }

  /* ---------- la pregunta ---------- */
  async function contestar(cambios) {
    if (!await guardar(cambios)) return;
    if (revisando) {
      const sigue = [...lista.keys()].map(k => (i + 1 + k) % lista.length).find(k => porRevisar(lista[k]));
      if (sigue !== undefined) return ir(sigue);
      m.close();
      return toast('Listo, no queda ninguno por revisar', 'ok');
    }
    toast('Guardado', 'ok');
    ver();
  }

  const esDe = nombre => contestar({
    canta: nombre, estado: 'ok',
    tambien: c.tambien.filter(n => n !== nombre), otros: c.otros.filter(n => n !== nombre),
  });

  /* ---------- la canción ---------- */
  const elegirTema = (props = {}) => select(
    [{ value: '', label: 'Sin tema' }, ...new Set([c.tema, ...temasDelShow(jam, clips).map(t => t.nombre)].filter(Boolean))],
    { value: c.tema, 'aria-label': 'Canción', ...props });

  /** Se guarda al elegirla y no pasa al que sigue: con la canción bien
      puesta cambian los que pueden ser. */
  const temaAlToque = () => elegirTema({ onchange: async e => {
    if (await guardar({ tema: e.target.value })) toast('Canción guardada', 'ok');
    ver();
  } });

  function verPregunta() {
    clear(pregunta);
    if (!porRevisar(c)) return;
    const temas = temasDelShow(jam, clips);
    const enLista = cantanElTema(c.tema, temas);
    const dudoso = c.estado === 'dudoso';
    const pueden = quienesPueden(c, temas).filter(n => n !== c.canta);

    pregunta.append(...[
      revisando ? h('small', {}, `Clip ${i + 1} de ${lista.length}`) : null,
      h('h4', {}, dudoso ? `¿Canta ${c.canta}?` : '¿Quién canta?'),
      h('label.clip-tema', {}, 'Canción que suena', temaAlToque()),
      enLista.length ? h('p', {}, `En la lista la canta ${enLista.join(' y ')}.`) : null,
      h('div.clip-opciones', {},
        dudoso ? h('button.btn.primary', { onclick: () => esDe(c.canta) }, `Sí, es ${c.canta}`) : null,
        pueden.map(n => h('button.btn', { onclick: () => esDe(n) }, n)),
        select([{ value: '', label: 'Otra persona…' }, ...nombres(clips)], {
          'aria-label': 'Otra persona', onchange: e => { if (e.target.value) esDe(e.target.value); },
        }),
        h('button.btn.ghost', {
          onclick: () => contestar({ canta: '', tambien: [], estado: 'no se ve' }),
        }, 'No se ve a nadie cantando')),
    ].filter(Boolean));
  }

  /* ---------- la ficha ---------- */
  const enlaces = nombres => (nombres.length ? nombres.flatMap((n, j) => {
    const ir = verMas(n);
    return [j ? ', ' : null, ir ? h('button.clip-link', { title: `Ver los videos de ${n}`, onclick: () => { m.close(); ir(); } }, n) : n];
  }) : null);
  function ver() {
    const dato = (nombre, valor) => (valor ? [h('dt', {}, nombre), h('dd', {}, valor)] : null);
    m.box.querySelector('.modal-head h3').textContent = titulo(c);
    verPregunta();
    contar();
    clear(panel).append(...[
      h('dl', {},
        porRevisar(c) ? null : dato('Canción que suena', temaAlToque()),
        dato('La canta', cantanElTema(c.tema, temasDelShow(jam, clips)).join(', ')),
        dato('Se ve cantando', c.estado === 'sin identificar' ? null : enlaces([c.canta, ...c.tambien].filter(Boolean))),
        dato('Aparecen', c.otros.join(', ')),
        dato('Muestra', c.muestra),
        dato('Mood', c.mood.join(', ')),
        dato('Para el reel', c.reel),
        dato('Puntaje de la IA', `${c.puntaje}/10`),
        h('dt', {}, 'Favorito de'), favoritos,
        dato('Propuesto por', c.proponen ? c.proponen.map(p => deQuien(p.nombre, p.quien)).join(', ')
          : c.propuestas ? `${c.propuestas} persona${c.propuestas > 1 ? 's' : ''}` : ''),
        dato('Archivo', c.archivo)),
      c.motivo ? h('p', {}, c.motivo) : null,
      h('ol', {}, c.momentos.map(x => h('li', {}, h('b', {}, tiempo(x.seg)), h('span', {}, x.texto)))),
      c.revisado_en && !porLink ? h('p.dim.clip-corregido', {},
        c.revisado_por === 'link' ? 'Corregida desde el link compartido. '
          : 'Corregida por ' + (nombreDeMail(c.revisado_por) || 'alguien de la banda') + (c.antes_link ? ', desde el link. ' : '. '),
        c.antes_link ? [h('button.clip-link', { onclick: deshacerLoDelLink }, 'Deshacer lo del link'), ' · '] : null,
        c.original ? h('button.clip-link', { onclick: volverALaOriginal }, 'Volver a la ficha de la IA') : null) : null,
    ].filter(Boolean));
    clear(pie).append(
      h('button.btn.ghost', { disabled: i === 0, onclick: () => ir(i - 1) }, '‹ Anterior'),
      h('button.btn.ghost', { disabled: i === lista.length - 1, onclick: () => ir(i + 1) }, 'Siguiente ›'),
      h('a.btn', { href: bajarDeDrive(c), target: '_blank', rel: 'noopener' }, icono('bajar'), 'Bajar'),
      botonProponer(c, 'btn', () => { alCambiar(); ver(); }),
      ...(porLink ? [] : [h('a.btn', { href: enDrive(c), target: '_blank', rel: 'noopener' }, 'Drive')]),
      h('button.btn' + (porRevisar(c) ? '' : '.primary'), { onclick: editar }, porLink ? 'Quién canta' : 'Corregir'));
  }

  /** Vuelve a como estaba antes del primer cambio hecho con el link. */
  async function deshacerLoDelLink() {
    if (await guardar(c.antes_link)) toast('Volvió como estaba antes del link', 'ok');
    ver();
  }

  async function volverALaOriginal() {
    const si = await confirmar('Se pierde lo que se corrigió a mano en este clip.',
      { titulo: 'Volver a la ficha de la IA', okText: 'Volver' });
    if (si && await guardar(null)) toast('Volvió la ficha de la IA', 'ok');
    ir(i);                           // la confirmación ocupó el lugar de este modal
  }

  /* ---------- corregir todo ---------- */
  function editar() {
    const f = {
      cantan: [c.canta, ...c.tambien].filter(Boolean), otros: [...c.otros], mood: [...c.mood],
      momentos: c.momentos.map(x => ({ ...x, cuando: tiempo(x.seg) })),
    };
    const todos = nombres(clips);
    const elegir = (clave, opciones, vacio) => personPicker({
      opciones, seleccionados: f[clave], vacio, placeholder: 'Agregar…',
      onChange: v => { f[clave] = v; if (clave === 'cantan') verEstado(); },
    });
    /* No es un <label>: tocar cualquier parte apretaría la ✕ del primero. */
    const campo = (nombre, nodo, ayuda) => h('div.clip-campo', {}, h('span', {}, nombre), nodo, ayuda ? h('small', {}, ayuda) : null);

    /* Lo que se puede contestar depende de si hay alguien elegido. */
    const seguro = h('div');
    let estado = c.estado;
    function verEstado() {
      const ops = f.cantan.length
        ? [{ value: 'ok', label: 'Seguro' }, { value: 'dudoso', label: 'A confirmar' }]
        : [{ value: 'no se ve', label: 'No se ve a nadie cantando' }, { value: 'sin identificar', label: 'Canta alguien, no sé quién' }];
      if (!ops.some(x => x.value === estado)) estado = ops[0].value;
      clear(seguro).appendChild(select(ops, { value: estado, 'aria-label': 'Qué tan seguro es', onchange: e => { estado = e.target.value; } }));
    }
    verEstado();

    const tema = elegirTema();
    const muestra = select([...new Set([...MUESTRA, c.muestra].filter(Boolean))].map(v => ({ value: v, label: mayus(v) })), { value: c.muestra });
    const reel = select(['sí', 'quizás', 'no'].map(v => ({ value: v, label: mayus(v) })), { value: c.reel });
    const puntaje = select(Array.from({ length: 11 }, (_, n) => String(n)), { value: String(c.puntaje) });
    const motivo = h('textarea', { rows: 3 }, c.motivo);

    const momentos = h('div.clip-momentos');
    function verMomentos() {
      clear(momentos).append(...f.momentos.map(x => h('div', {},
        input({ value: x.cuando, 'aria-label': 'Minuto', oninput: e => { x.cuando = e.target.value; } }),
        h('textarea', { rows: 2, 'aria-label': 'Qué pasa', oninput: e => { x.texto = e.target.value; } }, x.texto),
        h('button.icon-btn', { title: 'Quitar este momento', onclick: () => { f.momentos = f.momentos.filter(y => y !== x); verMomentos(); } }, '✕'))),
      h('button.btn.sm.ghost', { onclick: () => {
        f.momentos.push({ cuando: '', tipo: 'detalle', texto: '' });
        verMomentos();
        momentos.querySelector('div:last-of-type input').focus();
      } }, '＋ Agregar momento'));
    }
    verMomentos();

    const pickers = h('div.clip-form', {},
      campo('Cantan', elegir('cantan', todos, 'Nadie'), 'El primero es el principal.'),
      seguro,
      porLink ? null : campo('Aparecen sin cantar', elegir('otros', todos, 'Nadie')),
      porLink ? null : campo('Mood', elegir('mood', [...new Set([...MOODS, ...clips.flatMap(x => x.mood)])], 'Ninguno')));

    async function listo() {
      /* Un nombre escrito y sin elegir se perdería sin avisar. */
      const suelto = [...pickers.querySelectorAll('.ac-wrap input')].find(x => x.value.trim());
      if (suelto) {
        toast(`Falta elegir «${suelto.value.trim()}» de la lista`, 'err');
        return suelto.focus();
      }
      const escritos = f.momentos.filter(x => x.texto.trim());
      const malo = escritos.find(x => segundos(x.cuando) === null);
      if (malo) return toast(`No entiendo el minuto «${malo.cuando}». Va como 1:05.`, 'err');

      const [canta = '', ...tambien] = f.cantan;
      if (porLink) {
        const igual = canta === c.canta && estado === c.estado && tambien.join('|') === c.tambien.join('|');
        if (igual && tema.value === c.tema) return ver();
        return contestar({ ...(igual ? {} : { canta, tambien, estado }), ...(tema.value === c.tema ? {} : { tema: tema.value }) });
      }
      const nuevo = {
        canta, tambien, estado, otros: f.otros.filter(n => !f.cantan.includes(n)), mood: f.mood,
        tema: tema.value, muestra: muestra.value, reel: reel.value, puntaje: Number(puntaje.value), motivo: motivo.value.trim(),
        momentos: escritos.map(x => ({ seg: segundos(x.cuando), tipo: x.tipo, texto: x.texto.trim() })).sort((a, b) => a.seg - b.seg),
      };
      const plano = v => JSON.stringify(Array.isArray(v) ? v.map(x => (x.texto ? [x.seg, x.tipo, x.texto] : x)) : v);
      const cambios = Object.fromEntries(Object.entries(nuevo).filter(([k, v]) => plano(v) !== plano(c[k])));
      if (!Object.keys(cambios).length) return ver();
      await contestar(cambios);
    }

    clear(pregunta);
    m.box.querySelector('.modal-head h3').textContent = 'Corregir ' + c.archivo;
    clear(panel).append(pickers, porLink ? h('div.clip-form', {}, field('Canción', tema)) : h('div.clip-form', {},
      field('Canción', tema), field('Muestra', muestra),
      h('div.clip-dos', {}, field('Para el reel', reel), field('Puntaje', puntaje)),
      field('Por qué', motivo), campo('Momentos', momentos)));
    clear(pie).append(
      h('button.btn.ghost', { onclick: ver }, 'Cancelar'),
      h('button.btn.primary', { onclick: listo }, 'Guardar'));
    panel.scrollIntoView({ block: 'start' });
  }

  ver();
}
