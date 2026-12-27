/* ============================================================
   traer-cifras.js — los acordes de Cifra Club, por versión
   ------------------------------------------------------------
   Cifra Club no contesta desde un servidor: esto se pega en la
   consola del navegador, parado en www.cifraclub.com. No hace
   falta entrar con una cuenta.

   Completar TEMAS con el id del tema en jamportal y su cifraUrl.
   Al terminar baja cifras.json, que se carga con
   scripts/subir-cifras.py.

   Se trae el nombre de cada parte y sus acordes. La letra no.
   Las versiones que la gente guarda para sí no tienen dirección
   propia —la página muestra la principal—, así que no van.
   ============================================================ */
(async () => {
  const TEMAS = {
    'los-abuelos-de-la-nada--mil-horas': 'https://www.cifraclub.com/los-abuelos-de-la-nada/mil-horas/',
  };

  const PARTES = {
    'Intro': 'Intro', 'First Part': 'Primera parte', 'Second Part': 'Segunda parte', 'Third Part': 'Tercera parte',
    'Pre-Chorus': 'Pre estribillo', 'Chorus': 'Estribillo', 'Final Chorous': 'Estribillo final', 'Final Chorus': 'Estribillo final',
    'Bridge': 'Puente', 'Solo': 'Solo', 'Interlude': 'Interludio', 'Ending': 'Final',
  };
  const ACORDE = /^[A-G][#b]?[^\s]*$/;
  const separar = t => t.trim().split(/\s+|-(?=[A-G])/).filter(Boolean);
  const pausa = ms => new Promise(r => setTimeout(r, ms));

  function partes(doc) {
    const pre = doc.querySelector('pre');
    if (!pre) return [];
    const out = [{ nombre: '', lineas: [] }];
    let linea = [];
    const cortar = () => { if (linea.length) out.at(-1).lineas.push(linea); linea = []; };
    const nodos = doc.createTreeWalker(pre, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n; (n = nodos.nextNode());) {
      if (n.nodeType === 1) {
        if (n.tagName === 'DIV') cortar();
        if (n.tagName === 'B' && n.dataset.chordName) linea.push(...separar(n.dataset.chordName));
        continue;
      }
      if (n.parentNode.closest('b')) continue;
      n.data.split('\n').forEach((t, i) => {
        if (i) cortar();
        for (const [, rotulo] of t.matchAll(/\[([^\]]{2,32})\]/g)) {
          cortar();
          const trozos = separar(rotulo);
          /* A veces lo que va entre corchetes son acordes y no un nombre. */
          if (!PARTES[rotulo.trim()] && trozos.every(x => ACORDE.test(x) && x.length < 6)) out.at(-1).lineas.push(trozos);
          else out.push({ nombre: PARTES[rotulo.trim()] || rotulo.trim(), lineas: [] });
        }
      });
    }
    cortar();
    return out.filter(p => p.lineas.length);
  }

  const dato = (doc, cual) => ([...doc.querySelectorAll('li')].map(e => e.textContent.trim())
    .find(t => cual.test(t) && t.length < 60) || '').replace(cual, '').trim();

  const filas = [];
  for (const [song_id, url] of Object.entries(TEMAS)) {
    const [artista, tema] = new URL(url).pathname.split('/').filter(Boolean);
    const lista = await (await fetch(`https://api.cifraclub.com.br/v4/artists/${artista}/songs/${tema}/versions/`,
      { credentials: 'include' })).json();
    let orden = 0;
    for (const v of lista.filter(x => x.label && x.instrument?.slug !== 'lyrics')) {
      const dir = `https://www.cifraclub.com/${artista}/${tema}/` + (v.label.slug === 'principal' ? '' : `${v.label.slug}.html`);
      const doc = new DOMParser().parseFromString(await (await fetch(dir)).text(), 'text/html');
      const p = partes(doc);
      if (!p.length) { console.warn('Sin acordes:', dir); continue; }
      filas.push({
        song_id, version: v.label.slug, orden: orden++, nombre: v.label.name.replace(/-/g, ' '), url: dir,
        tono: dato(doc, /^(Key|Tono|Tom)/), capo: parseInt(dato(doc, /^Capo/), 10) || 0, partes: p,
      });
      await pausa(400);
    }
  }
  console.log(`${filas.length} versiones de ${Object.keys(TEMAS).length} temas`);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(filas, null, 1)], { type: 'application/json' }));
  a.download = 'cifras.json';
  a.click();
})();
