/* ============================================================
   librito.js — de dónde salen las prosas, las fotos y los flyers
   ------------------------------------------------------------
   Es la única parte del portal que se lee sin cuenta: Matias la
   quiso abierta. Por eso no pasa por la base, son archivos sueltos
   en librito/. Para corregir un texto se edita librito.json.
   ============================================================ */

let contenido = null;            // el librito.json, ya leído
let leyendo = null;              // o la promesa, mientras llega

/* Los reels no están en el repo: van con su dirección de Cloudinary. */
export const urlDeFoto = archivo => (archivo.startsWith('https:') ? archivo : `librito/${archivo}`);

/** El librito si ya se leyó, para dibujar sin esperar. */
export const libritoLeido = () => contenido;

export function leerLibrito() {
  if (!leyendo) {
    leyendo = fetch(urlDeFoto('librito.json')).then(r => {
      if (!r.ok) throw new Error(`No pude bajar el librito (${r.status})`);
      return r.json();
    }).then(lib => (contenido = lib));
    leyendo.catch(() => { leyendo = null; });  // si falló, la próxima se reintenta
  }
  return leyendo;
}
