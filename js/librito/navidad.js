/* ============================================================
   librito/navidad.js — el libro en las fiestas
   ------------------------------------------------------------
   Del 8 de diciembre al 6 de enero la alfombra es un buzo navideño, hay
   una guirnalda de luces alrededor del libro y en la tapa nieva. El resto
   del año no se carga nada de esto: sale solo.
   ============================================================ */

export function esNavidad(hoy = new Date()) {
  const m = hoy.getMonth(), d = hoy.getDate();
  return (m === 11 && d >= 8) || (m === 0 && d <= 6);
}

/* ---------- el buzo ---------- */

const PUNTOS = {
  reno: [
    '#..#......#..#',
    '#.##......##.#',
    '####......####',
    '.##........##.',
    '..##......##..',
    '...###..###...',
    '....######....',
    '..##########..',
    '.############.',
    '....##..##....',
    '....######....',
    '....######....',
    '.....#oo#.....',
    '.....#oo#.....',
    '......##......',
  ],
  guitarra: [
    '.....##.....',
    '....####....',
    '.....##.....',
    '.....##.....',
    '.....##.....',
    '.....##.....',
    '.....##.....',
    '.....##.....',
    '...##oo##...',
    '..###oo###..',
    '..##.oo.##..',
    '...######...',
    '..###oo###..',
    '.###o..o###.',
    '.###o..o###.',
    '.####oo####.',
    '..########..',
    '...######...',
  ],
  copo: [
    '......#......',
    '....#.#.#....',
    '.....###.....',
    '.#....#....#.',
    '..#...#...#..',
    '...##.#.##...',
    '#.#..###..#.#',
    '.##########..',
    '#.#..###..#.#',
    '...##.#.##...',
    '..#...#...#..',
    '.#....#....#.',
    '.....###.....',
    '....#.#.#....',
    '......#......',
  ],
  pino: [
    '......o......',
    '.....ooo.....',
    '......#......',
    '.....###.....',
    '....#####....',
    '...##o####...',
    '.....###.....',
    '....#####....',
    '...####o##...',
    '..#########..',
    '....#####....',
    '...##o####...',
    '..#######o#..',
    '.###########.',
    '.....ooo.....',
    '.....ooo.....',
  ],
};
const LANA = { rojo: '#7d1a1e', verde: '#17382a', crudo: '#c9b994', oro: '#b5803a' };

export function TEJIDO(g, W, H) {
  const punto = (x, y, c, w = 1, h = 1) => { g.fillStyle = LANA[c]; g.fillRect(x, y, w, h); };
  const figura = (nombre, x, y, c1, c2) => PUNTOS[nombre].forEach((fila, j) => [...fila].forEach((q, i) => {
    if (q !== '.') punto(x + i, y + j, q === '#' ? c1 : c2);
  }));
  punto(0, 0, 'rojo', W, H);
  /* Las franjas salen del medio para los dos lados, así las que se ven
     por arriba y por abajo del libro quedan parejas. */
  const franja = (y, n) => {
    const verde = n % 2 === 0;
    punto(0, y, verde ? 'verde' : 'rojo', W, 26);
    const nombres = verde ? ['copo', 'pino'] : ['reno', 'guitarra'];
    for (let i = 0, x = 7; x < W; x += 23, i++) {
      const q = nombres[i % 2], P = PUNTOS[q];
      figura(q, x, y + Math.round((26 - P.length) / 2), q === 'pino' ? 'oro' : 'crudo', q === 'reno' || q === 'pino' ? 'crudo' : 'oro');
    }
  };
  const guarda = y => {
    punto(0, y, 'crudo', W, 9);
    for (let x = 0; x < W; x += 6) {
      for (let k = 0; k < 4; k++) { punto(x + k, y + 1 + k, 'rojo'); punto(x + 6 - k, y + 1 + k, 'rojo'); }
      punto(x, y + 6, 'verde', 1, 2); punto(x + 3, y + 7, 'verde', 1, 1);
    }
  };
  const medio = H / 2;
  for (let n = 0; n < 6; n++) {
    franja(medio + 4 + n * 35, n); guarda(medio + 30 + n * 35);
    franja(medio - 30 - n * 35, n); guarda(medio - 39 - n * 35);
  }
  punto(0, medio - 4, 'crudo', W, 8);
}

/* ---------- la tapa ---------- */

/** Nieve acumulada arriba de cada letra: el título en blanco, corrido
    hacia arriba, y encima va el rojo. */
export function nevarLetras(g, titulo) {
  for (const [x, y] of [[0, -15], [-3, -12], [3, -11], [0, -7]]) {
    g.save(); g.translate(x, y); titulo(g, '#f3f6f8'); g.restore();
  }
}

/* ---------- las luces, el gorro y la nieve ---------- */

const COLORES = ['#ff3b30', '#ffc21a', '#2fd06a', '#3f8cff'];
const azar = n => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v); };

export function adornar({ T, escena, tapa, H, quieto }) {
  const redondo = (dentro, fuera) => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), d = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    d.addColorStop(0, dentro); d.addColorStop(0.35, fuera); d.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = d; g.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
  };

  /* El cable da la vuelta al libro, flojo, con un foquito cada tanto. */
  const X = 1.16, Y = H / 2 + 0.135, puntas = [];
  const lado = (x0, y0, x1, y1, n) => {
    for (let i = 0; i < n; i++) {
      const t = i / n, k = puntas.length, flojo = (azar(k) - 0.5) * 0.05 + (k % 2 ? 0.028 : -0.028);
      puntas.push(new T.Vector3(x0 + (x1 - x0) * t + (y0 === y1 ? 0 : flojo), y0 + (y1 - y0) * t + (y0 === y1 ? flojo : 0), -0.008));
    }
  };
  lado(-X, Y, X, Y, 15); lado(X, Y, X, -Y, 9); lado(X, -Y, -X, -Y, 15); lado(-X, -Y, -X, Y, 9);
  const cable = new T.CatmullRomCurve3(puntas, true);
  const hilo = new T.Mesh(new T.TubeGeometry(cable, 260, 0.0052, 5, true), new T.MeshLambertMaterial({ color: '#0d2417' }));
  hilo.castShadow = true;
  escena.add(hilo);

  const foquito = new T.SphereGeometry(0.0155, 10, 8), brillo = new T.PlaneGeometry(0.21, 0.21), halo = redondo('rgba(255,255,255,.95)', 'rgba(255,255,255,.3)');
  const luces = COLORES.map(color => ({
    vidrio: new T.MeshBasicMaterial({ color }),
    halo: new T.MeshBasicMaterial({ color, map: halo, transparent: true, blending: T.AdditiveBlending, depthWrite: false }),
  }));
  const CUANTAS = 64;
  for (let i = 0; i < CUANTAS; i++) {
    const p = cable.getPointAt(i / CUANTAS), l = luces[i % luces.length], fuera = i % 2 ? 0.02 : -0.02;
    const b = new T.Mesh(foquito, l.vidrio), h = new T.Mesh(brillo, l.halo);
    b.scale.set(1, 1.35, 1); b.position.set(p.x, p.y + fuera, 0.006);
    h.position.set(p.x, p.y + fuera, 0.026);
    escena.add(b, h);
  }
  let turno = 0;
  const guinar = () => {
    turno++;
    luces.forEach((l, i) => {
      const prendida = (i + turno) % 4 !== 0;
      l.halo.opacity = prendida ? 0.85 : 0.12;
      l.vidrio.color.set(COLORES[i]).multiplyScalar(prendida ? 1 : 0.35);
    });
  };
  guinar();

  /* El gorro cuelga de la esquina de la tapa y se va cuando se abre. */
  const gorro = new T.Group();
  const pano = new T.ConeGeometry(0.15, 0.4, 28, 14, true), pos = pano.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) + 0.2) / 0.4;                 // la punta se cae para un costado
    pos.setX(i, pos.getX(i) + 0.2 * t * t * t); pos.setY(i, pos.getY(i) - 0.15 * t * t * t);
  }
  pano.computeVertexNormals();
  gorro.add(new T.Mesh(pano, new T.MeshLambertMaterial({ color: '#c4141d', side: T.DoubleSide })));
  const piel = new T.MeshLambertMaterial({ color: '#f4f1ea' }), bolita = new T.SphereGeometry(0.036, 12, 10);
  for (let i = 0; i < 22; i++) {
    const a = i / 22 * Math.PI * 2, m = new T.Mesh(bolita, piel);
    m.position.set(Math.cos(a) * 0.148, -0.2 + (azar(i) - 0.5) * 0.012, Math.sin(a) * 0.148);
    m.scale.setScalar(0.92 + azar(i + 40) * 0.25); gorro.add(m);
  }
  const pompon = new T.Mesh(new T.SphereGeometry(0.052, 14, 12), piel);
  pompon.position.set(0.2, 0.05, 0); gorro.add(pompon);
  gorro.children.forEach(m => { m.castShadow = true; m.receiveShadow = true; });
  gorro.position.set(0.09, H / 2 + 0.05, 0.02); gorro.rotation.set(0.25, 0, 0.5); gorro.scale.set(1, 1, 0.5);
  tapa.add(gorro);

  /* La nieve cae solo sobre la tapa: con el libro abierto molesta para leer. */
  const copo = new T.PlaneGeometry(1, 1), mNieve = new T.MeshBasicMaterial({ map: redondo('#fff', 'rgba(255,255,255,.55)'), transparent: true, depthWrite: false });
  const copos = Array.from({ length: quieto() ? 0 : 70 }, (_, i) => {
    const m = new T.Mesh(copo, mNieve);
    m.scale.setScalar(0.012 + azar(i + 7) * 0.022);
    m.d = { x: -0.35 + azar(i) * 1.7, y: -1.3 + azar(i + 200) * 2.6, z: 0.25 + azar(i + 300) * 0.5, v: 0.12 + azar(i + 400) * 0.14, f: azar(i + 500) * 6 };
    escena.add(m);
    return m;
  });
  let t = 0, cuanta = 1;

  return {
    guinar,
    /** Devuelve si queda algo en movimiento. */
    mover(dt, abre, enTapa) {
      gorro.visible = abre < 0.5;
      gorro.position.y = H / 2 + 0.05 + abre * 1.6;
      cuanta = Math.max(0, Math.min(1, cuanta + (enTapa ? dt : -dt) * 1.4));
      mNieve.opacity = cuanta * 0.9;
      t += dt;
      for (const m of copos) {
        m.visible = cuanta > 0;
        m.d.y -= m.d.v * dt; if (m.d.y < -1.3) m.d.y = 1.3;
        m.position.set(m.d.x + Math.sin(t * 0.8 + m.d.f) * 0.04, m.d.y, m.d.z);
      }
      return copos.length > 0 && cuanta > 0;
    },
  };
}
