/* ============================================================
   views/chatgpt.js — conectar ChatGPT o Claude con tu cuenta
   ------------------------------------------------------------
   Dos caras de la misma pantalla. Si se llega desde uno de ellos
   (api/oauth.js), el pedido viene en la dirección y hay que
   aceptarlo. Si se llega desde el menú, explica cómo conectarlo y
   deja cortar la conexión.
   ============================================================ */

import { store } from '../store.js';
import { h, clear, copiar, confirmar, toast } from '../ui.js';
import { MCP, EDITAR, rpc, appDe, errorDelPedido, volverA } from '../chatgpt.js';

const llamar = async (fn, args) => rpc(fn, args, await store.auth.token());

const QUE_VE = 'Va a poder leer las jams, las listas de temas, quién canta y quién toca, los ensayos y el repertorio. '
  + 'No ve teléfonos, mails ni notas privadas.';

/** @param {string} pedido  lo que mandó ChatGPT o Claude, o '' si se entró desde el menú */
export function vistaChatgpt(pedido) {
  return h('div.login.chatgpt', {}, pedido ? aceptar(Object.fromEntries(new URLSearchParams(pedido))) : explicar());
}

function aceptar(p) {
  const app = appDe(p);
  if (!app || errorDelPedido(p)) {
    return h('div.login-caja', {},
      h('h1', {}, 'Este pedido no sirve'),
      h('p.login-sub', {}, 'No viene de ChatGPT ni de Claude, o está mal copiado. Volvé a empezar desde ahí.'));
  }
  const aviso = h('div.login-aviso');
  /* Si no lo piden, no se ofrece: el permiso no le serviría. */
  const edita = (p.scope || '').split(' ').includes(EDITAR) ? h('input', { type: 'checkbox', checked: true }) : null;
  const si = h('button.btn.primary', { onclick: async () => {
    si.disabled = true;
    try {
      const code = await llamar('chatgpt_autorizar', {
        p_cliente: p.client_id, p_vuelta: p.redirect_uri, p_desafio: p.code_challenge, p_edita: !!(edita && edita.checked),
      });
      location.assign(volverA(p, { code }));
    } catch (e) {
      si.disabled = false;
      clear(aviso).appendChild(h('div.login-msg.err', {}, 'No se pudo conectar: ' + e.message));
    }
  } }, 'Conectar');

  return h('div.login-caja', {},
    h('h1', {}, `¿Conectar ${app}?`),
    h('p.login-sub', {}, QUE_VE),
    edita && h('label.chatgpt-edita', {}, edita,
      h('span', {}, h('b', {}, 'También puede agregar y cambiar temas'),
        ' en las listas de las jams abiertas y en el repertorio, con tu nombre. No puede borrar.')),
    h('p.login-sub', {}, 'Entraste como ', h('b', {}, store.email), '.'),
    h('div.chatgpt-botones', {}, si,
      h('button.btn.ghost', { onclick: () => location.assign(volverA(p, { error: 'access_denied' })) }, 'Cancelar')),
    aviso);
}

const link = (url, texto) => h('a', { href: url, target: '_blank', rel: 'noopener' }, texto);

/** La dirección va adentro de los pasos, que es donde hace falta. */
const direccion = () => [h('code.mono', {}, MCP), ' ', h('button.btn.xs.ghost', { onclick: () => copiar(MCP) }, 'Copiar')];

const ULTIMO = 'Te trae acá para entrar con tu cuenta y tocar Conectar. Ahí elegís si también puede cambiar temas.';

const COMO = {
  Claude: () => [
    [
      ['Abrí ', link('https://claude.ai/customize/connectors', 'los conectores de Claude'), ', tocá Add y elegí «Add custom connector».'],
      ['Pegá esta dirección: ', ...direccion(), '. De nombre, JAM PORTAL.'],
      ['Dejá las opciones como vienen, tocá Add y después Connect.'],
      [ULTIMO],
    ],
    'Anda también con el plan gratis, que deja sumar un solo conector propio. En un plan de equipo lo suma quien lo administra.',
  ],
  ChatGPT: () => [
    [
      ['En la compu, abrí ', link('https://chatgpt.com/plugins', 'chatgpt.com/plugins'), ', tocá + y elegí «Add custom MCP server».'],
      ['Poné JAM PORTAL de nombre y esta dirección: ', ...direccion()],
      ['Elegí OAuth, aceptá el aviso y creá el plugin.'],
      [ULTIMO],
    ],
    'Si no te aparece esa opción, tu plan de ChatGPT no permite sumar servidores propios.',
  ],
};

function explicar() {
  const conectadas = Object.fromEntries(Object.keys(COMO).map(app => [app, h('div')]));
  const mirar = async () => {
    try {
      const mias = await llamar('chatgpt_mis_apps');
      for (const [app, lugar] of Object.entries(conectadas)) {
        clear(lugar);
        if (mias.includes(app)) lugar.appendChild(conectada(app, mirar));
      }
    } catch (e) { console.error(e); }      // sin este dato la explicación sirve igual
  };
  mirar();

  return h('div.login-caja', {},
    h('h1', {}, 'La jam en ChatGPT o Claude'),
    h('p.login-sub', {}, 'Conectala y preguntá qué cantás en la próxima jam, o pedí que sume un tema a la lista. ' + QUE_VE),
    Object.entries(COMO).map(([app, como]) => {
      const [pasos, nota] = como();
      return h('section.chatgpt-app', {},
        h('h2', {}, `En ${app}`),
        conectadas[app],
        h('ol.chatgpt-pasos', {}, pasos.map(p => h('li', {}, p))),
        h('p.login-sub', {}, nota));
    }));
}

function conectada(app, alCortar) {
  return h('div.login-msg.ok', {}, `Tu cuenta está conectada a ${app}. `,
    h('button.btn.xs.ghost', { onclick: async () => {
      if (!await confirmar(`${app} deja de ver la jam en el momento. Se puede volver a conectar cuando quieras.`,
        { titulo: `Desconectar ${app}`, okText: 'Desconectar' })) return;
      try { await llamar('chatgpt_cortar_app', { p_app: app }); toast(`${app} desconectado`, 'ok'); alCortar(); }
      catch (e) { toast('No se pudo desconectar: ' + e.message, 'err'); }
    } }, 'Desconectar'));
}
