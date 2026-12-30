/* ============================================================
   api/oauth.js — el login de ChatGPT y de Claude contra jamportal
   ------------------------------------------------------------
   Los dos entran con OAuth. En vez de sumar otro sistema
   de cuentas, el que autoriza es jamportal: la persona cae en
   `#/conectar`, entra como siempre —Google o mail y contraseña— y
   acepta, eligiendo si también puede cambiar temas. De ahí en más
   la aplicación usa su propio token.

   No hay secretos en Vercel: los códigos y tokens los da y los
   controla la base (db/44-chatgpt.sql).

   vercel.json trae acá cuatro direcciones, distinguidas por `que`.
   ============================================================ */

import { SITIO, MCP, PERMISOS, rpc, appDe, errorDelPedido, volverA } from '../js/chatgpt.js';

const RECURSO = {
  resource: MCP,
  resource_name: 'JAM PORTAL',
  authorization_servers: [SITIO],
  scopes_supported: PERMISOS,
  bearer_methods_supported: ['header'],
};

const SERVIDOR = {
  issuer: SITIO,
  authorization_endpoint: SITIO + '/oauth/authorize',
  token_endpoint: SITIO + '/oauth/token',
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
  scopes_supported: PERMISOS,
};

function autorizar(req, res) {
  const { que, ...p } = req.query;
  /* Si no se sabe a quién se le contesta, no se redirige: se dice acá. */
  if (Object.values(p).some(v => typeof v !== 'string') || !appDe(p)) {
    res.status(400).setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send('Este pedido no viene de ChatGPT ni de Claude.');
    return;
  }
  const error = errorDelPedido(p);
  res.redirect(302, error ? volverA(p, { error }) : `/#/conectar?${new URLSearchParams(p)}`);
}

async function token(req, res) {
  let p;
  try { p = req.body || {}; } catch { p = {}; }
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'invalid_request' }); return; }
  if (p.resource && p.resource !== MCP) { res.status(400).json({ error: 'invalid_target' }); return; }

  let dados;
  if (p.grant_type === 'authorization_code') {
    dados = await rpc('chatgpt_canjear', {
      p_codigo: p.code || '', p_cliente: p.client_id || '',
      p_vuelta: p.redirect_uri || null, p_verificador: p.code_verifier || '',
    });
  } else if (p.grant_type === 'refresh_token') {
    dados = await rpc('chatgpt_renovar', { p_token: p.refresh_token || '' });
  } else {
    res.status(400).json({ error: 'unsupported_grant_type' });
    return;
  }
  if (dados) res.status(200).json(dados);
  else res.status(400).json({ error: 'invalid_grant' });
}

export default async function handler(req, res) {
  try {
    switch (req.query.que) {
      case 'recurso':   res.status(200).json(RECURSO); return;
      case 'servidor':  res.status(200).json(SERVIDOR); return;
      case 'authorize': autorizar(req, res); return;
      case 'token':     await token(req, res); return;
      default:          res.status(404).json({ error: 'not_found' });
    }
  } catch (e) {
    /* Un 5xx, no un invalid_grant: con eso darían la conexión por muerta. */
    console.error('oauth:', e.message);
    res.status(503).json({ error: 'temporarily_unavailable' });
  }
}
