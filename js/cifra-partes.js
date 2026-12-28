/* ============================================================
   cifra-partes.js — las partes de una cifra, y cómo se corrigen
   ------------------------------------------------------------
   Cuentas puras, sin pantalla ni base. Una cifra es una lista de
   partes; cada parte, una lista de renglones:

     { nombre, nota, lineas: [{ acordes: ['Am', 'D7'], abajo }] }

   `abajo` es que ese renglón empieza en una fila nueva porque
   alguien apretó Enter; los demás van uno al lado del otro.

   Un acorde puede decir cuántos compases dura: `Dm:2`, `G7:0.5`.

   Todas las correcciones devuelven partes nuevas: las de antes
   sirven para deshacer.
   ============================================================ */

/** `Dm:2` son el acorde y sus compases (null si no los dice). */
export function partirAcorde(texto) {
  const [acorde, compases] = texto.split(':');
  return { acorde, compases: Number(compases) || null };
}
export const conCompases = (acorde, compases) => (compases ? `${acorde}:${compases}` : acorde);

/** El minuto que dice la seña de una parte ("0:39, dos vueltas") y lo que queda sin él. */
export function minutoDe(nota) {
  const m = /\b(\d{1,2}):([0-5]\d)\b/.exec(nota || '');
  if (!m) return { nota: nota || '', minuto: '', segundos: null };
  const resto = nota.replace(m[0], '').split(',').map(t => t.trim()).filter(Boolean).join(', ');
  return { nota: resto, minuto: m[0], segundos: m[1] * 60 + Number(m[2]) };
}

/** Los compases del acorde cambiado se reparten entre los que lo reemplazan, si da justo en medios. */
export function repartirCompases(compases, nuevos) {
  const parte = compases / nuevos.length;
  return nuevos.map(a => conCompases(a, Number.isInteger(parte * 2) ? parte : null));
}

/** El valor que sigue: de a medio hasta dos, después de a uno. Menos de medio es sin dato. */
export function moverCompases(compases, sentido) {
  const n = compases || 0;
  const paso = n < 2 || (n === 2 && sentido < 0) ? 0.5 : 1;
  return Math.min(64, Math.max(0, n + sentido * paso)) || null;
}

/**
 * Las partes de una versión como las dejó la banda. Si nadie corrigió
 * nada son las de Cifra Club, con los nombres y señas de `cifra_guia`.
 */
export function partesDe({ partes, partes_banda: banda, cifra_guia: guia = [] }) {
  if (banda) return banda;
  const marcas = new Map(guia.map(g => [g.renglon, g]));
  const out = [];
  let renglon = 0;
  for (const p of partes) {
    p.lineas.forEach((acordes, i) => {
      const g = marcas.get(renglon++);
      if (i === 0 || g) out.push({ nombre: g?.nombre || (i === 0 ? p.nombre : ''), nota: g?.nota || '', lineas: [] });
      out.at(-1).lineas.push({ acordes, abajo: false });
    });
  }
  return out;
}

/**
 * Renglones iguales seguidos van una vez, con cuántos son y desde cuál.
 * El que se está corrigiendo (`aparte`) no se junta con los de al lado
 * aunque quede igual: el próximo cambio los tocaría a todos.
 */
export function juntarIguales(lineas, aparte) {
  const out = [];
  lineas.forEach((linea, desde) => {
    const ultima = out.at(-1);
    const corte = aparte && (desde === aparte.desde || desde === aparte.desde + aparte.veces);
    if (ultima && !corte && !linea.abajo && ultima.linea.acordes.join(' ') === linea.acordes.join(' ')) ultima.veces++;
    else out.push({ linea, desde, veces: 1 });
  });
  return out;
}

const conLineas = (partes, p, lineas) =>
  partes.map((x, i) => (i === p ? { ...x, lineas } : x)).filter(x => x.lineas.length);

/** Cambia cada una de las copias de un renglón que se ve como «×N». */
const enCadaCopia = (partes, { parte, desde, veces }, hacer) => conLineas(partes, parte,
  partes[parte].lineas.flatMap((l, i) => (i >= desde && i < desde + veces ? hacer(l) : [l])));

/**
 * Pone otros acordes en el lugar de uno; con la lista vacía, lo saca.
 * `donde` = { parte, desde, veces, acorde }.
 */
export function cambiarAcorde(partes, donde, nuevos) {
  return enCadaCopia(partes, donde, l => {
    const acordes = l.acordes.toSpliced(donde.acorde, 1, ...nuevos);
    return acordes.length ? [{ ...l, acordes }] : [];
  });
}

/** El Enter: ese acorde y los que siguen pasan a una fila nueva. */
export function pasarAbajo(partes, donde) {
  /* El primero de la parte ya está en su propia fila. */
  if (!donde.desde && !donde.acorde) return partes;
  return enCadaCopia(partes, donde, l => (donde.acorde === 0 ? [{ ...l, abajo: true }] : [
    { ...l, acordes: l.acordes.slice(0, donde.acorde) },
    { acordes: l.acordes.slice(donde.acorde), abajo: true },
  ]));
}

/** Al revés: el renglón vuelve con el de antes. */
export function subir(partes, { parte, desde }) {
  const { lineas } = partes[parte];
  if (!desde) return partes;
  const antes = lineas[desde - 1];
  return conLineas(partes, parte, lineas.toSpliced(desde - 1, 2,
    { ...antes, acordes: [...antes.acordes, ...lineas[desde].acordes] }));
}

/** Nombra la parte que empieza en ese renglón. Si está en el medio de otra, la corta ahí. */
export function nombrarParte(partes, parte, renglon, datos) {
  const p = partes[parte];
  const nuevas = renglon ? [{ ...p, lineas: p.lineas.slice(0, renglon) }, { ...datos, lineas: p.lineas.slice(renglon) }]
    : [{ ...p, ...datos }];
  return partes.toSpliced(parte, 1, ...nuevas);
}

/** Borra la división con la parte de antes. */
export function unirConAnterior(partes, parte) {
  const antes = partes[parte - 1];
  return partes.toSpliced(parte - 1, 2, { ...antes, lineas: [...antes.lineas, ...partes[parte].lineas] });
}
