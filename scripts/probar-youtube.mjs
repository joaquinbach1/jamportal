/* ============================================================
   probar-youtube.mjs — qué video se elige para cada tema
   ------------------------------------------------------------
   Sin red ni DOM:   node scripts/probar-youtube.mjs
   ============================================================ */

import { elegir, idDeLink } from '../js/youtube.js';

let ok = 0, mal = 0;
const eq = (a, b, m) => { if (a === b) { ok++; console.log('  ✓', m); }
                          else { mal++; console.log('  ✗', m, '→', a, '≠', b); } };

const v = (id, titulo, canal, segundos = 200) => ({ id, titulo, canal, segundos });
const tema = { titulo: 'Mil horas', artista: 'Los Abuelos de la Nada', duracionSec: 168 };

eq(elegir(tema, [v('k', 'KARAOKE Mil Horas - Los Abuelos de la Nada', 'Canta', 168),
                 v('b', 'Mil Horas', 'Los Abuelos De La Nada', 168)])?.id, 'b', 'saltea el karaoke');
eq(elegir(tema, [v('c', 'Mil Horas (cover)', 'Juan', 168),
                 v('b', 'Mil Horas', 'Los Abuelos De La Nada', 168)])?.id, 'b', 'saltea el cover');
eq(elegir(tema, [v('l', 'Mil Horas (En Vivo)', 'Los Abuelos De La Nada', 300),
                 v('b', 'Mil Horas', 'Los Abuelos De La Nada', 168)])?.id, 'b', 'prefiere el de estudio');
eq(elegir(tema, [v('l', 'Los Abuelos de la Nada - Mil Horas (En Vivo)', 'x', 190)])?.id, 'l', 'si solo hay vivo, el vivo');
eq(elegir(tema, [v('z', 'Costumbres argentinas', 'Los Abuelos De La Nada')]), null, 'otro tema del mismo artista no sirve');
eq(elegir({ titulo: 'Live and Let Die', artista: 'Wings' },
          [v('a', 'Live And Let Die', 'Wings'), v('b', 'Live and Let Die cover', 'Wings')])?.id, 'a', '"live" en el título no resta');
eq(elegir({ titulo: 'Canción', artista: 'X' }, [v('a', 'CANCION', 'X')])?.id, 'a', 'sin importar tildes');
eq(elegir(tema, []), null, 'sin candidatos');

const ID = '1To_Wz5RWi0';
eq(idDeLink(`https://www.youtube.com/watch?v=${ID}&t=3s`), ID, 'link largo');
eq(idDeLink(`https://youtu.be/${ID}?si=abc`), ID, 'link corto');
eq(idDeLink(`music.youtube.com/watch?v=${ID}`), ID, 'YouTube Music, sin https');
eq(idDeLink(`https://youtube.com/shorts/${ID}`), ID, 'short');
eq(idDeLink(`https://otro.com/watch?v=${ID}`), '', 'otro sitio');
eq(idDeLink('hola'), '', 'cualquier cosa');

console.log(`\n${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
