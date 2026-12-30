/* ============================================================
   api/mcp.js — la jam, para ChatGPT
   ------------------------------------------------------------
   Un servidor MCP por HTTP, sin estado: cada pedido trae su token y
   se contesta en el momento con JSON. Es la parte chica del
   protocolo que hace falta para ofrecer consultas, así que va a mano
   y sin dependencias. Todas son de solo lectura.

   Las consultas están en _consultas.js.
   ============================================================ */

import { SITIO, PERMISO, rpc } from '../js/chatgpt.js';
import { CONSULTAS } from './_consultas.js';

const VERSIONES = ['2025-11-25', '2025-06-18', '2025-03-26'];

const INSTRUCCIONES = `JAM PORTAL es la app de la Portal Jam Band: las jams (shows), la lista de temas de cada una, `
  + `quién canta y quién toca cada tema, los ensayos y el repertorio. Todo es de solo lectura; para cambiar algo hay que `
  + `entrar a ${SITIO}. Los nombres de las personas son apodos: si uno no aparece, buscalo con listar_personas.`;

const HERRAMIENTAS = CONSULTAS.map(({ nombre, titulo, descripcion, parametros = {}, obligatorios = [] }) => ({
  name: nombre,
  title: titulo,
  description: descripcion,
  inputSchema: { type: 'object', properties: parametros, required: obligatorios, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  _meta: { securitySchemes: [{ type: 'oauth2', scopes: [PERMISO] }] },
}));

/** @returns lo que va en `result`, o un Error con `codigo` */
async function atender({ method, params = {} }, token) {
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
      if (!consulta) throw Object.assign(new Error(`No existe ${params.name}`), { codigo: -32602 });
      const estado = await rpc('chatgpt_estado', { p_token: token });
      if (!estado) throw Object.assign(new Error('La conexión venció'), { sinPermiso: true });
      try {
        const datos = consulta.correr(estado, params.arguments || {});
        return { content: [{ type: 'text', text: JSON.stringify(datos) }] };
      } catch (e) {
        /* Lo que el modelo puede corregir solo: un nombre que no está, por ejemplo. */
        if (!e.paraElModelo) throw e;
        return { content: [{ type: 'text', text: e.message }], isError: true };
      }
    }
    default: throw Object.assign(new Error(`No se conoce ${method}`), { codigo: -32601 });
  }
}

function pedirEntrar(res) {
  res.setHeader('WWW-Authenticate', 'Bearer '
    + `resource_metadata="${SITIO}/.well-known/oauth-protected-resource/mcp", scope="${PERMISO}", `
    + 'error="invalid_token", error_description="Hay que conectar la cuenta de jamportal"');
  res.status(401).json({ error: 'invalid_token' });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  /* GET sería para recibir avisos y DELETE para cerrar la sesión: no hay ninguno de los dos. */
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.status(405).end(); return; }

  const token = (/^Bearer (\S+)$/i.exec(req.headers.authorization || '') || [])[1];
  let id = null;
  try {
    if (!token || !await rpc('chatgpt_quien', { p_token: token })) { pedirEntrar(res); return; }

    let msg;
    try { msg = req.body; } catch { /* no era JSON */ }
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      res.status(400).json({ jsonrpc: '2.0', id, error: { code: -32600, message: 'Pedido inválido' } });
      return;
    }
    if (msg.id === undefined) { res.status(202).end(); return; }      // un aviso: no se contesta
    id = msg.id;
    res.status(200).json({ jsonrpc: '2.0', id, result: await atender(msg, token) });
  } catch (e) {
    if (e.sinPermiso) { pedirEntrar(res); return; }
    if (!e.codigo) console.error('mcp:', e.message);
    res.status(200).json({ jsonrpc: '2.0', id,
      error: { code: e.codigo || -32603, message: e.codigo ? e.message : 'jamportal no pudo contestar. Probá de nuevo.' } });
  }
}
