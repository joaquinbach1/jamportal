/* ============================================================
   librito/libro3d.js — el libro, en three.js
   ------------------------------------------------------------
   Un libro de tapa dura sobre una alfombra. El lomo corre por el eje y,
   las hojas miden 1 de ancho y z apunta a quien mira.

   Lo que se mueve sale de cuatro números: `abre` y `cierra` (las tapas,
   de 0 a 1), cuántas hojas ya cayeron a la izquierda y qué tan pasada va
   cada hoja en el aire. Cada cuadro reacomoda la geometría a partir de
   ellos, y cuando nada cambia no se dibuja: el teléfono descansa.

   En pantalla ancha se ven las dos páginas. En una angosta va una por
   vez y la cámara no se corre: las hojas están impresas de un solo lado,
   así pasar la hoja es pasar la página.
   ============================================================ */

import { ANCHO, ALTO, NEGRO, ROJO, GRITO, cartel, tapar, granear } from './tinta.js';
import { logo } from './logo.js';
import { imprimir } from './paginas.js';
import { dibujarAlfombra } from './alfombra.js';
import { TEJIDO, nevarLetras, adornar } from './navidad.js';

const H = ALTO / ANCHO;            // alto de la hoja, con ancho 1
const GROSOR = 0.115;              // todas las hojas juntas
const TAPA = 0.02, SOBRA = 0.026;  // cartón, y cuánto asoma
const ABIERTO = GROSOR * 0.4;      // lo que separa a las tapas con el libro abierto
const NX = 40, NY = 22;            // en cuántos pedazos se dobla una hoja
const ROLLO = 0.13;                // el radio con el que se enrosca el papel
const PI = Math.PI;
const entre = (v, a, b) => Math.min(b, Math.max(a, v));
const mezcla = (a, b, t) => a + (b - a) * t;
const suave = t => t * t * (3 - 2 * t);

export function crearLibro({ THREE: T, lienzo, paginas, lib, urlDeFoto, alCambiar, quieto, inicio = -1, navidad = false }) {
  /* Qué página va en cada cara; null es un dorso en blanco. */
  const DE_A_DOS = paginas.map((_, n) => n);
  const DE_A_UNA = DE_A_DOS.filter(n => !paginas[n].soloDeADos).flatMap(n => [n, null]);
  let sola = false;                            // una página por vez
  let caras = DE_A_DOS;
  let N = caras.length / 2;                    // hojas
  const render = new T.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' });
  render.shadowMap.enabled = true;
  render.shadowMap.type = T.PCFShadowMap;
  render.toneMapping = T.NoToneMapping;
  const aniso = Math.min(8, render.capabilities.getMaxAnisotropy());

  const escena = new T.Scene();
  escena.background = new T.Color('#080606');
  const camara = new T.PerspectiveCamera(17, 1, 0.1, 40);

  const ambiente = new T.HemisphereLight('#fffaf4', '#8d8482', 1.35);
  ambiente.position.set(0, -0.45, 1);          // de frente, y un poco desde abajo: ilumina los cantos
  escena.add(ambiente);
  const foco = new T.DirectionalLight('#fffbf4', 2.45);
  foco.position.set(-1.7, 2.1, 3.6);
  foco.castShadow = true;
  foco.shadow.mapSize.set(2048, 2048);
  Object.assign(foco.shadow.camera, { left: -1.7, right: 1.7, top: 1.5, bottom: -1.5, near: 0.5, far: 8 });
  foco.shadow.radius = 5; foco.shadow.bias = -0.0006; foco.shadow.normalBias = 0.006;
  escena.add(foco);

  /* ---------- texturas ---------- */

  const aTextura = (canvas, color = true) => {
    const t = new T.CanvasTexture(canvas);
    if (color) t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = aniso;
    return t;
  };
  const lienzoDe = (w, h, pintar) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    pintar(c.getContext('2d'), w, h); return c;
  };

  const bajadas = new Map();
  const bajar = archivo => {
    if (!bajadas.has(archivo)) {
      const img = new Image();
      const p = { img, lista: false };
      p.promesa = new Promise(res => {
        img.onload = () => { p.lista = true; res(); };
        img.onerror = () => { bajadas.delete(archivo); res(); };
      });
      /* Los retratos vienen de Cloudinary, y se dibujan en un canvas. */
      if (archivo.startsWith('https:')) img.crossOrigin = 'anonymous';
      img.src = urlDeFoto(archivo);
      bajadas.set(archivo, p);
    }
    return bajadas.get(archivo);
  };
  const foto = archivo => { const p = bajadas.get(archivo); return p && p.lista ? p.img : null; };

  const tDorso = aTextura(lienzoDe(256, 348, (g, w, h) => {
    g.fillStyle = '#efe9dc'; g.fillRect(0, 0, w, h); granear(g, 0, 0, w, h, 0.18);
    const s = g.createLinearGradient(w, 0, w * 0.86, 0);
    s.addColorStop(0, 'rgba(0,0,0,.35)'); s.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = s; g.fillRect(0, 0, w, h);
  }));

  let anchoTex = 1024;
  const hojas = new Map();                     // n de página → { tex, usada }
  let reloj = 0;
  function textura(c) {
    const n = caras[c];
    if (n == null) return tDorso;
    let e = hojas.get(n);
    if (!e) {
      const pg = paginas[n];
      const papel = lienzoDe(anchoTex, Math.round(anchoTex * H), () => {});
      const ctx = papel.getContext('2d');
      const pintar = () => {
        ctx.setTransform(papel.width / ANCHO, 0, 0, papel.height / ALTO, 0, 0);
        imprimir(ctx, paginas, n, foto, sola);
      };
      e = { tex: aTextura(papel), viva: true, pintar };
      hojas.set(n, e);
      const fotos = (pg.fotos || []).map(bajar);
      pintar();
      if (fotos.some(f => !f.lista)) {
        Promise.all(fotos.map(f => f.promesa)).then(() => {
          if (!e.viva) return;
          pintar(); e.tex.needsUpdate = true; pedir();
        });
      }
    }
    e.usada = ++reloj;
    return e.tex;
  }
  function limpiar() {
    if (hojas.size <= 14) return;
    const visibles = new Set([...enUso].map(c => caras[c]));
    const viejas = [...hojas].sort((a, b) => a[1].usada - b[1].usada).slice(0, hojas.size - 14);
    for (const [n, e] of viejas) {
      if (visibles.has(n)) continue;
      e.viva = false; e.tex.dispose(); hojas.delete(n);
    }
  }

  /* ---------- la alfombra ---------- */

  const alfombra = new T.Mesh(new T.PlaneGeometry(4.6, 3.6),
    new T.MeshLambertMaterial({ map: aTextura(dibujarAlfombra(navidad ? TEJIDO : undefined)) }));
  alfombra.position.z = -TAPA - 0.002;
  alfombra.receiveShadow = true;
  const piso = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshLambertMaterial({ color: '#0b0808' }));
  piso.position.z = -TAPA - 0.02;
  escena.add(alfombra, piso);

  /* ---------- las tapas ---------- */

  const ALTO_T = H + SOBRA * 2, ANCHO_T = 1 + SOBRA;
  const tela = '#151212';
  const relieveTela = (g, w, h) => {
    const d = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = 128 + ((x + y) % 4 < 2 ? 9 : -9) + (Math.random() - 0.5) * 26, i = (y * w + x) * 4;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
  };
  const W1 = 1024, H1 = Math.round(1024 * ALTO_T / ANCHO_T);
  const titulo = (g, color) => {
    g.save(); g.scale(W1 / 1000, W1 / 1000);
    logo(g, 62, 1010, 880, color);
    g.fillStyle = color; g.font = `84px ${GRITO}`; g.textBaseline = 'alphabetic';
    g.textAlign = 'left'; g.fillText('LA', 62, 980);
    g.textAlign = 'right'; g.fillText('BAND', 942, 1268);
    g.restore();
  };
  const cTapa = lienzoDe(W1, H1, (g, w, h) => { g.fillStyle = '#0c0a0a'; g.fillRect(0, 0, w, h); titulo(g, ROJO); });
  const tTapa = aTextura(cTapa);
  const pTapa = bajar(lib.tapa);
  pTapa.promesa.then(() => {
    const g = cTapa.getContext('2d');
    tapar(g, foto(lib.tapa), 0, 0, W1, H1);
    granear(g, 0, 0, W1, H1, 0.26);
    const s = g.createLinearGradient(0, H1 * 0.45, 0, H1);
    s.addColorStop(0, 'rgba(8,6,6,0)'); s.addColorStop(0.4, 'rgba(8,6,6,.62)'); s.addColorStop(1, 'rgba(8,6,6,.8)');
    g.fillStyle = s; g.fillRect(0, 0, W1, H1);
    if (navidad) nevarLetras(g, titulo);
    titulo(g, ROJO);
    /* El surco de la bisagra. */
    const b = g.createLinearGradient(20, 0, 62, 0);
    b.addColorStop(0, 'rgba(0,0,0,0)'); b.addColorStop(0.45, 'rgba(0,0,0,.65)'); b.addColorStop(0.75, 'rgba(255,255,255,.1)'); b.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = b; g.fillRect(20, 0, 42, H1);
    tTapa.needsUpdate = true; pedir();
  });
  const bump = aTextura(lienzoDe(W1, H1, (g, w, h) => { relieveTela(g, w, h); titulo(g, '#ffffff'); }), false);
  const mTela = new T.MeshLambertMaterial({ color: tela });
  const mTapa = new T.MeshPhysicalMaterial({ map: tTapa, roughness: 0.42, specularIntensity: 0.45, bumpMap: bump, bumpScale: 1.4 });
  const mContra = new T.MeshLambertMaterial({ map: aTextura(lienzoDe(W1, H1, (g, w, h) => {
    g.fillStyle = ROJO; g.fillRect(0, 0, w, h); g.scale(w / 1000, w / 1000);
    cartel(g, ['Chotos', 'jamás.'], { x: 62, y: 70, w: 876, h: 1000, color: NEGRO, aire: 26, estira: 2 });
    g.fillStyle = NEGRO; g.font = `52px ${GRITO}`; g.textBaseline = 'alphabetic';
    g.fillText('PORTAL BOSQUE', 62, 1306);
  })) });
  const mPuntas = mTela.clone();
  const mLomo = new T.MeshLambertMaterial({ map: aTextura(lienzoDe(160, 1500, (g, w, h) => {
    g.fillStyle = '#0c0a0a'; g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2); g.rotate(PI / 2);
    g.fillStyle = ROJO; g.font = `118px ${GRITO}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.scale(1.5, 1); g.fillText('LA PORTAL JAM BAND', 0, 8); g.restore();
  })) });
  const mGuarda = new T.MeshLambertMaterial({ color: ROJO });

  const carton = (ancho, dentro, cara) => {
    const g = new T.Group();
    const caja = new T.Mesh(new T.BoxGeometry(ancho, ALTO_T, TAPA), Array.from({ length: 6 }, (_, i) => (i === cara ? null : mTela)));
    caja.position.set(ancho / 2, 0, dentro > 0 ? -TAPA / 2 : TAPA / 2);
    caja.castShadow = caja.receiveShadow = true;
    g.add(caja);
    g.caja = caja;
    return g;
  };
  const delante = carton(ANCHO_T, -1, 4); delante.caja.material[4] = mTapa;
  const detras = carton(ANCHO_T, 1, 5); detras.caja.material[5] = mContra;
  const lomo = carton(GROSOR + TAPA * 2, -1, 4); lomo.caja.material[4] = mLomo; lomo.caja.position.x = GROSOR / 2;
  delante.caja.material[1] = detras.caja.material[1] = lomo.caja.material[0] = lomo.caja.material[1] = mPuntas;
  for (const [t, z] of [[delante, -0.0012], [detras, 0.0012]]) {
    const g = new T.Mesh(new T.PlaneGeometry(1, H), mGuarda);
    g.position.set(0.5, 0, z); if (z < 0) g.rotation.x = PI;
    g.receiveShadow = true; t.add(g);
  }
  const libro = new T.Group();
  libro.add(delante, detras, lomo);
  escena.add(libro);

  const adornos = navidad ? adornar({ T, escena, tapa: delante, H, quieto }) : null;

  /* ---------- superficies ---------- */

  /** Cómo descansa una hoja: sale del lomo a la altura g y se apoya a la
      altura h. Devuelve el ángulo de cada tramo. */
  const curva = (h, g, panza, out) => {
    const L = 0.06 + Math.abs(h - g) * 0.9;
    for (let i = 0; i < NX; i++) {
      const s = (i + 0.5) / NX;
      const m = (h - g) / L * Math.exp(-s / L) + panza * (Math.cos(PI * s) * (1 - s) - Math.sin(PI * s) / PI);
      out[i] = Math.asin(entre(m, -0.9, 0.9));
    }
    return out;
  };
  const angD = new Float32Array(NX), angI = new Float32Array(NX);

  function hoja(filas) {
    const n = (NX + 1) * (filas + 1);
    const pos = new Float32Array(n * 3), uvA = new Float32Array(n * 2), uvB = new Float32Array(n * 2), idx = [];
    for (let j = 0; j <= filas; j++) for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i;
      uvA[k * 2] = i / NX; uvB[k * 2] = 1 - i / NX;
      uvA[k * 2 + 1] = uvB[k * 2 + 1] = j / filas;
      pos[k * 3 + 1] = (j / filas - 0.5) * H;
      if (i < NX && j < filas) idx.push(k, k + 1, k + NX + 2, k, k + NX + 2, k + NX + 1);
    }
    const p = new T.BufferAttribute(pos, 3), nor = new T.BufferAttribute(new Float32Array(n * 3), 3);
    const cara = uv => {
      const g = new T.BufferGeometry();
      g.setIndex(idx); g.setAttribute('position', p); g.setAttribute('normal', nor);
      g.setAttribute('uv', new T.BufferAttribute(uv, 2));
      return g;
    };
    const papel = lado => new T.MeshLambertMaterial({ side: lado });
    const frente = new T.Mesh(cara(uvA), papel(T.FrontSide)), dorso = new T.Mesh(cara(uvB), papel(T.BackSide));
    for (const m of [frente, dorso]) { m.receiveShadow = true; m.frustumCulled = false; libro.add(m); }
    return {
      frente, dorso, filas, pos,
      /* ang(i, j): hacia dónde va cada tramo. */
      doblar(z0, ang) {
        for (let j = 0; j <= filas; j++) {
          let x = 0, z = z0;
          for (let i = 0; i <= NX; i++) {
            const k = (j * (NX + 1) + i) * 3;
            pos[k] = x; pos[k + 2] = z;
            if (i < NX) { const a = ang(i, j); x += Math.cos(a) / NX; z += Math.sin(a) / NX; }
          }
        }
        p.needsUpdate = true;
        frente.geometry.computeVertexNormals();      // la normal es compartida
      },
      /** La hoja en el aire: queda apoyada hasta el doblez, se enrosca en
          un cilindro y sigue de largo por arriba, dada vuelta. `t` es
          cuánto se pasó; `hd`, `hi`, las hojas donde se apoya a cada lado. */
      enrollar(t, v, alza, hd, hi) {
        const { gx, gy, dy } = v;
        const [aca, alla] = v.espejo ? [hi, hd] : [hd, hi];
        const viaje = 2 * gx * (v.espejo ? 1 - t : t);         // lo que se corrió el punto agarrado
        const r = Math.min(v.rollo, (2 * gx - viaje) / PI);
        /* El doblez es una recta: (c, s) es para dónde mira y f, dónde está. */
        const doblez = a => {
          const c = Math.cos(a), q = Math.sin(a), D = viaje / c, medio = Math.abs(q) * H / 2;
          const f = Math.max(gx * c + gy * q - (D + PI * r) / 2, c + medio - 1.6 * D);
          return { c, q, f, entra: f >= medio - 1e-6 };        // si no, arrancaría la hoja del lomo
        };
        /* Se inclina hacia la punta que agarra la mano. */
        const quiere = entre(0.8 * gy / H + Math.atan2(-dy, viaje + 0.5), -0.75, 0.75);
        let k = doblez(quiere);
        if (!k.entra) {
          let a = 0, b = 1;
          for (let n = 0; n < 12; n++) { const m = (a + b) / 2; if (doblez(quiere * m).entra) a = m; else b = m; }
          k = doblez(quiere * a);
        }
        for (let j = 0; j <= filas; j++) for (let i = 0; i <= NX; i++) {
          let x = i / NX, y = (j / filas - 0.5) * H, z = 0;
          const d = x * k.c + y * k.q - k.f;
          if (d > 0) {
            const vuelta = d < PI * r;
            const corre = vuelta ? r * Math.sin(d / r) - d : PI * r - 2 * d;
            z = vuelta ? r * (1 - Math.cos(d / r)) : 2 * r;
            x += corre * k.c; y += corre * k.q;
          }
          /* Lo que da apoyo no es plano: sigue la curva de las otras hojas. */
          const suelo = x >= 0 ? aca : alla, u = Math.min(Math.abs(x), 1) * NX, m = Math.min(NX - 1, Math.floor(u));
          const en = q => mezcla(suelo[m * 3 + q], suelo[m * 3 + 3 + q], u - m);
          const w = (j * (NX + 1) + i) * 3;
          pos[w] = en(0); pos[w + 1] = y; pos[w + 2] = en(2) + alza + z;
        }
        p.needsUpdate = true;
        frente.geometry.computeVertexNormals();
      },
      ver(a, b) { frente.visible = a; dorso.visible = b; },
      vestir(a, b) {
        for (const [m, n] of [[frente, a], [dorso, b]]) {
          if (n == null || m.n === n) continue;
          const nuevo = !m.material.map;
          m.n = n; m.material.map = textura(n); if (nuevo) m.material.needsUpdate = true;
        }
      },
    };
  }

  const fijaD = hoja(1), fijaI = hoja(1);
  fijaD.ver(true, false); fijaI.ver(false, true);
  const alas = Array.from({ length: 6 }, () => {
    const h = hoja(NY); h.ver(false, false);
    h.frente.castShadow = h.dorso.castShadow = true;
    return h;
  });

  /* El canto: las dos paredes de cada pila y el corte de adelante. */
  const tCanto = aTextura(lienzoDe(64, 256, (g, w, h) => {
    for (let y = 0; y < h; y++) {
      const v = 196 + Math.random() * 50 - (y % 5 === 0 ? 58 : 0);
      g.fillStyle = `rgb(${v},${v - 4},${v - 11})`; g.fillRect(0, y, w, 1);
    }
  }));
  tCanto.wrapS = tCanto.wrapT = T.RepeatWrapping;
  const mCanto = new T.MeshLambertMaterial({ map: tCanto, side: T.DoubleSide });
  function pila() {
    const m = NX + 1, n = m * 4 + 4;
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [];
    for (const b of [0, m * 2]) for (let i = 0; i < NX; i++) idx.push(b + i, b + i + 1, b + m + i + 1, b + i, b + m + i + 1, b + m + i);
    const q = m * 4; idx.push(q, q + 1, q + 2, q, q + 2, q + 3);
    const g = new T.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    const malla = new T.Mesh(g, mCanto);
    malla.castShadow = malla.receiveShadow = true; malla.frustumCulled = false;
    libro.add(malla);
    const poner = (k, x, y, z, u) => { pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; uv[k * 2] = u; uv[k * 2 + 1] = z / GROSOR; };
    return {
      malla,
      seguir(borde) {
        for (let i = 0; i < m; i++) {
          const x = borde[i * 3], z = borde[i * 3 + 2] - 0.0008;
          [[-H / 2, 0], [H / 2, m * 2]].forEach(([y, b]) => { poner(b + i, x, y, z, i / 8); poner(b + m + i, x, y, 0, i / 8); });
        }
        const x = borde[NX * 3], z = borde[NX * 3 + 2] - 0.0008, q = m * 4;
        poner(q, x, -H / 2, z, 0); poner(q + 1, x, H / 2, z, 6); poner(q + 2, x, H / 2, 0, 6); poner(q + 3, x, -H / 2, 0, 0);
        g.attributes.position.needsUpdate = g.attributes.uv.needsUpdate = true;
        g.computeVertexNormals();
      },
    };
  }
  const pilaD = pila(), pilaI = pila();

  /* La guarda que une la tapa con las hojas, por adentro. */
  function puente() {
    const S = 10, g = new T.PlaneGeometry(1, H, S, 1);
    const malla = new T.Mesh(g, new T.MeshLambertMaterial({ color: ROJO, side: T.DoubleSide }));
    malla.receiveShadow = true; malla.frustumCulled = false; libro.add(malla);
    return { malla, tender(a, b, c) {
      const p = g.attributes.position;
      for (let i = 0; i <= S; i++) {
        const t = i / S, u = 1 - t;
        const x = u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], z = u * u * a[1] + 2 * u * t * b[1] + t * t * c[1];
        for (const j of [0, 1]) { p.setX(j * (S + 1) + i, x); p.setZ(j * (S + 1) + i, z); }
      }
      p.needsUpdate = true; g.computeVertexNormals();
    } };
  }
  const puenteI = puente(), puenteD = puente();

  /* ---------- en qué está el libro ---------- */

  let destino = -1;                             // -1 cerrado, 0..N abierto en ese pliego, N+1 dado vuelta
  let abre = 0, cierra = 0;
  let base = 0;                               // hojas que ya cayeron a la izquierda
  let vuelo = [];                               // las hojas en el aire, desde la hoja `base`
  /** Una hoja que se despega. (gx, gy) es de dónde la agarra la mano y dy
      cuánto subió. La que vuelve con el libro a dos páginas se enrosca en
      espejo, desde el borde izquierdo. Las que salen después van por afuera. */
  const alaDe = (n, t, orden = vuelo.length) => ({
    t, recto: 2 * n, verso: 2 * n + 1, peso: 1, gx: 1, gy: -0.32 * H, dy: 0,
    espejo: t === 1 && !sola, rollo: ROLLO * (1 + (t === 1 && sola ? -0.14 : 0.2) * Math.min(orden, 4)),
  });
  let salto = null;                             // mientras se saltea: qué queda fijo a cada lado
  let pendiente = null;
  const enUso = new Set();

  const pliego = () => entre(destino, 0, N);

  /** Las páginas que se ven con el libro abierto en el pliego d. */
  const aLaVista = d => (d < 0 || d > N ? [] : (sola ? [caras[2 * d]] : [caras[2 * d - 1], caras[2 * d]]).filter(n => n != null));
  const pliegoDe = n => {
    if (n < 0) return -1;
    if (n >= paginas.length) return N + 1;
    const c = caras.findIndex(q => q != null && q >= n);
    return c < 0 ? N : Math.ceil(c / 2);
  };

  /** Pone el libro abierto ahí, sin contar el viaje. */
  function plantar(n) {
    destino = pliegoDe(n);
    /* De a una, el último pliego es el dorso de la última hoja: no va. */
    base = entre(destino, 0, N); abre = destino >= 0 ? 1 : 0; cierra = destino > N ? 1 : 0;
    vuelo = []; salto = pendiente = null;
  }

  function ir(d) {
    if (salto) { pendiente = d; return; }
    destino = entre(d, -1, N + 1);
    const j = pliego();
    if (!vuelo.length && Math.abs(j - base) > 3) {
      /* De lejos no pasan todas: tres hojas alcanzan para contar el viaje. */
      if (quieto()) { base = j; } else if (j > base) {
        const desde = base; base = j - 3;
        vuelo = [0, 1, 2].map(i => alaDe(base + i, 0, i));
        vuelo[0].recto = 2 * desde; vuelo[0].peso = j - 2 - desde;
        salto = { izq: 2 * desde - 1, cuenta: desde, der: null };
      } else {
        const desde = base; base = j;
        vuelo = [0, 1, 2].map(i => alaDe(base + i, 1, 2 - i));
        vuelo[2].verso = 2 * desde - 1; vuelo[2].peso = desde - j - 2;
        salto = { izq: null, cuenta: j, der: 2 * desde };
      }
    }
    pedir(); avisar();
  }

  /* El último pliego es la guarda, o un dorso si van de a una: se saltea,
     así lo último que se ve es la foto de todos. */
  const ultimo = () => N - 1;
  const avanzar = () => { if (destino <= N) ir(destino < ultimo() ? destino + 1 : N + 1); };
  const volver = () => { if (destino >= 0) ir(destino > N ? ultimo() : destino - 1); };
  const irAPagina = n => ir(pliegoDe(n));
  const avisar = () => {
    if (cine && !aLaVista(destino).includes(cine.n)) apagar();
    alCambiar({ alPrincipio: destino < 0, alFinal: destino > N, vistas: aLaVista(destino) });
  };

  /* ---------- el reel ---------- */

  /* Se pasa sobre la página: cada cuadro del video se dibuja en su papel.
     El <video> está en el documento porque Safari frena a los que no. */
  let cine = null;                             // { n, video, estado, visto }
  function repintar(n) {
    const e = hojas.get(n);
    if (e) { e.pintar(); e.tex.needsUpdate = true; }
    pedir();
  }
  function apagar() {
    if (!cine) return;
    const { n, video } = cine;
    cine = paginas[n].cine = null;
    video.pause(); video.removeAttribute('src'); video.load(); video.remove();
    repintar(n);
  }
  /** Prende el reel de la página n o, si es el que está, lo pausa y lo sigue. */
  function pasarReel(n) {
    if (cine && cine.n === n && cine.estado !== 'falla') {
      const { video } = cine;
      if (video.paused) video.play().catch(() => {}); else video.pause();
      return;
    }
    apagar();
    const video = document.createElement('video');
    const c = cine = paginas[n].cine = { n, video, estado: 'trae', visto: -1 };
    video.crossOrigin = 'anonymous';           // viene de otro dominio y se dibuja en un canvas
    video.playsInline = true; video.preload = 'auto'; video.className = 'lib-cine';
    const pasa = estado => () => { if (cine === c) { c.estado = estado; repintar(n); } };
    video.addEventListener('playing', pasa('pasa'));
    video.addEventListener('pause', pasa('quieto'));
    video.addEventListener('ended', () => { if (cine === c) apagar(); });
    video.addEventListener('error', pasa('falla'));
    video.src = urlDeFoto(paginas[n].reel);
    lienzo.parentElement.append(video);
    video.play().catch(() => { if (c.estado === 'trae') pasa('quieto')(); });
    repintar(n);
  }
  /** Dibuja el cuadro que toca. Dice si hay que seguir mirando. */
  function rodar() {
    if (!cine || cine.estado !== 'pasa') return false;
    if (cine.video.currentTime !== cine.visto) { cine.visto = cine.video.currentTime; repintar(cine.n); }
    return true;
  }
  const alEsconder = () => { if (document.hidden && cine) cine.video.pause(); };
  document.addEventListener('visibilitychange', alEsconder);

  /* ---------- un cuadro ---------- */

  let arrastre = null;
  /** Lento al soltar y al caer, rápido en el medio. */
  const paso = (t, meta, dt, vel) => {
    if (t === meta) return t;
    if (quieto()) return meta;
    const v = vel * (0.3 + Math.sin(PI * t)) * dt;
    return meta > t ? Math.min(meta, t + v) : Math.max(meta, t - v);
  };

  function avanzarTiempo(dt) {
    const j = pliego();
    let vivo = false;
    const antes = [abre, cierra];
    if (!(arrastre && arrastre.tapa)) {
      if (destino >= 0) abre = paso(abre, 1, dt, 1.25);
      else if (!base && !vuelo.length) abre = paso(abre, 0, dt, 1.25);
      if (destino <= N) cierra = paso(cierra, 0, dt, 1.25);
      else if (base === N && !vuelo.length) cierra = paso(cierra, 1, dt, 1.25);
    }
    if (abre !== antes[0] || cierra !== antes[1]) vivo = true;

    if (abre > 0.9 && cierra < 0.1) {
      const ult = vuelo[vuelo.length - 1], pri = vuelo[0];
      if (!salto && vuelo.length < alas.length) {
        if (j > base + vuelo.length && (!ult || ult.t > 0.2)) {
          vuelo.push(alaDe(base + vuelo.length, 0));
        } else if (j < base && (!pri || pri.t < 0.8)) {
          base--; vuelo.unshift(alaDe(base, 1));
        }
      }
      vuelo.forEach((h, i) => {
        if (arrastre && arrastre.hoja === h) return;
        h.dy *= Math.exp(-dt * 5);
        const meta = base + i < j ? 1 : 0;
        const t = paso(h.t, meta, dt, 1.55);
        const libre = meta ? (i === 0 || vuelo[i - 1].t - t > 0.14 || vuelo[i - 1].t === 1)
          : (i === vuelo.length - 1 || t - vuelo[i + 1].t > 0.14 || vuelo[i + 1].t === 0);
        if (libre || quieto()) h.t = t;
      });
      while (vuelo.length && vuelo[0].t === 1 && base < j && !(arrastre && arrastre.hoja === vuelo[0])) {
        if (salto && salto.izq != null) salto.izq = null;
        base++; vuelo.shift();
      }
      while (vuelo.length && vuelo[vuelo.length - 1].t === 0 && base + vuelo.length - 1 >= j
        && !(arrastre && arrastre.hoja === vuelo[vuelo.length - 1])) {
        if (salto && salto.der != null) salto.der = null;
        vuelo.pop();
      }
      if (!vuelo.length && salto) {
        salto = null;
        if (pendiente) { const p = pendiente; pendiente = null; ir(p); }
      }
    }
    if (vuelo.length || base !== j) vivo = true;
    return vivo;
  }

  const ubicar = (g, [x, z], a) => { g.position.set(x, 0, z); g.rotation.y = -a; };

  function acomodar() {
    /* las tapas */
    let bi, bd;
    if (cierra > 0) {
      const s = suave(cierra), p = PI / 2 * s, G = mezcla(ABIERTO, GROSOR, s);
      bi = [-G / 2 * (1 - s), 0];
      bd = [bi[0] + G * Math.cos(p), G * Math.sin(p)];
    } else {
      const s = suave(abre), p = PI / 2 * (1 + s), G = mezcla(GROSOR, ABIERTO, s);
      bd = [G / 2 * s, 0];
      bi = [bd[0] + G * Math.cos(p), G * Math.sin(p)];
    }
    const aI = PI * abre, aD = PI * cierra;
    ubicar(delante, bi, aI); ubicar(detras, bd, aD);
    ubicar(lomo, bd, Math.atan2(bi[1] - bd[1], bi[0] - bd[0]));
    /* De plano, las puntas del lomo quedan de canto a la cámara y en
       algunas placas se colaban como rayitas a través del papel. */
    mPuntas.visible = abre < 1 || cierra > 0;

    /* cuántas hojas pesan de cada lado */
    let cuenta = salto && salto.izq != null ? salto.cuenta : base;
    for (const h of vuelo) cuenta += h.peso * h.t;
    if (salto && salto.der != null) cuenta = salto.cuenta + vuelo.reduce((a, h) => a + h.peso * h.t, 0);
    const hI = GROSOR * cuenta / N, hD = GROSOR - hI;
    const u = (hD - hI) / GROSOR;
    const abierto = suave(Math.min(abre, 1 - cierra));
    const g = mezcla(GROSOR, GROSOR * (0.1 + 0.76 * u * u), abierto);
    curva(hD, g, 0.05 * abierto, angD); curva(hI, g, 0.05 * abierto, angI);

    const derecha = salto && salto.der != null ? salto.der : 2 * (base + vuelo.length);
    const izquierda = salto && salto.izq != null ? salto.izq : 2 * base - 1;
    enUso.clear();
    for (const n of [derecha, izquierda]) enUso.add(n);

    const hayD = derecha < 2 * N, hayI = izquierda > 0;
    fijaD.doblar(g, i => angD[i]); fijaI.doblar(g, i => PI - angI[i]);
    fijaD.ver(hayD, false); fijaI.ver(false, hayI);
    if (hayD) fijaD.vestir(derecha, null);
    if (hayI) fijaI.vestir(null, izquierda);
    pilaD.malla.visible = hayD; pilaI.malla.visible = hayI;
    if (hayD) pilaD.seguir(fijaD.pos);
    if (hayI) pilaI.seguir(fijaI.pos);

    const enTapa = (b, a) => [b[0] + 0.15 * Math.cos(a), b[1] + 0.15 * Math.sin(a) + 0.0015];
    puenteI.malla.visible = !hayI && abre > 0.02;
    puenteD.malla.visible = !hayD && cierra < 0.98;
    if (puenteI.malla.visible) puenteI.tender([0, g], [bi[0] + 0.02 * Math.cos(aI), bi[1] + 0.01], enTapa(bi, aI));
    if (puenteD.malla.visible) puenteD.tender([0, g], [bd[0] + 0.02 * Math.cos(aD), bd[1] + 0.01], enTapa(bd, aD));

    /* las hojas en el aire */
    alas.forEach((ala, n) => {
      const h = vuelo[n];
      ala.ver(!!h, !!h);
      if (!h) return;
      enUso.add(h.recto); enUso.add(h.verso);
      ala.vestir(h.recto, h.verso);
      const alza = mezcla(vuelo.length - n, n + 1, h.t) * 0.0009 + 0.0006;
      ala.enrollar(h.t, h, alza, fijaD.pos, fijaI.pos);
   });
    return g;
  }

  /* ---------- la cámara ---------- */

  const ojo = { x: 0.5, y: 0, d: 6, inc: 0.4, giro: -0.3, rot: 0 };
  let zoom = 1, zx = 0, zy = 0, zoomMeta = null;
  let alto = 1, ancho = 1, primera = true;

  function meta() {
    const cerrado = destino < 0 || destino > N;
    const aspecto = ancho / alto;
    const w = cerrado ? (sola ? 1.36 : 1.6) : sola ? 1.05 : 2.12;
    const h = cerrado ? 1.74 : H * 1.13;
    const tan = Math.tan(camara.fov * PI / 360);
    const barra = (cerrado ? 104 : 62) / alto;           // lo que tapan los botones de abajo
    const d = Math.max(h / (1 - barra) / 2 / tan, w / 2 / tan / aspecto) + GROSOR;
    const x = destino < 0 ? 0.5 : destino > N ? -0.5 : sola ? 0.497 : 0;
    return { x, y: (cerrado ? 0.02 : -0.01) - barra * d * tan, d, inc: cerrado ? 0.5 : sola ? 0.06 : 0.27,
      giro: destino < 0 ? -0.3 : destino > N ? 0.3 : 0, rot: destino < 0 ? -0.07 : destino > N ? 0.07 : 0 };
  }

  function mirar(dt) {
    const m = meta();
    let vivo = false;
    const k = primera || quieto() ? 1 : 1 - Math.exp(-dt * 4.6);
    for (const c in m) {
      if (Math.abs(m[c] - ojo[c]) > 0.0004) { ojo[c] += (m[c] - ojo[c]) * k; vivo = true; } else ojo[c] = m[c];
    }
    if (zoomMeta) {
      const kz = quieto() ? 1 : 1 - Math.exp(-dt * 9);
      zoom += (zoomMeta.z - zoom) * kz; zx += (zoomMeta.x - zx) * kz; zy += (zoomMeta.y - zy) * kz;
      if (Math.abs(zoom - zoomMeta.z) < 0.004) { zoom = zoomMeta.z; zx = zoomMeta.x; zy = zoomMeta.y; zoomMeta = null; }
      vivo = true;
    }
    primera = false;
    const q = 1 / zoom, d = ojo.d * q, tx = ojo.x + zx, ty = ojo.y + zy, inc = ojo.inc * q, giro = ojo.giro * q;
    camara.up.set(Math.sin(ojo.rot), Math.cos(ojo.rot), 0);
    camara.position.set(tx + Math.sin(giro) * d, ty - Math.sin(inc) * d, GROSOR / 2 + Math.cos(giro) * Math.cos(inc) * d);
    camara.lookAt(tx, ty, GROSOR / 2);
    camara.updateMatrixWorld();
    return vivo;
  }

  let pedido = 0, antes = 0, muerto = false, precarga = 0;
  function cuadro(ahora) {
    pedido = 0;
    if (muerto || !ancho) return;
    const dt = antes ? Math.min(0.04, (ahora - antes) / 1000) : 0.016;
    antes = ahora;
    const a = avanzarTiempo(dt), b = mirar(dt), v = rodar();
    acomodar();
    const c = adornos && adornos.mover(dt, abre, destino < 0);
    render.render(escena, camara);
    if (a || b || c || v || arrastre) pedir(); else { antes = 0; prever(); }
  }
  function pedir() { if (!pedido && !muerto) pedido = requestAnimationFrame(cuadro); }

  /** Con el libro quieto se imprimen las páginas vecinas, de a una. */
  function prever() {
    clearTimeout(precarga);
    const j = pliego();
    const falta = [2 * j, 2 * j - 1, 2 * j + 1, 2 * j + 2, 2 * j - 2, 2 * j - 3, 2 * j + 3, 2 * j + 4]
      .find(n => n >= 0 && n < 2 * N && caras[n] != null && !hojas.has(caras[n]));
    if (falta == null) {
      /* De las que siguen, por ahora solo las fotos. */
      caras.slice(2 * j, 2 * j + 12).forEach(n => n != null && (paginas[n].fotos || []).forEach(bajar));
      limpiar(); return;
    }
    precarga = setTimeout(() => {
      if (muerto || pedido) return;
      render.initTexture(textura(falta));
      prever();
    }, 30);
  }

  /* ---------- la mano ---------- */

  /** Dónde cae un punto de la pantalla sobre el libro abierto. */
  function enPlano(cx, cy) {
    const r = lienzo.getBoundingClientRect();
    const v = camara.position.clone().set((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2, 0.5).unproject(camara);
    const o = camara.position, k = (GROSOR * 0.6 - o.z) / (v.z - o.z);
    return { x: o.x + (v.x - o.x) * k, y: o.y + (v.y - o.y) * k };
  }
  const anchoHojaPx = () => alto / (2 * Math.tan(camara.fov * PI / 360) * ojo.d) * zoom;

  const dedos = new Map();
  let pellizco = null, ultimoToque = null;

  function acercar(z, p) {
    zoomMeta = z <= 1.02 ? { z: 1, x: 0, y: 0 } : { z, x: p.x - ojo.x, y: p.y - ojo.y };
    pedir();
  }
  const correr = (dx, dy) => {
    const k = 1 / anchoHojaPx();
    zx = entre(zx - dx * k, -1.1, 1.1); zy = entre(zy + dy * k, -0.75, 0.75); zoomMeta = null; pedir();
  };

  function empezar(e) {
    if (e.button) return;
    lienzo.setPointerCapture(e.pointerId);
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dedos.size === 2) {
      const [a, b] = [...dedos.values()];
      soltarHoja(0);
      pellizco = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom };
      arrastre = null;
      return;
    }
    if (dedos.size > 2) return;
    arrastre = { x0: e.clientX, y0: e.clientY, x: e.clientX, t: performance.now(), v: 0, movio: false, p0: enPlano(e.clientX, e.clientY) };
  }

  function mover(e) {
    const d = dedos.get(e.pointerId);
    if (!d) {
      lienzo.style.cursor = destino >= 0 && zonaEn(enPlano(e.clientX, e.clientY)) ? 'pointer' : 'grab';
      return;
    }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    if (pellizco && dedos.size === 2) {
      const [a, b] = [...dedos.values()];
      zoomMeta = null;
      zoom = entre(pellizco.z * Math.hypot(a.x - b.x, a.y - b.y) / pellizco.d, 1, 4);
      correr(dx / 2, dy / 2);
      return;
    }
    const A = arrastre;
    if (!A) return;
    const total = e.clientX - A.x0;
    if (!A.movio && Math.hypot(total, e.clientY - A.y0) < 7) return;
    if (!A.movio) { A.movio = true; if (zoom <= 1.05) agarrar(total < 0); }
    const ya = performance.now();
    A.v = mezcla(A.v, dx / Math.max(1, ya - A.t), 0.5); A.t = ya;
    if (zoom > 1.05) { correr(dx, dy); return; }
    const lleva = A.haciaAdelante ? -total : total;
    if (A.hoja) {
      /* El punto agarrado va donde va el dedo. */
      const p = enPlano(e.clientX, e.clientY);
      A.p = entre(lleva / anchoHojaPx() * A.rinde / (2 * A.hoja.gx), 0.001, 0.999);
      A.hoja.t = A.haciaAdelante ? A.p : 1 - A.p;
      A.hoja.dy = p.y - A.p0.y;
      pedir();
      return;
    }
    A.p = entre(lleva / (anchoHojaPx() * (sola ? 0.95 : 1.7)), 0, 1);
    const t = A.haciaAdelante ? A.p : 1 - A.p;
    if (A.tapa === 'abre') abre = t;
    if (A.tapa === 'cierra') cierra = t;
    pedir();
  }

  /** Decide qué se está moviendo: una hoja, una tapa, o solo la mirada. */
  function agarrar(adelante) {
    const A = arrastre;
    A.haciaAdelante = adelante;
    if (salto || vuelo.length || (abre > 0 && abre < 1) || (cierra > 0 && cierra < 1)) { A.nada = true; return; }
    const era = destino;
    if (adelante) avanzar(); else volver();
    if (destino === era) { A.nada = true; return; }
    A.era = era;
    if (era < 0 || destino < 0) A.tapa = 'abre';
    else if (era > N || destino > N) A.tapa = 'cierra';
    else {
      if (!adelante) base--;
      const { x, y } = A.p0, tocada = adelante ? x > 0 : x < 0 && !sola;
      A.hoja = Object.assign(alaDe(base, adelante ? 0 : 1, 0), { gy: entre(y, -H / 2, H / 2), gx: tocada ? entre(Math.abs(x), 0.6, 1) : 1 });
      /* Si el dedo no está sobre la hoja que se mueve, ella corre más. */
      A.rinde = tocada ? 1 : 1.9;
      vuelo = [A.hoja];
    }
  }

  function soltarHoja(v) {
    const A = arrastre;
    arrastre = null;
    if (!A || A.era == null) return;
    const empuje = A.haciaAdelante ? -v : v;
    if (!((A.p || 0) > (A.hoja ? 0.24 : 0.38) || empuje > 0.35) || empuje < -0.35) { destino = A.era; avisar(); }
    pedir();
  }

  function terminar(e) {
    if (!dedos.delete(e.pointerId)) return;
    if (pellizco) { if (dedos.size < 2) { pellizco = null; if (zoom < 1.12) acercar(1); } return; }
    const A = arrastre;
    if (!A) return;
    if (A.movio || e.type === 'pointercancel') { soltarHoja(A.v); return; }
    arrastre = null;
    tocar(e.clientX, e.clientY);
  }

  function zonaEn(p) {
    if (destino < 0 || destino > N || vuelo.length) return null;
    const izq = p.x < 0, n = caras[izq ? 2 * destino - 1 : 2 * destino];
    if (n == null || Math.abs(p.x) > 1) return null;
    const x = (izq ? p.x + 1 : p.x) * ANCHO, y = (H / 2 - p.y) * ANCHO;
    const z = (paginas[n].zonas || []).find(q => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
    return z && { ...z, n, cx: (izq ? -1 : 0) + (z.x + z.w / 2) / ANCHO, cy: H / 2 - (z.y + z.h / 2) / ANCHO };
  }

  function tocar(cx, cy) {
    const p = enPlano(cx, cy), ya = performance.now();
    const doble = ultimoToque && ya - ultimoToque.t < 320 && Math.hypot(cx - ultimoToque.x, cy - ultimoToque.y) < 30;
    if (zoom > 1.05) { ultimoToque = null; acercar(1); return; }
    if (destino < 0) { avanzar(); return; }
    if (destino > N) { volver(); return; }
    const z = zonaEn(p);
    if (z && z.ir != null) { irAPagina(z.ir); return; }
    if (z && z.reel) { pasarReel(z.n); return; }
    if (z && z.zoom) { acercar(sola ? 1.9 : 1.8, { x: z.cx, y: z.cy }); return; }
    /* Se pasa la hoja desde los bordes; en el medio, dos toques acercan. */
    const r = lienzo.getBoundingClientRect(), u = (cx - r.left) / r.width;
    if (u > 0.76) avanzar();
    else if (u < 0.24) volver();
    else if (doble) { ultimoToque = null; acercar(sola ? 1.8 : 2, p); }
    else ultimoToque = { t: ya, x: cx, y: cy };
  }

  function rueda(e) {
    if (!e.ctrlKey && zoom <= 1.05) return;
    e.preventDefault();
    if (e.ctrlKey) {
      const p = enPlano(e.clientX, e.clientY), z = entre(zoom * Math.exp(-e.deltaY * 0.01), 1, 4);
      const k = 1 - zoom / z;
      zoomMeta = null;
      zx = entre(zx + (p.x - ojo.x - zx) * k, -1.1, 1.1); zy = entre(zy + (p.y - ojo.y - zy) * k, -0.75, 0.75); zoom = z;
      if (z <= 1.02) acercar(1);
      pedir();
    } else correr(-e.deltaX, -e.deltaY);
  }

  lienzo.addEventListener('pointerdown', empezar);
  lienzo.addEventListener('pointermove', mover);
  lienzo.addEventListener('pointerup', terminar);
  lienzo.addEventListener('pointercancel', terminar);
  lienzo.addEventListener('wheel', rueda, { passive: false });

  function medir() {
    const w = lienzo.parentElement.clientWidth, h = lienzo.parentElement.clientHeight;
    if (!w || !h) return;
    ancho = w; alto = h;
    const eraSola = sola, estaba = primera ? inicio : destino > N ? paginas.length : aLaVista(destino)[0] ?? -1;
    sola = w / h < 1.05;
    if (primera || sola !== eraSola) {
      caras = sola ? DE_A_UNA : DE_A_DOS; N = caras.length / 2;
      arrastre = null; reimprimir(); plantar(estaba);
      primera = true;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    render.setPixelRatio(dpr); render.setSize(w, h, false);
    camara.aspect = w / h; camara.updateProjectionMatrix();
    const hojaPx = Math.min(sola ? w : w / 2.12, h / H / 1.13) * dpr;
    const quiero = entre(Math.round(hojaPx * 1.35 / 128) * 128, 896, 1536);
    if (quiero !== anchoTex) {
      anchoTex = quiero;
      reimprimir();
    }
    if (primera) avisar();
    pedir();
  }
  function reimprimir() {
    for (const e of hojas.values()) { e.viva = false; e.tex.dispose(); }
    hojas.clear();
    for (const x of [fijaD, fijaI, ...alas]) for (const m of [x.frente, x.dorso]) m.n = null;
  }
  /* Las luces parpadean de a saltos: no hace falta dibujar todo el tiempo. */
  const guino = adornos && !quieto() ? setInterval(() => { if (!document.hidden) { adornos.guinar(); pedir(); } }, 700) : 0;
  const mirada = new ResizeObserver(medir);
  mirada.observe(lienzo.parentElement);
  medir();

  return {
    avanzar, volver, irAPagina, abrir: () => ir(-1),
    /** Prende o pausa el reel que esté a la vista. Dice si había uno. */
    reel() {
      const n = aLaVista(destino).find(q => paginas[q].reel);
      if (n != null) pasarReel(n);
      return n != null;
    },
    callar() { if (cine) cine.video.pause(); },
    /** La página en la que está abierto, para volver a abrirlo ahí. */
    get pagina() { return destino < 0 ? -1 : destino > N ? paginas.length : aLaVista(destino)[0] ?? 0; },
    soltar() {
      apagar(); document.removeEventListener('visibilitychange', alEsconder);
      muerto = true; clearInterval(guino); cancelAnimationFrame(pedido); clearTimeout(precarga); mirada.disconnect();
      for (const e of hojas.values()) { e.viva = false; e.tex.dispose(); }
      hojas.clear(); render.dispose(); render.forceContextLoss();
    },
    /** Para las pruebas: corre el reloj a mano, sin esperar cuadros. */
    correr(seg) {
      for (let t = 0; t < seg; t += 0.02) { avanzarTiempo(0.02); mirar(0.02); }
      acomodar(); if (adornos) adornos.mover(seg, abre, destino < 0);
      render.render(escena, camara);
    },
  };
}
