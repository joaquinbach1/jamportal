/* Comprueba lo que contesta la jam en ChatGPT, sin base ni red:  node scripts/probar-chatgpt.mjs */
import assert from 'node:assert/strict';
import { CONSULTAS } from '../api/_consultas.js';
import { CAMBIOS } from '../api/_cambios.js';
import { problemaDe } from '../api/_parametros.js';
import { appDe, errorDelPedido, volverA, MCP } from '../js/chatgpt.js';

const dia = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const tema = (songId, cantantes, musicos = {}) => ({ tipo: 'song', songId, cantantes, musicos, notas: '', ensayada: 'no' });
const estado = {
  personas: [{ nombre: 'Ana', rol: 'voz', activo: true }, { nombre: 'Ana Paz', rol: 'voz', activo: true },
    { nombre: 'Beto', rol: 'instrumento', activo: true, instrumentos: ['bajo'] }],
  songs: [{ id: 'a', titulo: 'Canción', artista: 'Uno', categoria: 'Cumbia', esIdea: false },
    { id: 'b', titulo: 'Otra', artista: 'Dos', categoria: 'Rock', esIdea: false, vientos: true },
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
assert.deepEqual(pedir('buscar_temas', { vientos: true }).temas.map(t => [t.id, t.lleva_vientos]), [['b', true]]);
assert.deepEqual(pedir('buscar_temas', { vientos: false }).temas.map(t => t.id), ['a']);
assert.equal(pedir('buscar_temas', { coros: true }).total, 0);
assert.equal(jam.lista[2].temas[0].lleva_vientos, true);
assert.ok(!('lleva_vientos' in jam.lista[1]));
assert.equal(pedir('ver_tema', { tema: 'cancion' }).en_jams.length, 2);
assert.equal(pedir('listar_personas').personas.find(p => p.nombre === 'Ana Paz').veces_que_canto, 0);
assert.deepEqual(pedir('ver_persona', { persona: 'ana', jam: 'proxima' }).jams[0].canta, ['Otra — Dos']);
assert.deepEqual(pedir('ver_persona', { persona: 'Beto' }).jams[0].toca, { Bajo: ['Canción — Uno'] });
assert.throws(() => pedir('ver_persona', { persona: 'nadie' }), e => e.paraElModelo);

/* Los cambios: devuelven la lista nueva y no tocan la que recibieron. */
estado.categorias = ['Cumbia', 'Rock'];
const antes = JSON.stringify(estado);
const cambiar = (nombre, args) => CAMBIOS.find(c => c.nombre === nombre).correr(estado, args, 'yo@ej.com');
const falla = (nombre, args, re) => assert.throws(() => cambiar(nombre, args), e => e.paraElModelo && re.test(e.message), nombre);
estado.jams.push({ id: 'j3', nombre: 'Cerrada', fecha: dia(60), cerrada: true, items: [] });

let r = cambiar('agregar_temas_a_jam', { jam: 'proxima', temas: [{ tema: 'c', cantantes: ['ana'] }], posicion: 2 });
assert.deepEqual(r.lista.items.map(it => it.songId || it.tipo), ['bloque', 'a', 'c', 'medley']);
assert.deepEqual([r.lista.items[2].cantantes, r.lista.items[2].agregadoPor], [['Ana'], 'yo@ej.com']);
falla('agregar_temas_a_jam', { jam: 'proxima', temas: [{ tema: 'b' }] }, /ya está/);
falla('agregar_temas_a_jam', { jam: 'proxima', temas: [{ tema: 'c', cantantes: ['Zoe'] }] }, /personas_nuevas/);
falla('agregar_temas_a_jam', { jam: 'cerrada', temas: [{ tema: 'c' }] }, /cerrada/);

r = cambiar('cambiar_tema_de_jam', { jam: 'proxima', tema: 'otra', cantantes: ['Zoe'], personas_nuevas: true });
assert.deepEqual(r.lista.items[2].songs[0].cantantes, ['Zoe']);
r = cambiar('cambiar_tema_de_jam', { jam: 'proxima', tema: '1', reemplazar_por: 'c', posicion: 2 });
assert.deepEqual(r.lista.items.map(it => it.songId || it.tipo), ['bloque', 'medley', 'c']);
assert.deepEqual(r.lista.items[2].cantantes, ['Ana Paz']);
falla('cambiar_tema_de_jam', { jam: 'proxima', tema: '1' }, /queda igual/);

falla('crear_tema', { titulo: 'CANCION', artista: 'uno', categoria: 'rock' }, /ya está/);
assert.equal(cambiar('crear_tema', { titulo: 'Nuevo', artista: 'X', categoria: 'rock' }).tema.campos.categoria, 'Rock');
assert.deepEqual(cambiar('editar_tema', { tema: 'c', idea: false }).tema.campos, { idea: false });
estado.jams.pop();
assert.equal(JSON.stringify(estado), antes);

const esquema = { type: 'object', required: ['a'], properties: { a: { type: 'array', items: { type: 'string' } }, n: { type: 'integer', minimum: 1 } } };
assert.equal(problemaDe({ a: ['x'], n: 1 }, esquema), '');
for (const malo of [{}, { a: 'x' }, { a: [1] }, { a: [], n: 0 }, { a: [], z: 1 }]) assert.ok(problemaDe(malo, esquema), JSON.stringify(malo));

/* El código de entrada solo puede volver a ChatGPT o a Claude. */
const p = { client_id: 'https://chatgpt.com/oauth/client.json', redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect',
  response_type: 'code', code_challenge_method: 'S256', code_challenge: 'x'.repeat(43), resource: MCP, state: 'a&b' };
assert.equal(appDe(p), 'ChatGPT');
const claude = { client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata', redirect_uri: 'https://claude.ai/api/mcp/auth_callback' };
assert.equal(appDe(claude), 'Claude');
assert.equal(appDe({ ...claude, redirect_uri: p.redirect_uri }), '');
for (const u of ['https://chatgpt.com.otro.com/connector/oauth/x', 'https://otro.com/', 'https://chatgpt.com/connector/oauth/x/../../y']) {
  assert.ok(!appDe({ ...p, redirect_uri: u }), u);
}
assert.equal(errorDelPedido(p), '');
assert.equal(errorDelPedido({ ...p, code_challenge_method: 'plain' }), 'invalid_request');
assert.equal(errorDelPedido({ ...p, resource: 'https://otro.com' }), 'invalid_target');
assert.equal(new URL(volverA(p, { code: '1' })).searchParams.get('state'), 'a&b');
console.log('✓ ChatGPT: las consultas, los cambios y el pedido de entrada andan');
