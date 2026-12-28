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

/* ---------- qué acorde suena en cada momento ---------- */

const mediana = xs => xs.toSorted((a, b) => a - b)[xs.length >> 1];
/* Los minutos vienen sin decimales: "0:39" es entre 39 y 40. */
const REDONDEO = 0.5;
const CERCA = 0.75;

/**
 * Cuándo arranca cada parte, en segundos con decimales, y cuánto dura un
 * compás. Si el tempo es parejo las partes caen en una recta (compases contra
 * segundos): la que pasa por más partes las afina a todas. La que queda lejos
 * —un corte, un compás de más— se queda con su minuto.
 */
function arranques(partes) {
  const sabe = partes.map(p => ({
    s: minutoDe(p.nota).segundos,
    n: p.lineas.flatMap(l => l.acordes).reduce((t, a) => t + (partirAcorde(a).compases ?? NaN), 0),
  }));
  const duran = sabe.flatMap((x, i) => {
    const fin = sabe[i + 1]?.s;
    return x.n && x.s !== null && fin > x.s ? [(fin - x.s) / x.n] : [];
  });
  if (!duran.length) return { compas: null, inicios: sabe.map(x => x.s) };

  const cerca = mediana(duran);
  /* Una parte sin compases ocupa los que entran hasta la que sigue. */
  let hasta = 0;
  const puntos = sabe.map((x, i) => {
    const x0 = hasta;
    const fin = sabe[i + 1]?.s;
    hasta += x.n || (x.s !== null && fin ? Math.round((fin - x.s) / cerca) : 0);
    return { x: x0, y: x.s === null ? null : x.s + REDONDEO };
  });
  const con = puntos.filter(p => p.y !== null);
  let mejor = { van: [], error: Infinity, compas: cerca };
  for (let c = cerca * 0.95; c <= cerca * 1.05; c += cerca * 0.0005) {
    for (const o of con) {
      const van = con.filter(p => Math.abs(p.y - o.y - (p.x - o.x) * c) < CERCA);
      const error = van.reduce((t, p) => t + (p.y - o.y - (p.x - o.x) * c) ** 2, 0);
      if (van.length > mejor.van.length || (van.length === mejor.van.length && error < mejor.error)) mejor = { van, error, compas: c };
    }
  }
  if (mejor.van.length < 3) return { compas: cerca, inicios: puntos.map(p => p.y) };
  const { van } = mejor;
  const mx = van.reduce((t, p) => t + p.x, 0) / van.length;
  const my = van.reduce((t, p) => t + p.y, 0) / van.length;
  const compas = van.reduce((t, p) => t + (p.x - mx) * (p.y - my), 0) / van.reduce((t, p) => t + (p.x - mx) ** 2, 0);
  return { compas, inicios: puntos.map(p => (van.includes(p) ? my + (p.x - mx) * compas : p.y)) };
}

/**
 * Los acordes en orden, con el segundo en que entra cada uno:
 * [{ parte, renglon, acorde, s }]. Donde faltan compases va la parte sola,
 * con `acorde` en null. Vacío si las partes no tienen minuto.
 */
export function lineaDeTiempo(partes) {
  const { compas, inicios } = arranques(partes);
  let ritmo = compas;             // la última parte sigue al tempo de la anterior
  return partes.flatMap((p, parte) => {
    if (inicios[parte] === null) return [];
    const todos = p.lineas.flatMap((l, renglon) => l.acordes.map((a, acorde) => ({ renglon, acorde, n: partirAcorde(a).compases })));
    if (!compas || todos.some(t => !t.n)) return [{ parte, renglon: 0, acorde: null, s: inicios[parte] }];
    const sigue = inicios[parte + 1] ?? Infinity;
    /* Los que tocan sin metrónomo no van parejo: la parte se estira hasta
       donde entra la que sigue, si la diferencia es de tempo y no de un corte. */
    const propio = (sigue - inicios[parte]) / todos.reduce((t, a) => t + a.n, 0);
    if (Math.abs(propio / compas - 1) < 0.12) ritmo = propio;
    else if (sigue !== Infinity) ritmo = compas;
    let s = inicios[parte];
    return todos.map(({ renglon, acorde, n }) => {
      const uno = { parte, renglon, acorde, s };
      s += n * ritmo;
      return uno;
    }).filter(u => u.s < sigue - 0.05);
  });
}

/** El que está sonando en ese segundo, o null si todavía no arrancó. */
export const queSuena = (linea, segundo) => linea.findLast(x => x.s <= segundo) || null;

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

/**
 * Suma acordes sin sacar ninguno: quedan desde el lugar `donde.acorde`. Con
 * `desde` después del último renglón, van en uno nuevo al final de la parte.
 */
export function agregarAcordes(partes, donde, nuevos) {
  const { lineas } = partes[donde.parte];
  if (!nuevos.length) return partes;
  if (donde.desde >= lineas.length) return conLineas(partes, donde.parte, [...lineas, { acordes: nuevos }]);
  return enCadaCopia(partes, donde, l => [{ ...l, acordes: l.acordes.toSpliced(donde.acorde, 0, ...nuevos) }]);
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
