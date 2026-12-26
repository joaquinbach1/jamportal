/* ============================================================
   portadas.js — el flyer de cada jam
   ------------------------------------------------------------
   Salen de Portal Agenda. Se buscan por la fecha de la jam, no
   por su id: así una jam que se cree para una fecha que ya tiene
   flyer lo muestra sola. Para sumar uno, va el .jpg con la fecha
   de nombre en librito/flyers y otro más liviano en
   librito/flyers/chico, y la fecha en esta lista.
   ============================================================ */

import { h, modal, fechaLinda } from './ui.js';
import { mientrasCarga } from './esqueletos.js';

const FLYERS = new Set([
  '2024-11-30', '2024-12-22',
  '2025-01-08', '2025-01-15', '2025-01-22', '2025-01-29', '2025-02-07',
  '2025-03-14', '2025-05-03', '2025-06-07', '2025-07-26', '2025-08-15',
  '2025-09-12', '2025-10-04', '2025-11-29', '2025-12-17',
  '2026-01-28', '2026-02-11', '2026-02-25', '2026-05-16', '2026-07-25',
  '2026-08-15', '2026-09-05', '2026-10-10', '2026-10-30', '2026-11-21',
  '2026-12-19',
  '2027-01-13', '2027-01-27', '2027-02-10', '2027-02-20',
]);

/* Estas en la agenda no tienen flyer sino una foto. No están en el
   repo: van directo de Cloudinary, con el public_id que usa la agenda. */
const FOTOS = {
  '2024-11-06': 'agenda/Jam1',
  '2026-04-18': 'agenda/portaljam-18abril-square',
  '2026-06-06': 'agenda/portaljam-18abril-square',
};

/* La jam Serena está cargada sin fecha: fue el Portal Serena de enero. */
const POR_ID = { 'hist-jam-serena': 'PS_Ambos_Días' };

const cloudinary = (id, ancho) =>
  `https://res.cloudinary.com/dfsvhma8r/image/upload/f_auto,q_auto,c_limit,w_${ancho}/${encodeURI(id)}`;

/** { chica, grande } con las direcciones de la portada, o null si no hay. */
export function portadaDe(jam) {
  const fecha = jam.fecha || '';
  if (FLYERS.has(fecha)) {
    return { chica: `librito/flyers/chico/${fecha}.jpg`, grande: `librito/flyers/${fecha}.jpg` };
  }
  const id = POR_ID[jam.id] || FOTOS[fecha];
  return id ? { chica: cloudinary(id, 500), grande: cloudinary(id, 1200) } : null;
}

function verGrande(jam, portada) {
  modal({
    title: jam.nombre || 'Jam',
    body: mientrasCarga(h('img.portada-grande', { src: portada.grande, alt: `Flyer de ${jam.nombre || 'la jam'}` })),
  });
}

function conFoto(caja, img) {
  caja.append(img);
  return mientrasCarga(img, caja);
}

/** La portada arriba de la tarjeta. Sin flyer va la fecha en grande, para
    que la grilla no quede despareja. */
export function portadaTarjeta(jam) {
  const p = portadaDe(jam);
  return p
    ? conFoto(h('div.jc-portada'), h('img', { alt: '', loading: 'lazy', src: p.chica }))
    : h('div.jc-portada.sin', {}, jam.fecha ? fechaLinda(jam.fecha) : 'Portal Jam');
}

/** La miniatura del detalle: al tocarla se ve entera. null si no hay. */
export function portadaMini(jam) {
  const p = portadaDe(jam);
  return p && conFoto(h('button.portada-mini', { title: 'Ver el flyer', onclick: () => verGrande(jam, p) }),
    h('img', { src: p.chica, alt: 'Flyer de la jam' }));
}
