/* Comprueba js/acordes.js y js/cifra-partes.js sin navegador:  node scripts/probar-acordes.mjs */
import assert from 'node:assert/strict';
import { posicion, teclas, transportar, transportarTono, normalizar, sugerir } from '../js/acordes.js';
import { partesDe, juntarIguales, cambiarAcorde, agregarAcordes, pasarAbajo, subir, nombrarParte, unirConAnterior, partirAcorde, repartirCompases, moverCompases, minutoDe, lineaDeTiempo, queSuena } from '../js/cifra-partes.js';

const NOTAS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const CUERDAS = [4, 9, 2, 7, 11, 4];
/* qué puede sonar, y qué no puede faltar además de la tónica */
const TIPOS = {
  '': [[0, 4, 7], [4]], 'm': [[0, 3, 7], [3]], '7': [[0, 4, 7, 10], [4, 10]], 'm7': [[0, 3, 7, 10], [3, 10]],
  '7M': [[0, 4, 7, 11], [4, 11]], '5': [[0, 7], [7]], 'sus2': [[0, 2, 7], [2]], 'sus4': [[0, 5, 7], [5]],
};

let n = 0;
const revisar = (acorde, raiz, [pueden, deben]) => {
  const trastes = posicion(acorde);
  assert.ok(trastes, `falta ${acorde}`);
  const suenan = trastes.flatMap((t, i) => (t === null ? [] : [(CUERDAS[i] + t - raiz + 24) % 12]));
  for (const s of suenan) assert.ok(pueden.includes(s), `${acorde}: suena una nota de más`);
  for (const d of [0, ...deben]) assert.ok(suenan.includes(d), `${acorde}: le falta una nota`);
  assert.equal(suenan[0], 0, `${acorde}: el bajo no es la tónica`);
  const piano = teclas(acorde).map(t => (t - raiz + 24) % 12);
  assert.deepEqual([...piano].sort((a, b) => a - b), pueden, `${acorde}: en piano no son esas notas`);
  n++;
};
for (const [i, nota] of NOTAS.entries()) for (const [t, reglas] of Object.entries(TIPOS)) revisar(nota + t, i, reglas);
for (const c of ['C', 'G']) revisar(c + '9', NOTAS.indexOf(c), [[0, 2, 4, 7], [2, 4]]);
assert.equal(posicion('Eb7M/D'), null);
assert.equal(posicion('Cm7(b5)'), null);
assert.deepEqual(teclas('Eb7M/D'), [2, 3, 7, 10, 14]);
assert.deepEqual(teclas('Bm/E'), [4, 11, 14, 18]);
assert.deepEqual(teclas('C/G'), [7, 12, 16, 19]);
assert.equal(teclas('Cxyz'), null);

assert.equal(transportar('Eb7M/D', 2), 'F7M/E');
assert.equal(transportar('C#m7', -1), 'Cm7');
assert.equal(transportar('Bm/E', 12), 'Bm/E');
assert.equal(transportarTono('A', 1), 'Bb');
assert.equal(transportarTono('Bm', 2), 'C#m');
assert.equal(transportarTono('Gm', -2), 'Fm');

for (const [va, queda] of Object.entries({
  am: 'Am', am7: 'Am7', AM7: 'A7M', bb: 'Bb', bbm: 'Bbm', b: 'B', bm7: 'Bm7', 'f#m': 'F#m', cmaj7: 'C7M',
  'g/b': 'G/B', dsus4: 'Dsus4', solm: 'Gm', 'do#7': 'C#7', fa: 'F', 'bm7b5': 'Bm7(b5)', c9: 'C9', 'g7(13)': 'G7(13)',
})) assert.equal(normalizar(va), queda, va);
assert.equal(normalizar('Eb7M/D'), 'Eb7M/D');
assert.equal(normalizar('eb7m/d'), 'Eb7M/D');
for (const no of ['', 'hola', 'casa', 'a/', 'a/b/c', 'g/bm', '7']) assert.equal(normalizar(no), null, no);
assert.deepEqual(sugerir('am', ['Am7', 'D7']).slice(0, 2), ['Am', 'Am7']);
assert.ok(sugerir('g', []).includes('G7'));

const doc = partesDe({ partes: [{ nombre: 'Intro', lineas: [['Am', 'D'], ['Am', 'D'], ['G']] }, { nombre: 'Final', lineas: [['C']] }] });
const texto = p => p.map(x => x.nombre + ':' + x.lineas.map(l => (l.abajo ? '↵' : '') + l.acordes.join(' ')).join(';')).join('|');
const [par] = juntarIguales(doc[0].lineas);
assert.equal(par.veces, 2);
assert.deepEqual(juntarIguales(doc[0].lineas, { desde: 1, veces: 1 }).map(x => x.veces), [1, 1, 1]);
const d = { parte: 0, desde: 0, veces: 2, acorde: 1 };
assert.equal(texto(cambiarAcorde(doc, d, ['D7'])), 'Intro:Am D7;Am D7;G|Final:C');
assert.equal(texto(cambiarAcorde(doc, d, [])), 'Intro:Am;Am;G|Final:C');
assert.equal(texto(cambiarAcorde(doc, { parte: 1, desde: 0, veces: 1, acorde: 0 }, [])), 'Intro:Am D;Am D;G');
assert.equal(texto(pasarAbajo(doc, { ...d, veces: 1 })), 'Intro:Am;↵D;Am D;G|Final:C');
assert.equal(pasarAbajo(doc, { ...d, acorde: 0 }), doc);
assert.equal(texto(subir(pasarAbajo(doc, { ...d, veces: 1 }), { parte: 0, desde: 1 })), texto(doc));
assert.equal(texto(nombrarParte(doc, 0, 2, { nombre: 'Solo', nota: '' })), 'Intro:Am D;Am D|Solo:G|Final:C');
assert.equal(texto(unirConAnterior(nombrarParte(doc, 0, 2, { nombre: 'Solo', nota: '' }), 1)), texto(doc));
for (let s = -11; s < 12; s++) for (const a of ['Bb7M', 'Am7', 'G/B']) {
  assert.equal(transportar(transportar(a, s, true), -s, true), a, `${a} ida y vuelta ${s}`);
}
assert.equal(texto(agregarAcordes(doc, { ...d, acorde: 1 }, ['E:1'])), 'Intro:Am E:1 D;Am E:1 D;G|Final:C');
assert.equal(texto(agregarAcordes(doc, { ...d, acorde: 2 }, ['E', 'F'])), 'Intro:Am D E F;Am D E F;G|Final:C');
assert.equal(texto(agregarAcordes(doc, { parte: 0, desde: 3, veces: 1, acorde: 0 }, ['E'])), 'Intro:Am D;Am D;G;E|Final:C');
assert.equal(agregarAcordes(doc, d, []), doc);
/* el minuto de una parte */
assert.deepEqual(minutoDe('0:39, dos vueltas'), { nota: 'dos vueltas', minuto: '0:39', segundos: 39 });
assert.deepEqual(minutoDe('sola con voz 1:44, 8 compases'), { nota: 'sola con voz, 8 compases', minuto: '1:44', segundos: 104 });
assert.deepEqual(minutoDe('2 vueltas'), { nota: '2 vueltas', minuto: '', segundos: null });

/* qué suena en cada segundo: compases de 2 s que arrancan en 4,3 */
const suenan = lineaDeTiempo([
  { nota: '0:04', lineas: [{ acordes: ['A:2', 'D:1', 'E:1'] }, { acordes: ['A:2', 'D:1', 'E:1'] }] },
  { nota: '0:20, dos vueltas', lineas: [{ acordes: ['G:4'] }] },
  { nota: '0:28', lineas: [{ acordes: ['C:0.5', 'F:3.5'] }] },
  { nota: '0:36', lineas: [{ acordes: ['C', 'F:2'] }] },
  { nota: '', lineas: [{ acordes: ['C:1'] }] },
]);
const ahi = s => { const q = queSuena(suenan, s); return q && `${q.parte}:${q.renglon}:${q.acorde}`; };
assert.deepEqual([1, 5, 9.2, 13.4, 21, 28.9, 30, 40].map(ahi), [null, '0:0:0', '0:0:1', '0:1:0', '1:0:0', '2:0:0', '2:0:1', '3:0:null']);
assert.deepEqual(lineaDeTiempo([{ nota: 'sin minuto', lineas: [{ acordes: ['A:1'] }] }]), []);

/* sin metrónomo: la última vuelta va más rápido y se reparte hasta la que sigue */
const ocho = nota => ({ nota, lineas: [{ acordes: ['A:2', 'B:2', 'C:2', 'D:2'] }] });
const libre = lineaDeTiempo(['0:00', '0:20', '0:40', '1:00', '1:20', '1:38'].map(ocho));
const paso = p => { const s = libre.filter(x => x.parte === p).map(x => x.s); return +(s[1] - s[0]).toFixed(1); };
assert.deepEqual([0, 3, 4, 5].map(paso), [5, 5, 4.5, 4.5]);

/* cuántos compases dura cada acorde */
assert.deepEqual(partirAcorde('D/F#:1.5'), { acorde: 'D/F#', compases: 1.5 });
assert.deepEqual(partirAcorde('Dm7(b5)'), { acorde: 'Dm7(b5)', compases: null });
assert.deepEqual(repartirCompases(2, ['C', 'G']), ['C:1', 'G:1']);
assert.deepEqual(repartirCompases(2, ['C', 'G', 'F']), ['C', 'G', 'F']);
assert.deepEqual(repartirCompases(null, ['C']), ['C']);
assert.deepEqual([null, 0.5, 2, 3].map(x => moverCompases(x, 1)), [0.5, 1, 3, 4]);
assert.deepEqual([null, 0.5, 2, 3].map(x => moverCompases(x, -1)), [null, null, 1.5, 2]);

console.log(`✓ ${n} posiciones, el transporte, cómo se escriben y las correcciones`);
