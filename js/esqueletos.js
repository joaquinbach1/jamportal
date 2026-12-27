/* ============================================================
   esqueletos.js — lo que se ve mientras algo está cargando
   ------------------------------------------------------------
   Siluetas grises con la forma de lo que viene, para que la
   pantalla no quede vacía ni pegue un salto cuando llega. El
   brillo y la demora en aparecer están en styles.css (`.esq`).
   ============================================================ */

import { h } from './ui.js';

const barra = (ancho, alto = 12) => h('i.esq', { style: { width: ancho, height: alto + 'px' } });
const repetir = (n, como) => Array.from({ length: n }, (_, i) => como(i));

/** La caja que avisa qué se espera a quien usa lector de pantalla. */
const espera = (que, ...hijos) => h('div.esq-espera', { role: 'status', 'aria-label': `Cargando ${que}…` }, ...hijos);

const titulo = () => h('div.esq-titulo', {}, barra('180px', 28), barra('min(280px, 70%)'));

const jams = () => [titulo(), h('div.jam-grid', {}, repetir(6, () => h('div.jam-card.esq-tarjeta', {},
  h('div.jc-portada.esq'),
  h('div.jc-cuerpo', {}, barra('75%', 16), barra('55%'), barra('85%')))))];

const grillaClips = () => h('div.clips-grid', {}, repetir(10, () => h('div.clip-caja', {},
  h('div.clip-foto.esq'), barra('70%'), barra('50%', 10))));

const grillaCantantes = () => h('div.cantantes', {}, repetir(12, () => h('div.cantante-tarjeta', {},
  h('div.cantante-foto.esq'), barra('60%', 15), barra('40%', 10))));

const filas = n => repetir(n, i => h('div.esq-fila', {}, h('i.esq.esq-foto'), barra(`${[52, 38, 60, 44][i % 4]}%`, 14)));

/** Lo que va en la pantalla entera hasta que contesta la base. */
export function esqueletoDePantalla(ruta) {
  if (ruta === '/jams') return espera('las jams', jams());
  if (ruta === '/clips/cantantes') return espera('los cantantes', titulo(), grillaCantantes());
  if (/^\/((jams\/.+\/)?clips$|clips\/)/.test(ruta) || ruta.startsWith('/c/')) return espera('los clips', titulo(), grillaClips());
  return espera('la pantalla', titulo(), filas(9));
}

export const esqueletoClips = () => espera('los clips', grillaClips());
export const esqueletoCantantes = () => espera('los cantantes', grillaCantantes());
export const esqueletoRedes = () => espera('los clips para votar', titulo(),
  h('div.redes-grid', {}, repetir(4, () => h('div.redes-telefono', {}, h('div.redes-hueco.esq')))));
export const esqueletoFilas = (que, n = 4) => espera(que, filas(n));

export const esqueletoCifra = () => espera('los acordes', filas(6));

export const esqueletoLetra = () => espera('la letra',
  repetir(3, () => h('div.esq-estrofa', {}, ['64%', '82%', '58%', '74%'].map(a => barra(a, 16)))));

/**
 * Le pone el brillo a una foto, o a la caja donde va, hasta que baja.
 * Si no baja, se saca igual: queda el fondo liso de siempre.
 */
export function mientrasCarga(que, caja = que) {
  caja.classList.add('esq');
  const listo = () => caja.classList.remove('esq');
  que.addEventListener('load', listo, { once: true });
  que.addEventListener('error', listo, { once: true });
  if (que.tagName === 'IMG' && que.complete && que.src) listo();
  return caja;
}

/** El póster de un video no avisa cuando llega: se pide la misma foto, que
    queda en la memoria del navegador, y esa sí avisa. */
export function mientrasCargaPoster(url, caja) {
  if (url) mientrasCarga(h('img', { src: url }), caja);
  return caja;
}
