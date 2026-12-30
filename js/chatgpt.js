/* ============================================================
   chatgpt.js — conectar ChatGPT o Claude con jamportal
   ------------------------------------------------------------
   Lo que comparten la página donde se acepta (views/chatgpt.js) y
   las funciones del servidor (api/oauth.js y api/mcp.js).
   ============================================================ */

import { NUBE } from './config.js';

export const SITIO = 'https://jamportal.vercel.app';
export const MCP = SITIO + '/mcp';        // la dirección que se pega en ChatGPT o en Claude
export const LEER = 'jam.leer', EDITAR = 'jam.editar';
export const PERMISOS = [LEER, EDITAR];

/* Quién puede pedir entrar y a dónde se le contesta, de a pares. El mismo
   control está en chatgpt_app() (db/46), que es el que manda: acá sirve para
   avisar antes y para no redirigir a cualquier lado. */
const APPS = [
  { nombre: 'ChatGPT', cliente: /^https:\/\/chatgpt\.com\/oauth\/([\w-]+\/)?client\.json$/,
    vuelta: /^https:\/\/chatgpt\.com\/(connector_platform_oauth_redirect|connector\/oauth\/[\w-]+)$/ },
  { nombre: 'Claude', cliente: /^https:\/\/claude\.ai\/oauth\/mcp-oauth-client-metadata$/,
    vuelta: /^https:\/\/claude\.ai\/api\/mcp\/auth_callback$/ },
];

/** 'ChatGPT', 'Claude', o '' si el pedido no es de ninguno. */
export const appDe = p => APPS.find(a => a.cliente.test(p.client_id || '') && a.vuelta.test(p.redirect_uri || ''))?.nombre || '';

/** Qué tiene de malo el pedido, con los nombres de error de OAuth. '' si está bien. */
export function errorDelPedido(p) {
  if (p.response_type !== 'code') return 'unsupported_response_type';
  if (p.code_challenge_method !== 'S256' || !/^[\w-]{43}$/.test(p.code_challenge || '')) return 'invalid_request';
  if (p.resource && p.resource !== MCP) return 'invalid_target';
  if (p.scope && !p.scope.split(' ').every(s => PERMISOS.includes(s))) return 'invalid_scope';
  return '';
}

/** La dirección a la que se vuelve, con el código o con el error. */
export function volverA(p, datos) {
  const u = new URL(p.redirect_uri);
  for (const [k, v] of Object.entries({ ...datos, state: p.state, iss: SITIO })) {
    if (v) u.searchParams.set(k, v);
  }
  return u.href;
}

/** Llama a una función de la base. Sin `sesion` entra como anónimo. */
export async function rpc(fn, args = {}, sesion = null) {
  const res = await fetch(`${NUBE.url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: NUBE.key,
      'Content-Type': 'application/json',
      ...(sesion ? { Authorization: `Bearer ${sesion}` } : {}),
    },
    body: JSON.stringify(args),
  });
  const texto = await res.text();
  if (!res.ok) {
    let mensaje = '';
    try { mensaje = JSON.parse(texto).message; } catch { /* no era JSON */ }
    throw Object.assign(new Error(mensaje || `La base contestó ${res.status}`), { status: res.status });
  }
  return texto ? JSON.parse(texto) : null;
}
