/* ============================================================
   api/youtube.js — buscar un tema en YouTube
   ------------------------------------------------------------
   YouTube no deja que lo consulten desde el navegador de otro sitio,
   así que la búsqueda pasa por acá. Usa el mismo buscador que la página
   de YouTube, sin clave: no es una API documentada, y si algún día la
   cambian esto devuelve error y hay que mirarlo.

   Devuelve los primeros candidatos y nada más. Cuál conviene lo decide
   js/youtube.js, que conoce el tema (título, artista, duración).

   Lo encontrado queda un mes en el caché de Vercel: la segunda vez que
   alguien pide el mismo tema no se vuelve a preguntar.
   ============================================================ */

const BUSCADOR = 'https://www.youtube.com/youtubei/v1/search?prettyPrint=false';
const SOLO_VIDEOS = 'EgIQAQ==';
const MAX = 10;

const texto = t => t?.simpleText || (t?.runs || []).map(r => r.text).join('') || '';

/** "1:02:03" → 3723. Los vivos no traen duración: null. */
function aSegundos(t) {
  if (!/^\d+(:\d+)+$/.test(t)) return null;
  return t.split(':').reduce((s, x) => s * 60 + Number(x), 0);
}

/** Los videos están en cualquier nivel del árbol: se los busca por nombre. */
function videosDe(nodo, out = []) {
  if (!nodo || typeof nodo !== 'object') return out;
  if (nodo.videoRenderer?.videoId) { out.push(nodo.videoRenderer); return out; }
  for (const x of Object.values(nodo)) videosDe(x, out);
  return out;
}

export default async function handler(req, res) {
  const q = String(req.query?.q || '').replace(/\s+/g, ' ').trim().slice(0, 150);
  res.setHeader('Cache-Control', 'no-store');
  if (!q) { res.status(400).json({ error: 'falta q' }); return; }

  try {
    const r = await fetch(BUSCADOR, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: '2.20261201.00.00', hl: 'es', gl: 'UY' } },
        query: q,
        params: SOLO_VIDEOS,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error('YouTube contestó ' + r.status);
    const datos = await r.json();
    if (!datos.contents) throw new Error('YouTube cambió la respuesta');

    const videos = videosDe(datos.contents).slice(0, MAX).map(v => ({
      id: v.videoId,
      titulo: texto(v.title),
      canal: texto(v.ownerText),
      segundos: aSegundos(texto(v.lengthText)),
    }));
    if (videos.length) res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=2592000');
    res.status(200).json({ videos });
  } catch (e) {
    console.error('api/youtube', e);
    res.status(502).json({ error: 'No se pudo buscar en YouTube' });
  }
}
