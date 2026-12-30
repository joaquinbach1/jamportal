/* ============================================================
   api/mcp.js — la jam, para ChatGPT y Claude
   ------------------------------------------------------------
   Un servidor MCP por HTTP, sin estado: cada pedido trae su token y
   se contesta en el momento con JSON. Es la parte chica del
   protocolo que hace falta para ofrecer consultas, así que va a mano
   y sin dependencias.

   Las consultas están en _consultas.js y los cambios en _cambios.js.
   ============================================================ */

import { SITIO, LEER, EDITAR, PERMISOS, rpc } from '../js/chatgpt.js';
import { CONSULTAS } from './_consultas.js';
import { CAMBIOS } from './_cambios.js';
import { problemaDe } from './_parametros.js';

const VERSIONES = ['2025-11-25', '2025-06-18', '2025-03-26'];

const INSTRUCCIONES = `JAM PORTAL es la app de la Portal Jam Band: las jams (shows), la lista de temas de cada una, `
  + `quién canta y quién toca cada tema, los ensayos y el repertorio. Se pueden agregar y cambiar temas, no borrarlos: eso `
  + `y todo lo demás se hace en ${SITIO}. Antes de cambiar algo, si hay dudas sobre qué tema, jam o persona es, `
  + `preguntá. Los nombres de las personas son apodos: si uno no aparece, buscalo con listar_personas.`;

const HERRAMIENTAS = [...CONSULTAS.map(c => ({ ...c, lee: true })), ...CAMBIOS].map((
  { nombre, titulo, descripcion, lee = false, pisa = false, parametros = {}, obligatorios = [] }) => ({
  name: nombre,
  title: titulo,
  description: descripcion,
  inputSchema: { type: 'object', properties: parametros, required: obligatorios, additionalProperties: false },
  annotations: { readOnlyHint: lee, destructiveHint: pisa, idempotentHint: lee, openWorldHint: false },
  _meta: { securitySchemes: [{ type: 'oauth2', scopes: lee ? [LEER] : PERMISOS }] },
}));

async function leer(token) {
  const estado = await rpc('chatgpt_estado', { p_token: token });
  if (!estado) throw Object.assign(new Error('La conexión venció'), { sinPermiso: true });
  return estado;
}

/** Corre un cambio y lo guarda. Si otro guardó la misma jam en el medio, lo rehace sobre lo nuevo. */
async function cambiar(cambio, args, token, quien) {
  for (let vuelta = 1; ; vuelta++) {
    const { lista, tema, datos } = cambio.correr(await leer(token), args, quien);
    try {
      if (lista) {
        await rpc('chatgpt_guardar_lista', { p_token: token, p_jam: lista.jam.id, p_items: lista.items, p_version: lista.jam.version });
      } else {
        await rpc('chatgpt_guardar_tema', { p_token: token, p_id: tema.id, p_nuevo: tema.nuevo, c: tema.campos });
      }
      return { listo: true, ...datos };
    } catch (e) {
      if (e.status === 409 && vuelta < 3) continue;
      if (e.status === 403 && /no puede cambiar/.test(e.message)) throw Object.assign(e, { soloLee: true });
      if (e.status === 409) throw Object.assign(new Error('Otra persona está cambiando esa jam ahora. No se guardó nada: probá en un rato.'), { paraElModelo: true });
      if (e.status >= 400 && e.status < 500) e.paraElModelo = true;
      throw e;
    }
  }
}

/** @returns lo que va en `result`, o un Error con `codigo` */
async function atender({ method, params = {} }, token, quien) {
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: VERSIONES.includes(params.protocolVersion) ? params.protocolVersion : VERSIONES[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'jamportal', title: 'JAM PORTAL', version: '1.0.0', websiteUrl: SITIO },
        instructions: INSTRUCCIONES,
      };
    case 'ping': return {};
    case 'tools/list': return { tools: HERRAMIENTAS };
    case 'tools/call': {
      const consulta = CONSULTAS.find(c => c.nombre === params.name);
      const cambio = CAMBIOS.find(c => c.nombre === params.name);
      if (!consulta && !cambio) throw Object.assign(new Error(`No existe ${params.name}`), { codigo: -32602 });
      const args = params.arguments || {};
      const problema = problemaDe(args, HERRAMIENTAS.find(h => h.name === params.name).inputSchema);
      if (problema) return { content: [{ type: 'text', text: `No se hizo nada: ${problema}.` }], isError: true };
      try {
        const datos = consulta ? consulta.correr(await leer(token), args)
          : await cambiar(cambio, args, token, quien);
        return { content: [{ type: 'text', text: JSON.stringify(datos) }] };
      } catch (e) {
        /* Lo que el modelo puede corregir solo: un nombre que no está, por ejemplo. */
        if (e.soloLee) {
          return { isError: true, _meta: { 'mcp/www_authenticate': [desafio('insufficient_scope', 'Falta el permiso para cambiar temas')] },
            content: [{ type: 'text', text: 'Esta conexión solo puede leer. Hay que volver a conectar JAM PORTAL y dejar marcado '
              + '«También puede agregar y cambiar temas».' }] };
        }
        if (!e.paraElModelo) throw e;
        return { content: [{ type: 'text', text: e.message }], isError: true };
      }
    }
    default: throw Object.assign(new Error(`No se conoce ${method}`), { codigo: -32601 });
  }
}

const desafio = (error, detalle) => `Bearer resource_metadata="${SITIO}/.well-known/oauth-protected-resource/mcp", `
  + `scope="${PERMISOS.join(' ')}", error="${error}", error_description="${detalle}"`;

function pedirEntrar(res) {
  res.setHeader('WWW-Authenticate', desafio('invalid_token', 'Hay que conectar la cuenta de jamportal'));
  res.status(401).json({ error: 'invalid_token' });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  /* GET sería para recibir avisos y DELETE para cerrar la sesión: no hay ninguno de los dos. */
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.status(405).end(); return; }

  const token = (/^Bearer (\S+)$/i.exec(req.headers.authorization || '') || [])[1];
  let id = null;
  try {
    const quien = token && await rpc('chatgpt_quien', { p_token: token });
    if (!quien) { pedirEntrar(res); return; }

    let msg;
    try { msg = req.body; } catch { /* no era JSON */ }
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      res.status(400).json({ jsonrpc: '2.0', id, error: { code: -32600, message: 'Pedido inválido' } });
      return;
    }
    if (msg.id === undefined) { res.status(202).end(); return; }      // un aviso: no se contesta
    id = msg.id;
    res.status(200).json({ jsonrpc: '2.0', id, result: await atender(msg, token, quien) });
  } catch (e) {
    if (e.sinPermiso) { pedirEntrar(res); return; }
    if (!e.codigo) console.error('mcp:', e.message);
    res.status(200).json({ jsonrpc: '2.0', id,
      error: { code: e.codigo || -32603, message: e.codigo ? e.message : 'jamportal no pudo contestar. Probá de nuevo.' } });
  }
}
