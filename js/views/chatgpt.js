/* ============================================================
   views/chatgpt.js — conectar ChatGPT con tu cuenta
   ------------------------------------------------------------
   Dos caras de la misma pantalla. Si se llega desde ChatGPT
   (api/oauth.js), el pedido viene en la dirección y hay que
   aceptarlo. Si se llega desde el menú, explica cómo conectarlo y
   deja cortar la conexión.
   ============================================================ */

import { store } from '../store.js';
import { h, clear, copiar, confirmar, toast } from '../ui.js';
import { MCP, EDITAR, rpc, vueltaValida, errorDelPedido, volverA } from '../chatgpt.js';

const llamar = async (fn, args) => rpc(fn, args, await store.auth.token());

const QUE_VE = 'Va a poder leer las jams, las listas de temas, quién canta y quién toca, los ensayos y el repertorio. '
  + 'No ve teléfonos, mails ni notas privadas.';

/** @param {string} pedido  lo que mandó ChatGPT, o '' si se entró desde el menú */
export function vistaChatgpt(pedido) {
  return h('div.login.chatgpt', {}, pedido ? aceptar(Object.fromEntries(new URLSearchParams(pedido))) : explicar());
}

function aceptar(p) {
  if (!vueltaValida(p) || errorDelPedido(p)) {
    return h('div.login-caja', {},
      h('h1', {}, 'Este pedido no sirve'),
      h('p.login-sub', {}, 'No viene de ChatGPT, o está mal copiado. Volvé a empezar desde ChatGPT.'));
  }
  const aviso = h('div.login-aviso');
  /* Si ChatGPT no lo pide, no se ofrece: el permiso no le serviría. */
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
    h('h1', {}, '¿Conectar ChatGPT?'),
    h('p.login-sub', {}, QUE_VE),
    edita && h('label.chatgpt-edita', {}, edita,
      h('span', {}, h('b', {}, 'También puede agregar y cambiar temas'),
        ' en las listas de las jams abiertas y en el repertorio, con tu nombre. No puede borrar.')),
    h('p.login-sub', {}, 'Entraste como ', h('b', {}, store.email), '.'),
    h('div.chatgpt-botones', {}, si,
      h('button.btn.ghost', { onclick: () => location.assign(volverA(p, { error: 'access_denied' })) }, 'Cancelar')),
    aviso);
}

function explicar() {
  const estado = h('div.login-aviso');
  const mirar = async () => {
    try {
      const cuantas = await llamar('chatgpt_conexiones');
      clear(estado);
      if (!cuantas) return;
      estado.appendChild(h('div.login-msg.ok', {}, 'Tu cuenta está conectada a ChatGPT. ',
        h('button.btn.xs.ghost', { onclick: async () => {
          if (!await confirmar('ChatGPT deja de ver la jam en el momento. Se puede volver a conectar cuando quieras.',
            { titulo: 'Desconectar ChatGPT', okText: 'Desconectar' })) return;
          try { await llamar('chatgpt_desconectar'); toast('ChatGPT desconectado', 'ok'); mirar(); }
          catch (e) { toast('No se pudo desconectar: ' + e.message, 'err'); }
        } }, 'Desconectar')));
    } catch (e) { console.error(e); }      // sin este dato la explicación sirve igual
  };
  mirar();

  return h('div.login-caja', {},
    h('h1', {}, 'La jam en ChatGPT'),
    h('p.login-sub', {}, 'Conectalo y preguntale qué cantás en la próxima jam, o pedile que sume un tema a la lista. ' + QUE_VE),
    h('ol.chatgpt-pasos', {},
      h('li', {}, 'En la compu, abrí ',
        h('a', { href: 'https://chatgpt.com/plugins', target: '_blank', rel: 'noopener' }, 'chatgpt.com/plugins'),
        ', tocá + y elegí «Add custom MCP server».'),
      h('li', {}, 'Poné JAM PORTAL de nombre y esta dirección: ',
        h('code.mono', {}, MCP), ' ',
        h('button.btn.xs.ghost', { onclick: () => copiar(MCP) }, 'Copiar')),
      h('li', {}, 'Elegí OAuth, aceptá el aviso y creá el plugin.'),
      h('li', {}, 'Te trae acá para entrar con tu cuenta y tocar Conectar. Ahí elegís si también puede cambiar temas.')),
    h('p.login-sub', {}, 'Si no te aparece esa opción, tu plan de ChatGPT no permite sumar servidores propios.'),
    estado);
}
