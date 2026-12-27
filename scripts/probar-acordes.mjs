/* Comprueba js/acordes.js sin navegador:  node scripts/probar-acordes.mjs */
import assert from 'node:assert/strict';
import { posicion, teclas, transportar, transportarTono } from '../js/acordes.js';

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
console.log(`✓ ${n} posiciones y el transporte`);
