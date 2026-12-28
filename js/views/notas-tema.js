/* ============================================================
   views/notas-tema.js — las tres notas de un tema, en los acordes
   ------------------------------------------------------------
   La de todos (en el ítem del setlist), la tuya (js/notas.js, que
   solo ve su dueño) y el patch de teclado (del tema). Son las mismas
   que se escriben en la jam: acá se leen y se corrigen tocándolas.

   Las dos primeras son de una jam. Se usa la de donde se vino y, si
   se entró por el catálogo, la próxima que lo tenga (o la última).
   ============================================================ */

import { store } from '../store.js';
import { h, clear, poner, toast } from '../ui.js';
import { notaDe, ponerNota } from '../notas.js';
import { yaPaso } from './jams.js';

const itemDe = (jam, songId) => (jam?.items || [])
  .flatMap(it => (it.tipo === 'medley' ? it.songs || [] : [it]))
  .find(it => it.songId === songId);

function jamDelTema(songId, jamId) {
  const elegida = store.jam(jamId);
  if (itemDe(elegida, songId)) return elegida;
  const con = store.jams.filter(j => itemDe(j, songId))
    .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  return con.find(j => j.fecha && !j.historica && !yaPaso(j)) || con.at(-1);
}

export function notasDelTema(song, jamId) {
  const jam = jamDelTema(song.id, jamId);
  const patches = () => (store.song(song.id)?.patches || []).filter(Boolean).join(', ');

  return h('div.cf-notas', { role: 'group', 'aria-label': 'Notas del tema' },
    jam ? nota({
      titulo: '📣 Para todos', detalle: jam.nombre, vacia: 'Corte al final, entra el saxo…',
      leer: () => itemDe(store.jam(jam.id), song.id)?.notas || '',
      /* Las jams viejas están cerradas con candado: se abre en la jam. */
      escribir: jam.historica || jam.cerrada ? null : texto => {
        /* El ítem se busca recién ahora: en el medio pudo entrar una sincronización. */
        const it = itemDe(store.jam(jam.id), song.id);
        if (!it) { toast('El tema ya no está en esa jam', 'err'); return; }
        it.notas = texto;
        store.commit();
      },
    }) : null,
    jam ? nota({
      titulo: '🔒 Solo para vos', detalle: jam.nombre, vacia: 'Entro en el segundo…',
      leer: () => notaDe(jam.id, song.id),
      escribir: texto => ponerNota(jam.id, song.id, texto),
    }) : null,
    nota({
      titulo: '🎹 Patch', detalle: 'en todas las jams', vacia: 'a13, g52…',
      leer: patches,
      escribir: texto => store.updateSong(song.id, { patches: texto.split(/[,\n]/).map(s => s.trim()).filter(Boolean) }),
    }));
}

/** Una nota que se lee grande y se escribe tocándola. Se guarda al salir del campo. */
function nota({ titulo, detalle, vacia, leer, escribir }) {
  const lugar = h('div', {});

  function mostrar() {
    const texto = leer();
    poner(clear(lugar), escribir
      ? h('button.cf-nota-txt' + (texto ? '' : '.vacia'), { title: 'Tocá para escribir', onclick: editar }, texto || '＋ Agregar')
      : h('div.cf-nota-txt' + (texto ? '' : '.vacia'), {}, texto || 'Sin nota'));
  }

  function editar() {
    const antes = leer();
    let cancelado = false;
    const campo = h('textarea', {
      value: antes, placeholder: vacia, rows: 3, 'aria-label': titulo,
      onkeydown: e => { if (e.key === 'Escape') { cancelado = true; campo.blur(); } },
      onblur: () => {
        const texto = campo.value.trim();
        if (!cancelado && texto !== antes) escribir(texto);
        mostrar();
      },
    });
    poner(clear(lugar), campo);
    campo.focus();
  }

  mostrar();
  return h('section', {}, h('div.nota-cab', {}, h('b', {}, titulo), h('span.dim', {}, detalle)), lugar);
}
