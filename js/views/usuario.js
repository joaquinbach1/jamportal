/* ============================================================
   views/usuario.js — quién sos, y cómo salir
   ------------------------------------------------------------
   Un avatar arriba a la derecha y un menú con lo poco que hay
   para hacer: cambiar la contraseña y salir. La foto es la de la
   cuenta de Google; sin ella van las iniciales.

   Solo aparece si hay sesión. Sin ella no hay
   con quién identificarse.
   ============================================================ */

import { store } from '../store.js';
import { h, clear, modal, input, toast, avatar, nombreDeMail } from '../ui.js';

/* ---------- cambiar la propia contraseña ---------- */
export function dialogoClave() {
  const f1 = input({ type: 'password', autocomplete: 'new-password',
                     placeholder: 'nueva contraseña (mínimo 8)' });
  const f2 = input({ type: 'password', autocomplete: 'new-password',
                     placeholder: 'repetila' });

  const m = modal({
    title: 'Cambiar contraseña',
    body: h('div', { style: { display: 'grid', gap: '10px' } }, f1, f2,
      h('div.method-hint', {},
        'Se cambia en el acto y no se manda ningún mail. Las sesiones que tengas '
        + 'abiertas en otros dispositivos siguen andando hasta que venzan.')),
    footer: [
      h('button.btn.ghost', { onclick: () => m.close() }, 'Cancelar'),
      h('button.btn.primary', {
        onclick: async e => {
          if (f1.value !== f2.value) { toast('No coinciden', 'err'); f2.select(); return; }
          const b = e.currentTarget; b.disabled = true; b.textContent = 'Cambiando…';
          try {
            await store.auth.cambiarClave(f1.value);
            m.close();
            toast('Contraseña cambiada', 'ok');
          } catch (err) {
            toast(err.message, 'err');
            b.disabled = false; b.textContent = 'Cambiar';
          }
        },
      }, 'Cambiar'),
    ],
  });
  f1.focus();
}

/* ---------- el avatar de arriba ---------- */
export function montarUsuario(slot) {
  clear(slot);
  if (!store.email) return;

  const mail = store.email;
  const { nombre, foto } = store.auth.perfil;

  /* La foto tapa las iniciales: si no carga, se saca y quedan ellas. */
  const cara = avatar(nombre || nombreDeMail(mail));
  if (foto) {
    cara.appendChild(h('img', {
      src: foto, alt: '', referrerpolicy: 'no-referrer',
      onerror: e => e.currentTarget.remove(),
    }));
  }

  const menu = h('div.umenu', { id: 'usuarioMenu', hidden: true },
    nombre && nombre !== mail ? h('div.umenu-nombre', {}, nombre) : null,
    h('div.umenu-mail', {}, mail),
    store.auth.conGoogle ? null : h('button.umenu-item', {
      onclick: () => { cerrar(); dialogoClave(); },
    }, 'Cambiar contraseña'),
    h('button.umenu-item', {
      onclick: () => { cerrar(); location.hash = '#/conectar'; },
    }, 'Conectar ChatGPT o Claude'),
    h('button.umenu-item.danger', {
      onclick: () => { cerrar(); store.cerrarSesion(); location.reload(); },
    }, 'Salir'));

  const chip = h('button.uchip', {
    title: mail,
    'aria-label': 'Tu cuenta',
    'aria-controls': 'usuarioMenu',
    'aria-expanded': 'false',
    onclick: e => { e.stopPropagation(); menu.hidden ? abrir() : cerrar(); },
  }, cara);

  function abrir() {
    menu.hidden = false;
    chip.setAttribute('aria-expanded', 'true');
    // Se cierra al tocar cualquier otra cosa o con Escape, que es lo que
    // espera cualquiera que haya usado un menú antes.
    document.addEventListener('click', afuera);
    document.addEventListener('keydown', escape);
  }
  function cerrar() {
    menu.hidden = true;
    chip.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', afuera);
    document.removeEventListener('keydown', escape);
  }
  const afuera = e => { if (!menu.contains(e.target)) cerrar(); };
  const escape = e => { if (e.key === 'Escape') { cerrar(); chip.focus(); } };

  slot.appendChild(h('div.uwrap', {}, chip, menu));
}
