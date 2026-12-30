/* ============================================================
   api/_parametros.js — lo que manda el modelo, contra lo pedido
   ------------------------------------------------------------
   ChatGPT recibe el esquema de cada herramienta, pero nadie garantiza
   que lo respete, y con esto se escribe en la base. Entiende solo la
   parte de JSON Schema que usan _consultas.js y _cambios.js.
   ============================================================ */

const TIPO = {
  string: v => typeof v === 'string', boolean: v => typeof v === 'boolean',
  integer: Number.isInteger, array: Array.isArray,
  object: v => !!v && typeof v === 'object' && !Array.isArray(v),
};

/** Qué está mal, en una frase. '' si está bien. */
export function problemaDe(v, e, donde = 'el pedido') {
  if (!TIPO[e.type](v)) return `${donde} tiene que ser de tipo ${e.type}`;
  if (e.enum && !e.enum.includes(v)) return `${donde} tiene que ser uno de estos: ${e.enum.join(', ')}`;
  if (v < e.minimum || v > e.maximum) return `${donde} está fuera de rango`;
  if (typeof v === 'string' && v.length > 2000) return `${donde} es demasiado largo`;
  if (e.type === 'array') {
    if (v.length < e.minItems) return `${donde} está vacío`;
    if (v.length > (e.maxItems ?? 30)) return `${donde} tiene demasiadas cosas`;
    return v.map((x, i) => problemaDe(x, e.items, `${donde}[${i}]`)).find(Boolean) || '';
  }
  if (e.type === 'object') {
    const falta = (e.required || []).find(k => v[k] === undefined);
    if (falta) return `falta ${falta}`;
    const sobra = Object.keys(v).find(k => !Object.hasOwn(e.properties, k));
    if (sobra) return `no se conoce ${sobra}`;
    return Object.keys(v).map(k => problemaDe(v[k], e.properties[k], k)).find(Boolean) || '';
  }
  return '';
}
