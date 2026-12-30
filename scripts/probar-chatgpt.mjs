/* Comprueba lo que contesta la jam en ChatGPT, sin base ni red:  node scripts/probar-chatgpt.mjs */
import assert from 'node:assert/strict';
import { CONSULTAS } from '../api/_consultas.js';
import { vueltaValida, errorDelPedido, volverA, MCP } from '../js/chatgpt.js';

const dia = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const tema = (songId, cantantes, musicos = {}) => ({ tipo: 'song', songId, cantantes, musicos, notas: '', ensayada: 'no' });
const estado = {
  personas: [{ nombre: 'Ana', rol: 'voz', activo: true }, { nombre: 'Ana Paz', rol: 'voz', activo: true },
    { nombre: 'Beto', rol: 'instrumento', activo: true, instrumentos: ['bajo'] }],
  songs: [{ id: 'a', titulo: 'Canción', artista: 'Uno', categoria: 'Cumbia', esIdea: false },
    { id: 'b', titulo: 'Otra', artista: 'Dos', categoria: 'Rock', esIdea: false },
    { id: 'c', titulo: 'Idea', artista: 'Tres', categoria: 'Rock', esIdea: true }],
  jams: [
    { id: 'j1', nombre: 'Jam vieja', fecha: dia(-30), items: [tema('a', ['Ana']), { tipo: 'break', label: '', minutos: 10 }] },
    { id: 'j2', nombre: 'Jam nueva', fecha: dia(30), items: [{ tipo: 'bloque', label: 'UNO' },
      tema('a', ['Ana Paz'], { bajo: { nombre: 'Beto', solo: false } }),
      { tipo: 'medley', titulo: 'Popurrí', songs: [tema('b', ['Ana'])] }] }],
};
const pedir = (nombre, args = {}) => CONSULTAS.find(c => c.nombre === nombre).correr(estado, args);

assert.deepEqual(pedir('listar_jams', { cuando: 'proximas' }).jams.map(j => [j.id, j.temas]), [['j2', 2]]);
assert.deepEqual(pedir('listar_jams', { cuando: 'pasadas' }).jams.map(j => j.id), ['j1']);

const jam = pedir('ver_jam', { jam: 'proxima' });
assert.deepEqual(jam.lista.map(x => x.numero), [undefined, 1, 2]);
assert.deepEqual(jam.lista[1].musicos, ['Bajo: Beto']);
assert.equal(jam.lista[2].temas[0].titulo, 'Otra');
assert.equal(pedir('ver_jam', { jam: 'ultima' }).id, 'j1');
assert.equal(pedir('ver_jam', { jam: 'VIEJA' }).id, 'j1');
assert.throws(() => pedir('ver_jam', { jam: 'jam' }), e => e.paraElModelo && /id j1/.test(e.message));

/* Lo que todavía no pasó no cuenta como tocado. */
const [cancion] = pedir('buscar_temas', { texto: 'cancion' }).temas;
assert.equal(cancion.veces_tocado, 1);
assert.match(cancion.ultima_vez, /^Jam vieja/);
assert.match(cancion.en_jams_que_vienen[0], /^Jam nueva/);
assert.equal(pedir('buscar_temas').total, 2);
assert.equal(pedir('buscar_temas', { estado: 'ideas' }).temas[0].id, 'c');
assert.deepEqual(pedir('buscar_temas', { cantante: 'ana paz' }).temas.map(t => t.id), ['a']);
assert.equal(pedir('ver_tema', { tema: 'cancion' }).en_jams.length, 2);
assert.equal(pedir('listar_personas').personas.find(p => p.nombre === 'Ana Paz').veces_que_canto, 0);
assert.deepEqual(pedir('ver_persona', { persona: 'ana', jam: 'proxima' }).jams[0].canta, ['Otra — Dos']);
assert.deepEqual(pedir('ver_persona', { persona: 'Beto' }).jams[0].toca, { Bajo: ['Canción — Uno'] });
assert.throws(() => pedir('ver_persona', { persona: 'nadie' }), e => e.paraElModelo);

/* El código de entrada solo puede volver a ChatGPT. */
const p = { client_id: 'https://chatgpt.com/oauth/client.json', redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect',
  response_type: 'code', code_challenge_method: 'S256', code_challenge: 'x'.repeat(43), resource: MCP, state: 'a&b' };
assert.ok(vueltaValida(p));
for (const u of ['https://chatgpt.com.otro.com/connector/oauth/x', 'https://otro.com/', 'https://chatgpt.com/connector/oauth/x/../../y']) {
  assert.ok(!vueltaValida({ ...p, redirect_uri: u }), u);
}
assert.equal(errorDelPedido(p), '');
assert.equal(errorDelPedido({ ...p, code_challenge_method: 'plain' }), 'invalid_request');
assert.equal(errorDelPedido({ ...p, resource: 'https://otro.com' }), 'invalid_target');
assert.equal(new URL(volverA(p, { code: '1' })).searchParams.get('state'), 'a&b');
console.log('✓ ChatGPT: las consultas y el pedido de entrada andan');
