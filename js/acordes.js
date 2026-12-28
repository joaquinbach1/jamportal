/* ============================================================
   acordes.js — transportar un acorde y saber cómo se pone
   ------------------------------------------------------------
   Cuentas puras, sin pantalla. En guitarra son los trastes, en
   afinación común y de la sexta cuerda a la primera; null es una
   cuerda que no suena. En piano, las teclas contando desde un do.
   ============================================================ */

const SOSTENIDOS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BEMOLES    = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/* los tonos que se escriben con bemoles */
const TONOS_BEMOL = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

const NOTA = /^([A-G])([#b]?)/;
const altura = n => {
  const i = SOSTENIDOS.indexOf(n);
  return i >= 0 ? i : BEMOLES.indexOf(n);
};

function moverNota(nota, semitonos, bemoles) {
  const i = altura(nota);
  return i < 0 ? nota : (bemoles ? BEMOLES : SOSTENIDOS)[(i + semitonos + 120) % 12];
}

/** Sube o baja un acorde, con su bajo: "Eb7M/D" + 2 → "F7M/E". */
export function transportar(acorde, semitonos, bemoles = false) {
  if (!semitonos) return acorde;
  return acorde.split('/').map(p => p.replace(NOTA, n => moverNota(n, semitonos, bemoles))).join('/');
}

/** El tono nuevo, escrito como se usa: entre A# y Bb, el que lleva menos alteraciones. */
export function transportarTono(tono, semitonos) {
  if (!semitonos) return tono;
  const conBemol = transportar(tono, semitonos, true);
  return TONOS_BEMOL.has(conBemol) ? conBemol : transportar(tono, semitonos, false);
}

export const llevaBemoles = tono => TONOS_BEMOL.has(tono);

/* ---------- escribirlos ---------- */

/* Los que se ofrecen al escribir, del más común al menos. */
const COMUNES = ['', 'm', '7', 'm7', '7M', 'sus4', 'sus2', '9', '5', '6', 'm6', 'm7(b5)', 'dim', 'aug', '7sus4', 'm9'];
const ESCRITOS = { 'maj7': '7M', 'M7': '7M', '7m': '7M', 'maj': '', 'M': '', 'min': 'm', 'min7': 'm7', '-': 'm', '-7': 'm7', 'sus': 'sus4', 'add9': '9', 'm7b5': 'm7(b5)', '+': 'aug', 'o': 'dim', '°': 'dim' };
const EN_CASTELLANO = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };

function partirNota(t) {
  const m = t.match(/^(do|re|mi|fa|sol|la|si|[a-g])([#b]?)/i);
  return m && [(EN_CASTELLANO[m[1].toLowerCase()] || m[1].toUpperCase()) + m[2].toLowerCase(), t.slice(m[0].length)];
}

/**
 * Un acorde como se escribe, venga como venga: "am7" → "Am7", "bbmaj7/d"
 * → "Bb7M/D", "solm" → "Gm". Null si no es un acorde.
 */
export function normalizar(texto) {
  const [arriba, bajo, ...resto] = texto.trim().split('/');
  const nota = partirNota(arriba);
  if (!nota || resto.length) return null;
  const [raiz, tipo] = nota;
  const igual = t => (COMUNES.includes(t) ? t : ESCRITOS[t]);
  /* Primero tal cual, porque m7 y M7 no son lo mismo; después sin mirar mayúsculas. */
  const conocido = igual(tipo) ?? igual(tipo.toLowerCase());
  if (conocido === undefined && !/^(m|dim|aug|sus|add|\d|[#b+()])+$/.test(tipo)) return null;
  if (bajo === undefined) return raiz + (conocido ?? tipo);
  const grave = partirNota(bajo);
  return grave && !grave[1] ? `${raiz}${conocido ?? tipo}/${grave[0]}` : null;
}

/** Qué ofrecer mientras se escribe: primero los que ya están en el tema. */
export function sugerir(texto, usados, cuantos = 8) {
  const t = texto.trim();
  if (!t) return usados.slice(0, cuantos);
  const empieza = a => a.toLowerCase().startsWith((normalizar(t) || t).toLowerCase()) || a.toLowerCase().startsWith(t.toLowerCase());
  const nota = partirNota(t);
  const todos = nota ? COMUNES.map(c => nota[0] + c) : [];
  const exacto = normalizar(t);
  return [...new Set([...(exacto ? [exacto] : []), ...usados.filter(empieza), ...todos.filter(empieza)])].slice(0, cuantos);
}

/* ---------- las posiciones ---------- */

/* Lo mismo con otro nombre: Cifra Club escribe 7M y otros maj7. */
const TIPO = { '7M': 'maj7', 'M7': 'maj7', 'maj7': 'maj7', 'sus': 'sus4', '4': 'sus4', '2': 'sus2', '9': 'add9', 'add9': 'add9' };

const ABIERTOS = {
  'C': 'x32010', 'D': 'xx0232', 'E': '022100', 'G': '320003', 'A': 'x02220',
  'Am': 'x02210', 'Dm': 'xx0231', 'Em': '022000',
  'C7': 'x32310', 'D7': 'xx0212', 'E7': '020100', 'G7': '320001', 'A7': 'x02020', 'B7': 'x21202',
  'Am7': 'x02010', 'Dm7': 'xx0211', 'Em7': '020000',
  'Cmaj7': 'x32000', 'Dmaj7': 'xx0222', 'Fmaj7': 'xx3210', 'Gmaj7': '320002', 'Amaj7': 'x02120',
  'Cadd9': 'x32030', 'Gadd9': '320203', 'Dsus2': 'xx0230', 'Asus2': 'x02200', 'Dsus4': 'xx0233', 'Asus4': 'x02230', 'Esus4': '022200',
  'E5': '022xxx', 'A5': 'x022xx', 'D5': 'xx023x',
};

/* Las que se corren por el mástil: con la tónica en la sexta (al aire, E)
   y en la quinta (al aire, A). */
const MOVILES = {
  '':     ['022100', 'x02220'],
  'm':    ['022000', 'x02210'],
  '7':    ['020100', 'x02020'],
  'm7':   ['020000', 'x02010'],
  'maj7': ['0x110x', 'x02120'],
  '5':    ['022xxx', 'x022xx'],
  'sus4': ['022200', 'x02230'],
  'sus2': [null, 'x02200'],
};

const leer = (forma, corrido = 0) => [...forma].map(c => (c === 'x' ? null : +c + corrido));

/**
 * Los trastes de un acorde, o null si no lo conocemos: mejor ningún
 * dibujo que uno que no es. Los que llevan otro bajo no se dibujan.
 */
export function posicion(acorde) {
  const m = acorde.match(NOTA);
  if (!m || acorde.includes('/')) return null;
  const resto = acorde.slice(m[0].length);
  const tipo = TIPO[resto] || resto;
  if (ABIERTOS[m[0] + tipo]) return leer(ABIERTOS[m[0] + tipo]);
  const formas = MOVILES[tipo];
  if (!formas) return null;
  const nota = altura(m[0]);
  return [[formas[0], (nota - 4 + 12) % 12], [formas[1], (nota - 9 + 12) % 12]]
    .filter(([f]) => f)
    .sort((a, b) => a[1] - b[1])
    .map(([f, traste]) => leer(f, traste))[0];
}

/* Las notas de cada tipo, en semitonos desde la tónica. */
const NOTAS_DE = {
  '': [0, 4, 7], 'm': [0, 3, 7], '7': [0, 4, 7, 10], 'm7': [0, 3, 7, 10], 'maj7': [0, 4, 7, 11],
  '5': [0, 7], 'sus2': [0, 2, 7], 'sus4': [0, 5, 7], 'add9': [0, 4, 7, 14],
  '6': [0, 4, 7, 9], 'm6': [0, 3, 7, 9], 'dim': [0, 3, 6], '°': [0, 3, 6], 'm7(b5)': [0, 3, 6, 10], 'aug': [0, 4, 8],
};

/**
 * Las teclas de un acorde, de la más grave a la más aguda, o null si no
 * lo conocemos. Con otro bajo ("Eb7M/D"), el bajo va primero y abajo.
 */
export function teclas(acorde) {
  const [arriba, bajo] = acorde.split('/');
  const m = arriba.match(NOTA);
  if (!m) return null;
  const resto = arriba.slice(m[0].length);
  const notas = NOTAS_DE[resto] || NOTAS_DE[TIPO[resto]];
  if (!notas) return null;
  const raiz = altura(m[0]);
  if (bajo === undefined) return notas.map(n => raiz + n);
  if (altura(bajo) < 0) return null;
  const grave = altura(bajo);
  const sube = raiz > grave ? 0 : 12;
  return [grave, ...notas.map(n => raiz + n + sube)];
}
