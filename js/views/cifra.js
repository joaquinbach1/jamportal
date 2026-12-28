/* ============================================================
   views/cifra.js — los acordes de un tema (#/cifra/:id)
   ------------------------------------------------------------
   Todas las versiones que hay en Cifra Club, para elegir, con los
   acordes de cada parte y cómo se ponen en piano o en guitarra. Se
   puede transportar. Todo lo elegido queda guardado en este aparato.

   Con capo, en piano se escribe lo que suena y en guitarra lo que
   se pisa: el mismo tema dice A para uno y G para el otro.

   Arriba van las notas del tema y, detrás de «Estructura», el mapa con
   sus partes. La banda le pone nombre a cada parte y
   una seña corta ("entra la batería"), y corrige los acordes tocándolos.
   Lo ven todos. Se escribe en el tono que se está mirando y se guarda en
   el de la versión, así después se transporta como los demás.

   La letra no está: se lee en Cifra Club, con el botón de arriba.
   ============================================================ */

import { store } from '../store.js';
import { h, clear, poner, frag, modal, field, input, toast, confirmar } from '../ui.js';
import { traerCifras, guardarPartes, elegirCifra } from '../cifra.js';
import {
  partesDe, juntarIguales, cambiarAcorde, agregarAcordes, pasarAbajo, subir, nombrarParte, unirConAnterior,
  partirAcorde, conCompases, repartirCompases, moverCompases, minutoDe, lineaDeTiempo, queSuena,
} from '../cifra-partes.js';
import { transportar, transportarTono, llevaBemoles, posicion, teclas, normalizar, sugerir } from '../acordes.js';
import { esqueletoCifra } from '../esqueletos.js';
import { notasDelTema } from './notas-tema.js';
import { botonVideo, tocarDesde, usarGrabacion, segundoDelVideo } from './video-tema.js';

const CLAVE = 'jamportal.cifra.';
const CLAVE_TAM = 'jamportal.cifra.tam';
const CLAVE_EN = 'jamportal.cifra.en';
const NOMBRES = ['Intro', 'Estrofa', 'Pre estribillo', 'Estribillo', 'Puente', 'Solo', 'Final'];
const DIBUJOS = {
  piano:    { nombre: 'Piano',    hacer: a => { const t = teclas(a); return t && teclado(t); } },
  guitarra: { nombre: 'Guitarra', hacer: a => { const t = posicion(a); return t && diagrama(t); } },
};
/* Las que se bajaron de Cifra Club y la que se sacó escuchando la grabación. */
const ORIGENES = [
  { nombre: '🎧 De la grabación', es: v => v.version === 'del-audio' },
  { nombre: '📄 De Cifra Club', es: v => v.version !== 'del-audio' },
];
/* Bajar 8 y subir 4 caen en la misma nota: se dice siempre lo más corto, de −5 a +6. */
const porElLadoCorto = n => ((n % 12) + 17) % 12 - 5;
/* El acorde se marca un poco antes de que suene: hay que leerlo y llegar a tocarlo. */
const ADELANTO = 0.3;
const TAM_MIN = 0.8, TAM_MAX = 2.2;

/** 0.5 es «½» y 1.5 es «1½». */
const escribirCompases = n => (Math.floor(n) || '') + (n % 1 ? '½' : '');
const decirCompases = n => (n === 0.5 ? 'medio compás' : `${escribirCompases(n)} ${n > 1 ? 'compases' : 'compás'}`);

const leerElegido = id => { try { return JSON.parse(localStorage.getItem(CLAVE + id)) || {}; } catch { return {}; } };

export function vistaCifra(songId, jamId) {
  const song = store.song(songId);
  if (!song) {
    return h('div.empty', {}, h('b', {}, 'Ese tema no existe'),
      h('a.btn.sm', { href: '#/songs', style: { marginTop: '12px' } }, 'Ver las canciones'));
  }

  const cuerpo = h('div', {}, esqueletoCifra());
  traerCifras(songId).then(versiones => pintar(cuerpo, song, versiones)).catch(e => {
    console.error(e);
    poner(clear(cuerpo), vacio(song, 'No pude traer los acordes', 'Fijate la conexión y probá de nuevo.'));
  });

  return frag(
    h('div.page-head', {}, h('div', {},
      h('div.titulo-jam', {},
        h('button.btn.sm.ghost', { onclick: volver }, '← Volver'),
        h('h1', {}, song.titulo)),
      h('p.sub', {}, song.artista || ''))),
    notasDelTema(song, jamId),
    cuerpo,
    botonVideo(song));
}

/** Atrás es de donde se vino: la jam, el catálogo. Con el link directo no hay. */
function volver() {
  if (history.length > 1) history.back(); else location.hash = '#/songs';
}

const vacio = (song, titulo, detalle) => h('div.empty', {}, h('b', {}, titulo), h('p', {}, detalle),
  song.cifraUrl ? h('a.btn.sm', { href: song.cifraUrl, target: '_blank', rel: 'noopener' }, 'Abrir en Cifra Club ↗') : null);

function pintar(cuerpo, song, versiones) {
  if (!versiones.length) {
    poner(clear(cuerpo), vacio(song, 'Todavía no están los acordes de este tema', 'Por ahora se ven en Cifra Club.'));
    return;
  }
  usarGrabacion(song.id, versiones.map(v => v.partes[0]?.video).find(Boolean));

  /* Manda lo que quedó en la cuenta; lo del aparato es de antes, o de cuando no se pudo guardar. */
  const enCuenta = versiones.find(v => v.cifra_elegida?.length);
  const elegido = enCuenta ? { version: enCuenta.version, semitonos: enCuenta.cifra_elegida[0].semitonos } : leerElegido(song.id);
  let version = versiones.find(v => v.version === elegido.version) || versiones[0];
  let semitonos = version.version === elegido.version ? porElLadoCorto(elegido.semitonos || 0) : 0;
  let tam = parseFloat(localStorage.getItem(CLAVE_TAM)) || 1;

  let en = localStorage.getItem(CLAVE_EN) === 'guitarra' ? 'guitarra' : 'piano';

  let conTranspose = false;       // el piano hace el cambio de tono: se ven los acordes sin mover
  let verEstructura = false;      // el mapa arranca cerrado
  let marcando = false;           // tocando renglones para decir dónde empieza una parte
  let editando = null;            // el acorde abierto: { parte, desde, veces, acorde }
  let anteriores = [];            // para deshacer, lo de esta visita

  const cambiar = hacer => () => {
    hacer();
    localStorage.setItem(CLAVE + song.id, JSON.stringify({ version: version.version, semitonos }));
    elegirCifra(version, semitonos);
    dibujar();
  };
  const mover = n => cambiar(() => { semitonos = porElLadoCorto(semitonos + n); conTranspose = false; editando = null; });
  const agrandar = n => () => {
    tam = Math.min(TAM_MAX, Math.max(TAM_MIN, tam + n));
    localStorage.setItem(CLAVE_TAM, String(tam));
    dibujar();
  };

  const ponerEn = cual => () => { en = cual; conTranspose = false; editando = null; localStorage.setItem(CLAVE_EN, en); dibujar(); };

  /* Lo que suena se marca sobre lo dibujado: redibujar diez veces por
     segundo cerraría el editor y perdería el lugar. */
  let linea = [];                 // cuándo entra cada acorde
  let enPantalla = new Map();     // "parte:renglón:acorde" → su botón; "parte" → su título
  let sonando = null, marcado = null;
  let tocoLaPagina = 0;
  const marcar = nodo => {
    if (nodo === marcado) return;
    marcado?.classList.remove('suena');
    nodo?.classList.add('suena');
    marcado = nodo;
  };
  function seguirElVideo() {
    const segundo = segundoDelVideo(song);
    const suena = segundo === null ? null : queSuena(linea, segundo + ADELANTO);
    const nodo = suena && (enPantalla.get(`${suena.parte}:${suena.renglon}:${suena.acorde}`) || enPantalla.get(String(suena.parte)));
    marcar(nodo || null);
    if (suena === sonando) return;
    sonando = suena;
    /* Acompaña la lectura, salvo que se esté moviendo la página o corrigiendo. */
    if (!nodo || editando || marcando || Date.now() - tocoLaPagina < 4000) return;
    const { top, bottom } = nodo.getBoundingClientRect();
    const tapado = cuerpo.querySelector('.cf-fija').getBoundingClientRect().bottom;
    if (top < tapado + 20 || bottom > innerHeight * 0.65) nodo.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  const reloj = setInterval(() => {
    if (!cuerpo.isConnected) {
      clearInterval(reloj);
      for (const e of ['wheel', 'touchmove']) removeEventListener(e, anotarToque);
      return;
    }
    seguirElVideo();
  }, 100);
  const anotarToque = () => { tocoLaPagina = Date.now(); };
  for (const e of ['wheel', 'touchmove']) addEventListener(e, anotarToque, { passive: true });

  /** Guarda y redibuja, con el editor abierto en `sigue` si viene. Devuelve si se pudo. */
  async function corregir(partes, { deshaciendo = false, sigue = null } = {}) {
    const antes = version.partes_banda || null;
    const cual = version;
    try {
      await guardarPartes(cual, partes);
      if (!deshaciendo) anteriores.push(antes);
    } catch (e) {
      if (!e.conflicto) { console.error(e); toast('No se pudo guardar', 'err'); return false; }
      anteriores = [];
      sigue = null;
      toast('Otra persona corrigió esta versión recién: ya la ves con sus cambios', 'err');
    }
    if (cual === version) { editando = sigue; dibujar(); }
    return true;
  }
  const deshacer = async () => {
    if (await corregir(anteriores.at(-1), { deshaciendo: true })) anteriores.pop();
    dibujar();
  };
  const alOriginal = async () => {
    if (await confirmar('Se sacan los cambios de acordes, nombres y notas que hizo la banda en esta versión.',
      { titulo: 'Volver a la versión original' })) corregir(version.cifra_guia?.length ? partesDe({ partes: version.partes }) : null);
  };

  function dibujar() {
    /* Sin esto la página queda corta un instante y se pierde el lugar. */
    cuerpo.style.minHeight = cuerpo.offsetHeight + 'px';
    const hojaAntes = cuerpo.querySelector('.cf-hoja')?.getBoundingClientRect().top;
    const tono = transportarTono(version.tono, semitonos);
    const bemoles = llevaBemoles(conTranspose ? version.tono : tono);
    const corrido = (conTranspose ? 0 : semitonos) + (en === 'piano' ? version.capo : 0);
    const ver = a => transportar(partirAcorde(a).acorde, corrido, bemoles);
    const dura = a => {
      const { compases } = partirAcorde(a);
      return compases ? h('i.cf-dura', { title: decirCompases(compases) }, escribirCompases(compases)) : null;
    };
    const partes = partesDe(version);
    const conDuracion = partes.some(p => p.lineas.some(l => l.acordes.some(a => partirAcorde(a).compases)));
    const usados = [...new Set(partes.flatMap(p => p.lineas.flatMap(l => l.acordes.map(ver))))];
    linea = lineaDeTiempo(partes);
    enPantalla = new Map();
    const rotulo = (p, i) => p.nombre || `Parte ${i + 1}`;

    /* El lugar vacío y el editor de un acorde que todavía no está. */
    const hueco = () => h('span.cf-acorde.on', {}, '?');
    const editorDeNuevo = donde => editorDeAcorde({
      nuevo: true, valor: '', usados: donde.usados, compases: conDuracion ? 1 : null, veces: donde.veces,
      cerrar: () => { editando = null; dibujar(); },
      guardar: (nuevos, { compases, cerrar } = {}) => {
        if (!nuevos?.length) { editando = null; dibujar(); return true; }
        const quedan = agregarAcordes(partes, donde,
          nuevos.map(a => conCompases(transportar(a, -corrido, llevaBemoles(version.tono)), compases)));
        return corregir(quedan, { sigue: cerrar ? null : { ...donde, nuevo: false, acorde: donde.acorde + nuevos.length - 1 } });
      },
    });
    const agregarAlFinal = (p, i) => {
      const donde = { parte: i, desde: p.lineas.length, veces: 1, acorde: 0, usados, nuevo: true };
      if (editando?.nuevo && editando.parte === i && editando.desde === donde.desde) {
        return [h('div.cf-linea', {}, hueco()), editorDeNuevo(editando)];
      }
      return h('button.cf-linea.cf-sumar', {
        title: `Agregar un acorde al final de «${rotulo(p, i)}»`, onclick: () => { editando = donde; dibujar(); },
      }, '+');
    };

    const renglon = (p, i, { linea, desde, veces }) => {
      const abierto = editando && editando.parte === i && editando.desde === desde ? editando : null;
      const { compases } = partirAcorde(linea.acordes[abierto?.acorde] || '');
      return [
        linea.abajo ? h('i.cf-salto') : null,
        marcando
          ? h('button.cf-linea', { title: 'Acá empieza una parte', onclick: () => {
              marcando = false; dibujar();
              dialogoParte(partes, i, desde, corregir);
            } }, linea.acordes.map(a => h('b', {}, ver(a), dura(a))))
          : h('div.cf-linea', {},
              linea.acordes.flatMap((a, acorde) => {
                const boton = h('button.cf-acorde' + (abierto?.acorde === acorde && !abierto.nuevo ? '.on' : ''), {
                  title: 'Cambiar el acorde',
                  onclick: () => { editando = { parte: i, desde, veces, acorde, usados }; dibujar(); },
                }, ver(a), dura(a));
                for (let r = desde; r < desde + veces; r++) enPantalla.set(`${i}:${r}:${acorde}`, boton);
                return abierto?.nuevo && abierto.acorde === acorde ? [hueco(), boton] : [boton];
              }),
              abierto?.nuevo && abierto.acorde === linea.acordes.length ? hueco() : null,
              veces > 1 ? h('span.cf-veces', {}, `×${veces}`) : null),
        abierto?.nuevo ? editorDeNuevo(abierto) : abierto ? editorDeAcorde({
          valor: ver(linea.acordes[abierto.acorde]), usados: abierto.usados, puedeSubir: desde > 0 && abierto.acorde === 0,
          compases,
          cerrar: () => { editando = null; dibujar(); },
          agregar: corrimiento => { editando = { ...abierto, acorde: abierto.acorde + corrimiento, nuevo: true }; dibujar(); },
          ponerCompases: n => corregir(cambiarAcorde(partes, abierto, [conCompases(partirAcorde(linea.acordes[abierto.acorde]).acorde, n)]), { sigue: abierto }),
          guardar: (nuevos, { despues, cerrar } = {}) => {
            /* Sin cambios queda el que estaba, con las mismas letras. */
            const conCambio = nuevos ? cambiarAcorde(partes, abierto,
              repartirCompases(compases, nuevos.map(a => transportar(a, -corrido, llevaBemoles(version.tono))))) : partes;
            const quedan = despues ? despues(conCambio, abierto) : conCambio;
            if (quedan === partes) { editando = null; dibujar(); return true; }
            return corregir(quedan, { sigue: cerrar || despues ? null : acordeQueSigue(linea, abierto, nuevos.length) });
          },
        }) : null,
      ];
    };
    const minutos = partes.map(p => minutoDe(p.nota));
    const secciones = partes.map((p, i) => h('section', {},
      partes.length > 1 || p.nombre || p.nota
        ? h('div.cf-cabeza', {}, h('h3', {}, rotulo(p, i)),
            minutos[i].minuto ? h('button.btn.sm', { title: `Escuchar desde «${rotulo(p, i)}»`, onclick: () => tocarDesde(song, minutos[i].segundos) }, `▶ ${minutos[i].minuto}`) : null,
            minutos[i].nota ? h('span.cf-nota', {}, minutos[i].nota) : null,
            h('button.icon-btn', { title: `Nombre y nota de «${rotulo(p, i)}»`, onclick: () => dialogoParte(partes, i, 0, corregir) }, '✎'))
        : null,
      h('div.cf-lineas', {}, (marcando ? p.lineas.map((linea, desde) => ({ linea, desde, veces: 1 })) : juntarIguales(p.lineas, editando?.parte === i ? editando : null))
        .map(r => renglon(p, i, r)), marcando ? null : agregarAlFinal(p, i))));

    secciones.forEach((s, i) => enPantalla.set(String(i), s.querySelector('h3')));

    poner(clear(cuerpo),
      h('div.cf-origenes', {}, ORIGENES.map(o => [o, versiones.filter(o.es)]).filter(([, suyas]) => suyas.length).map(([o, suyas]) =>
        h('div.cf-origen', { role: 'group', 'aria-label': 'Versiones: ' + o.nombre },
          h('span.cf-origen-nombre', {}, o.nombre),
          h('div.cf-versiones', {}, suyas.map(v =>
            h('button.chip.clickable' + (v === version ? '.sel' : ''), {
              'aria-pressed': String(v === version),
              onclick: cambiar(() => { if (v !== version) { version = v; semitonos = 0; conTranspose = false; marcando = false; editando = null; anteriores = []; } }),
            }, v.nombre)))))),

      h('div.cf-barra', {},
        h('div.cf-control', { role: 'group', 'aria-label': 'Instrumento' }, Object.entries(DIBUJOS).map(([cual, d]) =>
          h('button.chip.clickable' + (cual === en ? '.sel' : ''), {
            'aria-pressed': String(cual === en), onclick: ponerEn(cual),
          }, d.nombre))),
        semitonos && en === 'piano' ? h('div.cf-transpose', { role: 'status' },
          h('span', {}, 'Transpose del piano en ', h('b', {}, (semitonos > 0 ? '+' : '−') + Math.abs(semitonos)), ` y tocás en ${version.tono || 'el original'}`),
          h('button.btn.sm', { onclick: () => { conTranspose = !conTranspose; editando = null; dibujar(); } },
            conTranspose ? `Sin transpose, en ${tono || 'el tono nuevo'}` : 'Ver esos acordes')) : null,
        version.capo && en === 'guitarra' ? h('div.cf-control', {}, h('span', {}, 'Capo'), h('b', {}, `traste ${version.capo}`)) : null,
        h('a.btn.sm', { href: version.url, target: '_blank', rel: 'noopener' }, 'Con letra en Cifra Club ↗')),

      h('div.cf-fija', {},
        h('div.cf-control', { role: 'group', 'aria-label': 'Tono' }, h('span', {}, 'Tono'),
          h('button.btn.sm', { title: 'Bajar medio tono', onclick: mover(-1) }, '−'),
          h('b', {}, tono || '—'),
          h('button.btn.sm', { title: 'Subir medio tono', onclick: mover(1) }, '+'),
          semitonos ? h('button.btn.sm.ghost', { title: 'Volver a ' + version.tono, onclick: cambiar(() => { semitonos = 0; conTranspose = false; editando = null; }) }, '↺ ' + version.tono) : null),
        h('div.cf-control', { role: 'group', 'aria-label': 'Tamaño de la letra' },
          h('button.btn.sm', { title: 'Más chico', onclick: agrandar(-0.15) }, 'A−'),
          h('button.btn.sm', { title: 'Más grande', onclick: agrandar(+0.15) }, 'A+'))),

      h('div.cf-control.cf-abrir', {},
        h('button.btn.sm', { 'aria-expanded': String(verEstructura), onclick: () => {
          verEstructura = !verEstructura; marcando = false; dibujar();
        } }, 'Estructura ' + (verEstructura ? '▴' : '▾')),
        anteriores.length ? h('button.btn.sm.ghost', { onclick: deshacer }, '↺ Deshacer') : null),
      verEstructura ? h('div.cf-mapa', { role: 'group', 'aria-label': 'Partes del tema' },
        partes.length > 1 ? partes.map((p, i) => h('button', {
          onclick: () => {
            secciones[i].scrollIntoView({ behavior: 'smooth', block: 'start' });
            if (minutos[i].minuto) tocarDesde(song, minutos[i].segundos);
          },
        }, rotulo(p, i))) : null,
        h('button.cf-marcar', { 'aria-pressed': String(marcando), onclick: () => { marcando = !marcando; editando = null; dibujar(); } },
          marcando ? 'Cancelar' : '＋ Marcar una parte'),
        version.partes_banda ? h('button.cf-marcar', { onclick: alOriginal }, 'Sacar los cambios de la banda') : null) : null,
      marcando ? h('p.cf-aviso', {}, 'Tocá el renglón donde empieza la parte.') : null,

      conDuracion
        ? h('p.cf-aviso', {}, 'El número al lado de cada acorde es cuántos compases dura.') : null,

      h('div.cf-hoja' + (marcando ? '.marcando' : ''), { style: { '--cf-tam': tam } }, secciones),

      h('div.cf-posiciones.' + en, {}, usados.map(a => [a, DIBUJOS[en].hacer(a)]).filter(([, d]) => d)
        .map(([a, dibujo]) => h('figure', {}, h('figcaption', {}, a), dibujo))));
    cuerpo.style.minHeight = '';
    /* Con la barra fija se cambia el tono desde abajo: si aparece o se va
       algo arriba, el renglón que se estaba leyendo no se tiene que mover. */
    if (hojaAntes < cuerpo.querySelector('.cf-fija').getBoundingClientRect().bottom) {
      scrollBy({ top: cuerpo.querySelector('.cf-hoja').getBoundingClientRect().top - hojaAntes, behavior: 'instant' });
    }
    const campo = cuerpo.querySelector('.cf-editor input');
    if (campo) { campo.focus({ preventScroll: true }); campo.select(); campo.closest('.cf-editor').scrollIntoView({ block: 'nearest' }); }
  }
  dibujar();
}

/** Dónde queda el editor después de un cambio: en el mismo acorde (el último,
    si se pusieron varios) o, si se sacó, en el que tomó su lugar. */
function acordeQueSigue(linea, donde, cuantos) {
  const hay = linea.acordes.length - 1 + cuantos;
  const acorde = donde.acorde + Math.max(cuantos - 1, 0);
  return acorde < hay ? { ...donde, acorde } : null;
}

/**
 * El renglón que se abre abajo del acorde tocado. Enter con el acorde
 * cambiado lo guarda y sigue abierto; sin cambiarlo, lo pasa abajo con los
 * que siguen. «Listo» guarda y cierra.
 *
 * Con `nuevo` es para uno que todavía no está: no se guarda nada, tampoco
 * los compases, hasta elegir el acorde.
 */
function editorDeAcorde({ valor, compases, usados, puedeSubir, guardar, ponerCompases, cerrar, agregar, nuevo = false, veces = 1 }) {
  const lista = h('div.cf-sugeridos');
  const aviso = h('p.cf-aviso', { role: 'status' });
  const campo = input({
    value: valor, maxLength: 60, 'aria-label': 'Acorde', enterKeyHint: 'done',
    autocapitalize: 'off', autocomplete: 'off', spellcheck: false,
  });
  campo.setAttribute('autocorrect', 'off');

  const palabras = () => campo.value.trim().split(/\s+/).filter(Boolean);
  const cambio = () => campo.value.trim() !== valor;
  let ocupado = false;

  async function listo({ despues, cerrar: yCerrar } = {}) {
    if (ocupado) return;
    const nuevos = palabras().map(normalizar);
    const malo = nuevos.indexOf(null);
    if (malo >= 0) { aviso.textContent = `«${palabras()[malo]}» no es un acorde.`; return; }
    /* Borrarlo y pasarlo abajo a la vez no tiene qué pasar. */
    ocupado = true;
    const pudo = await guardar(cambio() ? nuevos : null, { despues: nuevos.length ? despues : null, cerrar: yCerrar, compases });
    if (!pudo) ocupado = false;
  }

  function sugerencias() {
    aviso.textContent = '';
    const ultima = /\s$/.test(campo.value) ? '' : palabras().at(-1) || '';
    const opciones = sugerir(cambio() ? ultima : '', usados);
    poner(clear(lista), opciones.map(a => h('button.chip.clickable' + (a === valor ? '.sel' : ''), { onclick: () => {
      campo.value = [...(ultima ? palabras().slice(0, -1) : palabras()), a].join(' ');
      if (cambio()) listo();
    } }, a)));
  }
  /* Con el campo sin tocar, elegir uno lo reemplaza. */
  const elegirSinEscribir = e => { if (!cambio() && e.target.closest('.chip')) campo.value = ''; };
  lista.addEventListener('click', elegirSinEscribir, true);

  campo.addEventListener('input', sugerencias);
  campo.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); cerrar(); }
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); listo(cambio() ? {} : { despues: pasarAbajo }); }
  });
  sugerencias();

  /* Si el acorde está a medio escribir, primero se guarda ese. */
  const mover = async sentido => {
    if (ocupado) return;
    if (nuevo) { compases = moverCompases(compases, sentido); mostrarCompases(); return; }
    if (cambio()) { listo(); return; }
    ocupado = true;
    if (!await ponerCompases(moverCompases(compases, sentido))) ocupado = false;
  };

  const menos = h('button.btn.sm', { title: 'Menos compases', onclick: () => mover(-1) }, '−');
  const cuantos = h('b', { role: 'status' });
  const mostrarCompases = () => {
    menos.disabled = !compases;
    cuantos.textContent = compases ? decirCompases(compases) : 'Sin compases';
  };
  mostrarCompases();
  /* Con el acorde a medio escribir, el nuevo iría al lado de otro. */
  const sumar = corrimiento => {
    if (cambio()) { aviso.textContent = 'Primero guardá este acorde con «Listo» o Enter.'; return; }
    if (!ocupado) agregar(corrimiento);
  };

  return h('div.cf-editor', {},
    h('div.cf-editor-fila', {}, campo,
      h('button.btn.primary', { onclick: () => listo({ cerrar: true }) }, 'Listo'),
      h('button.icon-btn', { title: 'Cerrar (Esc)', onclick: cerrar }, '✕')),
    lista,
    h('div.cf-editor-fila', { role: 'group', 'aria-label': 'Cuánto dura' },
      menos, cuantos,
      h('button.btn.sm', { title: 'Más compases', onclick: () => mover(1) }, '+')),
    nuevo ? null : h('div.cf-editor-fila', { role: 'group', 'aria-label': 'Agregar un acorde' },
      h('button.btn.sm', { onclick: () => sumar(0) }, '+ Acorde antes'),
      h('button.btn.sm', { onclick: () => sumar(1) }, '+ Acorde después')),
    nuevo ? null : h('div.cf-editor-fila', {},
      h('button.btn.sm', { onclick: () => listo({ despues: pasarAbajo }) }, '↵ Pasar abajo'),
      puedeSubir ? h('button.btn.sm', { onclick: () => listo({ despues: subir }) }, '↑ Unir con el de antes') : null,
      h('button.btn.sm.danger', { onclick: () => { campo.value = ''; listo(); } }, 'Sacar')),
    h('p.cf-aviso', {}, (nuevo ? 'Elegí el acorde nuevo o escribilo. ' : '') + 'Para poner varios, separalos con un espacio.'
      + (nuevo && veces > 1 ? ` Se agrega en las ${veces} vueltas.` : '')),
    aviso);
}

/** El nombre y la seña de la parte que empieza en ese renglón. */
function dialogoParte(partes, i, renglon, corregir) {
  const parte = renglon ? {} : partes[i];
  const nombre = input({ value: parte.nombre || '', maxLength: 40, placeholder: 'Estribillo' });
  const nota = input({ value: parte.nota || '', maxLength: 80, placeholder: '0:39, entra la batería, 2 vueltas…' });
  const guardar = async quedan => { if (await corregir(quedan)) m.close(); };
  const m = modal({
    title: 'Parte del tema',
    body: [
      h('div.cf-versiones', {}, NOMBRES.map(n => h('button.chip.clickable', { onclick: () => { nombre.value = n; } }, n))),
      field('Nombre', nombre),
      field('Seña para la banda (con el minuto, se escucha desde ahí)', nota),
    ],
    footer: [
      i > 0 && !renglon ? h('button.btn.ghost', { onclick: () => guardar(unirConAnterior(partes, i)) }, 'Unir con la parte de antes') : null,
      h('button.btn.primary', { onclick: () => guardar(nombrarParte(partes, i, renglon,
        { nombre: nombre.value.trim(), nota: nota.value.trim() })) }, 'Guardar'),
    ].filter(Boolean),
  });
}

/** Un SVG hecho acá: adentro van números y constantes, nunca texto de afuera. */
function svgDe(caja, adentro) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', caja);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = adentro;
  return svg;
}

/** Dos octavas desde un do, con las teclas del acorde pintadas. */
function teclado(notas) {
  const BLANCAS = [0, 2, 4, 5, 7, 9, 11], NEGRAS = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]];
  /* Si no entra en dos octavas, baja una entera. */
  const baja = Math.max(...notas) > 23 ? 12 * Math.floor(Math.min(...notas) / 12) : 0;
  const suena = new Set(notas.map(n => n - baja));
  const octavas = Math.max(...suena) > 23 ? [0, 1, 2] : [0, 1];
  const tecla = (clase, n, x, ancho, alto) =>
    `<rect class="${clase}${suena.has(n) ? ' va' : ''}" x="${x}" y="1" width="${ancho}" height="${alto}" rx="1.5"/>`;
  return svgDe(`0 0 ${octavas.length * 70 + 2} 46`,
    octavas.flatMap(o => BLANCAS.map((n, i) => tecla('blanca', o * 12 + n, 1 + o * 70 + i * 10, 10, 44))).join('')
    + octavas.flatMap(o => NEGRAS.map(([n, i]) => tecla('negra', o * 12 + n, 1 + o * 70 + i * 10 - 3, 6, 27))).join(''));
}

/** El dibujo del mástil: seis cuerdas y cuatro trastes. */
function diagrama(trastes) {
  const pisados = trastes.filter(t => t);
  const desde = Math.max(...pisados, 0) > 4 ? Math.min(...pisados) : 1;
  const x = i => 14 + i * 10, y = t => 16 + (t - desde) * 13;
  return svgDe('0 0 78 72',
    trastes.map((_, i) => `<path d="M${x(i)} 16V68"/>`).join('')
    + [0, 1, 2, 3, 4].map(n => `<path d="M14 ${16 + n * 13}H64"${n === 0 && desde === 1 ? ' stroke-width="3"' : ''}/>`).join('')
    + (desde > 1 ? `<text x="0" y="${26}">${desde}</text>` : '')
    + trastes.map((t, i) => (t ? `<circle cx="${x(i)}" cy="${y(t) + 6.5}" r="4"/>`
      : `<text x="${x(i)}" y="11" text-anchor="middle">${t === 0 ? '○' : '×'}</text>`)).join(''));
}
