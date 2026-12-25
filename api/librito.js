/* ============================================================
   api/librito.js — la tarjeta del librito, para cuando se pega en un chat
   ------------------------------------------------------------
   Lo mismo que api/jam.js: el robot de WhatsApp no ejecuta JavaScript y
   el hash nunca le llega, así que el link que se comparte es `/librito`.
   Esta función devuelve las etiquetas Open Graph y manda a la persona a
   `/#/librito`.

   Las imágenes están en Cloudinary, como las demás del librito: la tapa
   del libro sobre la alfombra, y en las fiestas sobre el buzo navideño.
   ============================================================ */

import { esNavidad } from '../js/librito/navidad.js';

const FOTOS = 'https://res.cloudinary.com/dfsvhma8r/image/upload';
const TAPA = `${FOTOS}/v1798170891/portal/librito/tarjeta.jpg`;
const TAPA_FIESTAS = `${FOTOS}/v1798170892/portal/librito/tarjeta-fiestas.jpg`;

const TITULO = 'La Portal Jam Band';
const DESCRIPCION = 'El álbum de las jams de Portal: prosas de Federico Stange, fotos, flyers y reels.';

const pagina = (url, imagen) => `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITULO}</title>
<meta name="description" content="${DESCRIPCION}">

<meta property="og:type" content="website">
<meta property="og:site_name" content="JAM PORTAL">
<meta property="og:locale" content="es_UY">
<meta property="og:title" content="${TITULO}">
<meta property="og:description" content="${DESCRIPCION}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${imagen}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="La tapa del libro La Portal Jam Band">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${TITULO}">
<meta name="twitter:description" content="${DESCRIPCION}">
<meta name="twitter:image" content="${imagen}">

<meta name="robots" content="noindex, nofollow">
<link rel="canonical" href="${url}">
<!-- Si viene con otra ruta en el hash, se la respeta: la dirección queda en
     /librito mientras se mira el libro. -->
<script>location.replace('/' + (location.hash || '#/librito'));</script>
</head>
<body style="font-family:system-ui;background:#0a0a0e;color:#e9e9f2;padding:40px;text-align:center">
  <p>${TITULO}</p>
  <p><a href="/#/librito" style="color:#ffc94d">Abrir el libro</a></p>
</body>
</html>`;

export default function handler(req, res) {
  /* El dominio no sale del pedido, que se puede inventar: es uno solo. */
  const url = 'https://jamportal.vercel.app/librito';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
  res.status(200).send(pagina(url, esNavidad() ? TAPA_FIESTAS : TAPA));
}
