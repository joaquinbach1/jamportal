/* ============================================================
   instagram.js — las cuentas de Instagram de cada persona
   ------------------------------------------------------------
   En la base van sin arroba y separadas por un espacio: hay quien
   usa dos. Al escribirlas vale todo: con arroba, con coma o el link
   al perfil.
   ============================================================ */

import { h } from './ui.js';

/** Las cuentas que hay en un texto, sin arroba. */
export function cuentasDe(texto) {
  const cuentas = (texto || '').toLowerCase().split(/[\s,]+/)
    .map(t => t.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//, '').replace(/^@/, '').replace(/[/?#].*$/, ''))
    .filter(t => /^[a-z0-9._]{1,30}$/.test(t));
  return [...new Set(cuentas)];
}

export const conArroba = texto => cuentasDe(texto).map(c => '@' + c).join(' ');

/** Un link al perfil por cada cuenta. */
export const linksInstagram = texto => cuentasDe(texto).map(c =>
  h('a.ig-link', { href: `https://www.instagram.com/${c}/`, target: '_blank', rel: 'noopener' }, '@' + c));
