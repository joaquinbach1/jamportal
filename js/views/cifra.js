/* ============================================================
   views/cifra.js — los acordes de un tema (#/cifra/:id)
   ------------------------------------------------------------
   Todas las versiones que hay en Cifra Club, para elegir, con los
   acordes de cada parte y cómo se ponen en piano o en guitarra. Se
   puede transportar. Todo lo elegido queda guardado en este aparato.

   Con capo, en piano se escribe lo que suena y en guitarra lo que
   se pisa: el mismo tema dice A para uno y G para el otro.

   Arriba va el mapa del tema. La banda le pone nombre a cada parte y
   una seña corta ("entra la batería"), y lo ven todos.

   La letra no está: se lee en Cifra Club, con el botón de arriba.
   ============================================================ */

import { store } from '../store.js';
import { h, clear, poner, frag, modal, field, input, toast } from '../ui.js';
import { traerCifras, partesConGuia, anotarParte } from '../cifra.js';
import { transportar, transportarTono, llevaBemoles, posicion, teclas } from '../acordes.js';
import { esqueletoCifra } from '../esqueletos.js';

const CLAVE = 'jamportal.cifra.';
const CLAVE_TAM = 'jamportal.cifra.tam';
const CLAVE_EN = 'jamportal.cifra.en';
const NOMBRES = ['Intro', 'Estrofa', 'Pre estribillo', 'Estribillo', 'Puente', 'Solo', 'Final'];
const DIBUJOS = {
  piano:    { nombre: 'Piano',    hacer: a => { const t = teclas(a); return t && teclado(t); } },
  guitarra: { nombre: 'Guitarra', hacer: a => { const t = posicion(a); return t && diagrama(t); } },
};
const TAM_MIN = 0.8, TAM_MAX = 2.2;

const leerElegido = id => { try { return JSON.parse(localStorage.getItem(CLAVE + id)) || {}; } catch { return {}; } };

export function vistaCifra(songId) {
  const song = store.song(songId);
  if (!song) {
    return h('div.empty', {}, h('b', {}, 'Ese tema no existe'),
      h('a.btn.sm', { href: '#/songs', style: { marginTop: '12px' } }, 'Ver las canciones'));
  }

  const cuerpo = h('div', {}, esqueletoCifra());
  traerCifras(songId).then(versiones => pintar(cuerpo, song, versiones)).catch(e => {
    console.error(e);
    poner(clear(cuerpo), vacio(song, 'No pude traer los acordes', 'Fijate la conexión y probá de nuevo.'));
  });

  return frag(
    h('div.page-head', {}, h('div', {},
      h('div.titulo-jam', {},
        h('button.btn.sm.ghost', { onclick: volver }, '← Volver'),
        h('h1', {}, song.titulo)),
      h('p.sub', {}, song.artista || ''))),
    cuerpo);
}

/** Atrás es de donde se vino: la jam, el catálogo. Con el link directo no hay. */
function volver() {
  if (history.length > 1) history.back(); else location.hash = '#/songs';
}

const vacio = (song, titulo, detalle) => h('div.empty', {}, h('b', {}, titulo), h('p', {}, detalle),
  song.cifraUrl ? h('a.btn.sm', { href: song.cifraUrl, target: '_blank', rel: 'noopener' }, 'Abrir en Cifra Club ↗') : null);

function pintar(cuerpo, song, versiones) {
  if (!versiones.length) {
    poner(clear(cuerpo), vacio(song, 'Todavía no están los acordes de este tema', 'Por ahora se ven en Cifra Club.'));
    return;
  }
  const elegido = leerElegido(song.id);
  let version = versiones.find(v => v.version === elegido.version) || versiones[0];
  let semitonos = version.version === elegido.version ? elegido.semitonos || 0 : 0;
  let tam = parseFloat(localStorage.getItem(CLAVE_TAM)) || 1;

  let en = localStorage.getItem(CLAVE_EN) === 'guitarra' ? 'guitarra' : 'piano';

  let marcando = false;           // tocando renglones para decir dónde empieza una parte

  const cambiar = hacer => () => {
    hacer();
    localStorage.setItem(CLAVE + song.id, JSON.stringify({ version: version.version, semitonos }));
    dibujar();
  };
  const mover = n => cambiar(() => { semitonos = (semitonos + n) % 12; });
  const agrandar = n => () => {
    tam = Math.min(TAM_MAX, Math.max(TAM_MIN, tam + n));
    localStorage.setItem(CLAVE_TAM, String(tam));
    dibujar();
  };

  const ponerEn = cual => () => { en = cual; localStorage.setItem(CLAVE_EN, en); dibujar(); };

  function dibujar() {
    const tono = transportarTono(version.tono, semitonos);
    const bemoles = llevaBemoles(tono);
    const corrido = semitonos + (en === 'piano' ? version.capo : 0);
    const partes = partesConGuia(version).map(p => ({
      ...p, lineas: p.lineas.map(l => l.map(a => transportar(a, corrido, bemoles))),
    }));
    const rotulo = (p, i) => p.nombre || `Parte ${i + 1}`;
    const secciones = partes.map((p, i) => h('section', {},
      partes.length > 1 || p.nombre || p.nota
        ? h('div.cf-cabeza', {}, h('h3', {}, rotulo(p, i)),
            p.nota ? h('span.cf-nota', {}, p.nota) : null,
            h('button.icon-btn', { title: `Nombre y nota de «${rotulo(p, i)}»`, onclick: () => dialogoParte(version, p, p.desde, dibujar) }, '✎'))
        : null,
      h('div.cf-lineas', {}, (marcando ? p.lineas.map(linea => ({ linea, veces: 1 })) : juntarIguales(p.lineas))
        .map(({ linea, veces }, j) => h(marcando ? 'button.cf-linea' : 'div.cf-linea',
          marcando ? { title: 'Acá empieza una parte', onclick: () => { marcando = false; dibujar(); dialogoParte(version, j ? {} : p, p.desde + j, dibujar); } } : {},
          linea.map(a => h('b', {}, a)),
          veces > 1 ? h('span.cf-veces', {}, `×${veces}`) : null)))));
    const usados = [...new Set(partes.flatMap(p => p.lineas.flat()))];

    poner(clear(cuerpo),
      h('div.cf-versiones', { role: 'group', 'aria-label': 'Versiones' }, versiones.map(v =>
        h('button.chip.clickable' + (v === version ? '.sel' : ''), {
          'aria-pressed': String(v === version),
          onclick: cambiar(() => { if (v !== version) { version = v; semitonos = 0; marcando = false; } }),
        }, v.nombre))),

      h('div.cf-barra', {},
        h('div.cf-control', { role: 'group', 'aria-label': 'Instrumento' }, Object.entries(DIBUJOS).map(([cual, d]) =>
          h('button.chip.clickable' + (cual === en ? '.sel' : ''), {
            'aria-pressed': String(cual === en), onclick: ponerEn(cual),
          }, d.nombre))),
        h('div.cf-control', {}, h('span', {}, 'Tono'),
          h('button.btn.sm', { title: 'Bajar medio tono', onclick: mover(-1) }, '−'),
          h('b', {}, tono || '—'),
          h('button.btn.sm', { title: 'Subir medio tono', onclick: mover(1) }, '+'),
          semitonos ? h('button.btn.sm.ghost', { onclick: cambiar(() => { semitonos = 0; }) }, 'Volver a ' + version.tono) : null),
        version.capo && en === 'guitarra' ? h('div.cf-control', {}, h('span', {}, 'Capo'), h('b', {}, `traste ${version.capo}`)) : null,
        h('div.cf-control', {},
          h('button.btn.sm', { title: 'Más chico', onclick: agrandar(-0.15) }, 'A−'),
          h('button.btn.sm', { title: 'Más grande', onclick: agrandar(+0.15) }, 'A+')),
        h('a.btn.sm', { href: version.url, target: '_blank', rel: 'noopener' }, 'Con letra en Cifra Club ↗')),

      h('div.cf-mapa', { role: 'group', 'aria-label': 'Partes del tema' },
        partes.length > 1 ? partes.map((p, i) => h('button', {
          onclick: () => secciones[i].scrollIntoView({ behavior: 'smooth', block: 'start' }),
        }, rotulo(p, i))) : null,
        h('button.cf-marcar', { 'aria-pressed': String(marcando), onclick: () => { marcando = !marcando; dibujar(); } },
          marcando ? 'Cancelar' : '＋ Marcar una parte')),
      marcando ? h('p.cf-aviso', {}, 'Tocá el renglón donde empieza la parte.') : null,

      h('div.cf-hoja' + (marcando ? '.marcando' : ''), { style: { '--cf-tam': tam } }, secciones),

      h('div.cf-posiciones.' + en, {}, usados.map(a => [a, DIBUJOS[en].hacer(a)]).filter(([, d]) => d)
        .map(([a, dibujo]) => h('figure', {}, h('figcaption', {}, a), dibujo))));
  }
  dibujar();
}

/** El nombre de una parte y su seña. Vaciar los dos la deja como vino. */
function dialogoParte(version, parte, renglon, alGuardar) {
  const anotada = (version.cifra_guia || []).some(g => g.renglon === renglon);
  const nombre = input({ value: parte.nombre || '', maxLength: 40, placeholder: 'Estribillo' });
  const nota = input({ value: parte.nota || '', maxLength: 80, placeholder: 'entra la batería, corte, 2 vueltas…' });
  const guardar = async datos => {
    try { await anotarParte(version, renglon, datos); m.close(); alGuardar(); }
    catch (e) { console.error(e); toast('No se pudo guardar', 'err'); }
  };
  const m = modal({
    title: 'Parte del tema',
    body: [
      h('div.cf-versiones', {}, NOMBRES.map(n => h('button.chip.clickable', { onclick: () => { nombre.value = n; } }, n))),
      field('Nombre', nombre),
      field('Seña para la banda', nota),
    ],
    footer: [
      anotada ? h('button.btn.ghost', { onclick: () => guardar({ nombre: '', nota: '' }) }, 'Sacar lo anotado') : null,
      h('button.btn.primary', { onclick: () => guardar({ nombre: nombre.value.trim(), nota: nota.value.trim() }) }, 'Guardar'),
    ].filter(Boolean),
  });
}

/** Renglones iguales seguidos van una vez, con cuántas son. */
export function juntarIguales(lineas) {
  const out = [];
  for (const linea of lineas) {
    const ultima = out.at(-1);
    if (ultima && ultima.linea.join(' ') === linea.join(' ')) ultima.veces++;
    else out.push({ linea, veces: 1 });
  }
  return out;
}

/** Un SVG hecho acá: adentro van números y constantes, nunca texto de afuera. */
function svgDe(caja, adentro) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', caja);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = adentro;
  return svg;
}

/** Dos octavas desde un do, con las teclas del acorde pintadas. */
function teclado(notas) {
  const BLANCAS = [0, 2, 4, 5, 7, 9, 11], NEGRAS = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]];
  /* Si no entra en dos octavas, baja una entera. */
  const baja = Math.max(...notas) > 23 ? 12 * Math.floor(Math.min(...notas) / 12) : 0;
  const suena = new Set(notas.map(n => n - baja));
  const octavas = Math.max(...suena) > 23 ? [0, 1, 2] : [0, 1];
  const tecla = (clase, n, x, ancho, alto) =>
    `<rect class="${clase}${suena.has(n) ? ' va' : ''}" x="${x}" y="1" width="${ancho}" height="${alto}" rx="1.5"/>`;
  return svgDe(`0 0 ${octavas.length * 70 + 2} 46`,
    octavas.flatMap(o => BLANCAS.map((n, i) => tecla('blanca', o * 12 + n, 1 + o * 70 + i * 10, 10, 44))).join('')
    + octavas.flatMap(o => NEGRAS.map(([n, i]) => tecla('negra', o * 12 + n, 1 + o * 70 + i * 10 - 3, 6, 27))).join(''));
}

/** El dibujo del mástil: seis cuerdas y cuatro trastes. */
function diagrama(trastes) {
  const pisados = trastes.filter(t => t);
  const desde = Math.max(...pisados, 0) > 4 ? Math.min(...pisados) : 1;
  const x = i => 14 + i * 10, y = t => 16 + (t - desde) * 13;
  return svgDe('0 0 78 72',
    trastes.map((_, i) => `<path d="M${x(i)} 16V68"/>`).join('')
    + [0, 1, 2, 3, 4].map(n => `<path d="M14 ${16 + n * 13}H64"${n === 0 && desde === 1 ? ' stroke-width="3"' : ''}/>`).join('')
    + (desde > 1 ? `<text x="0" y="${26}">${desde}</text>` : '')
    + trastes.map((t, i) => (t ? `<circle cx="${x(i)}" cy="${y(t) + 6.5}" r="4"/>`
      : `<text x="${x(i)}" y="11" text-anchor="middle">${t === 0 ? '○' : '×'}</text>`)).join(''));
}
