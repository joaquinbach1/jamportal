/* ============================================================
   drivers/postgres.js — la base compartida
   ------------------------------------------------------------
   Es el único driver: la app siempre habla con la base de la banda.
   La interfaz sigue siendo read / write / clear, así que las vistas
   no saben nada de lo que pasa acá abajo.

   Del otro lado ya no hay documentos JSON sino doce tablas. La
   traducción la hace la base: `app_estado()` devuelve el estado
   con la forma que espera store.js, y `guardar_catalogo` /
   `guardar_jam` reciben esa misma forma y la desarman en filas.

   Se sigue mandando de a documentos enteros —el catálogo por un
   lado, cada jam por otro— para que dos personas editando jams
   distintas no se pisen, y se manda solo lo que cambió.

   No usa el SDK de Supabase: habla con su API REST por fetch,
   para que el sitio siga sin dependencias.
   ============================================================ */

export class PostgresDriver {
  constructor({ url, key, auth }) {
    this.url = (url || '').replace(/\/+$/, '');
    this.key = key || '';
    this.auth = auth || null;  // sesión del usuario; sin ella no se ve nada
    this.name = 'nube';
    this.ultimo = new Map();   // id → JSON guardado, para no reescribir de gusto
    this.versiones = new Map();// jamId → versión que leímos, para no pisar a nadie
    this.revision = -1;        // contador de la base, para detectar cambios ajenos
  }

  /**
   * La clave anónima identifica al proyecto; el Bearer identifica a la
   * persona. Las policies miran el segundo: con la clave sola, la base
   * no devuelve ni una fila.
   */
  async cabeceras() {
    const token = this.auth ? await this.auth.token() : null;
    const h = { apikey: this.key, 'Content-Type': 'application/json' };
    // Sin sesión no mandamos Authorization: que la petición entre como
    // anónima y la frene el RLS, en vez de mandar la clave publicable
    // como si fuera un token de persona.
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }

  /** Llama a una función de la base. */
  async rpc(fn, args = {}) {
    const res = await fetch(`${this.url}/rest/v1/rpc/${fn}`, {
      method: 'POST', headers: await this.cabeceras(), body: JSON.stringify(args),
    });
    if (!res.ok) {
      if (res.status === 401) {
        const e = new Error('La sesión venció. Entrá de nuevo.');
        e.sesion = true;            // no es un problema de red: hay que entrar
        throw e;
      }
      if (res.status === 409) {
        const e = new Error('Alguien más editó esto mientras vos lo editabas.');
        e.conflicto = true;
        throw e;
      }
      const detalle = await res.text().catch(() => '');
      throw new Error(`Supabase ${res.status}: ${detalle.slice(0, 200) || res.statusText}`);
    }
    const texto = await res.text();
    return texto ? JSON.parse(texto) : null;
  }

  /**
   * Prueba la conexión y devuelve cuántos temas hay cargados.
   *
   * Cero puede significar dos cosas muy distintas: que la base está
   * vacía, o que estás logueado pero tu mail no está en `miembro` y el
   * RLS te esconde todo. Para separarlas preguntamos por la revisión,
   * que un miembro siempre puede leer.
   */
  async probar() {
    const estado = await this.rpc('app_estado');
    const temas = (estado && estado.songs ? estado.songs.length : 0);
    if (temas) return temas;
    const n = await this.rpc('revision_actual');
    if (n === null) throw new Error('SIN_PERMISO');
    return 0;
  }

  /* ---------- lectura ---------- */
  async read() {
    const estado = await this.rpc('app_estado');
    if (!estado || !Array.isArray(estado.songs) || !estado.songs.length) {
      // Que no venga nada puede ser dos cosas muy distintas: que la base
      // esté recién creada, o que estés logueado pero fuera de `miembro`
      // y el RLS te esconda todo. Confundirlas es peligroso — la app cree
      // que le toca sembrar la base y trata de sobrescribir el repertorio
      // de todos, que es lo que hacía antes de esta comprobación.
      //
      // revision_actual() las separa: un miembro siempre lee un número;
      // alguien fuera de la lista lee null, porque el RLS le tapa la fila.
      const n = await this.rpc('revision_actual');
      if (n === null) {
        const e = new Error('Tu mail no está habilitado en esta base.');
        e.sinPermiso = true;
        throw e;
      }
      return null;   // la base está vacía de verdad: sembrarla es correcto
    }

    // Guardamos lo leído para poder comparar en la próxima escritura.
    this.ultimo.clear();
    for (const [id, doc] of documentos(estado)) this.ultimo.set(id, JSON.stringify(doc));

    this.versiones.clear();
    for (const j of estado.jams || []) this.versiones.set(j.id, j.version ?? null);

    this.revision = await this.rpc('revision_actual');

    return estado;
  }

  /* ---------- escritura ---------- */
  /**
   * @param {object} state
   * @param {Set<string>} [forzar] ids de jam a guardar pisando lo del otro
   */
  async write(state, forzar = null) {
    const docs = documentos(state);
    let ultimaRevision = this.revision;

    /* Si algo falla a mitad de camino, lo que ya se mandó queda anotado
       como escrito y el reintento lo saltea. Eso dejaba sin arreglo el
       caso del tema recién creado: el catálogo se había guardado bien,
       otro lo borró, y la jam fallaba para siempre porque el catálogo
       «no había cambiado» y no se volvía a mandar.

       Después de un error se olvida todo y el próximo guardado manda el
       estado entero. Es una llamada de más en un caso raro, a cambio de
       que el sistema se arregle solo en vez de quedarse trabado. */
    const alFallar = e => {
      if (!e.conflicto) this.ultimo.clear();
      throw e;
    };

    for (const [id, doc] of docs) {
      const json = JSON.stringify(doc);
      if (this.ultimo.get(id) === json) continue;

      if (id === 'catalogo') {
        ultimaRevision = await this.rpc('guardar_catalogo', { c: doc }).catch(alFallar);
      } else {
        // Mandamos la versión que leímos: si en la base hay otra, es que
        // alguien guardó en el medio y la escritura se rechaza.
        const v = this.versiones.get(doc.id);
        const pisar = forzar && forzar.has(doc.id);
        try {
          ultimaRevision = await this.rpc('guardar_jam', {
            j: doc, version_esperada: (pisar || v == null) ? null : v,
          });
        } catch (e) {
          if (e.conflicto) { e.jamId = doc.id; e.jamNombre = doc.nombre; }
          alFallar(e);
        }
        // La base hace version + 1 y solo llegamos acá si coincidían.
        this.versiones.set(doc.id, (v ?? 0) + 1);
      }
      this.ultimo.set(id, json);
    }

    // jams borradas: se les saca la fila
    for (const id of [...this.ultimo.keys()]) {
      if (docs.has(id)) continue;
      ultimaRevision = await this.rpc('borrar_jam', { jid: id.slice(4) });
      this.ultimo.delete(id);
    }

    // Nos quedamos con la revisión que dejó nuestra propia escritura, para
    // que el sondeo no la confunda con un cambio de otro.
    if (typeof ultimaRevision === 'number') this.revision = ultimaRevision;
  }

  /**
   * ¿Alguien más tocó algo? Es un contador, no la base entera.
   * @returns {Promise<boolean>}
   */
  async hayCambiosAjenos() {
    const n = await this.rpc('revision_actual');
    return typeof n === 'number' && n !== this.revision;
  }

  /* ---------- administrar la lista ----------
     La base decide si quien llama puede: estas funciones comprueban por
     su cuenta y devuelven 403 si no. El cliente no gana nada mintiendo. */
  /**
   * Borra una categoría de la tabla.
   *
   * No hace falta una función nueva en la base: los permisos ya dejan
   * borrar filas a quien esté en la banda. Y si algún tema todavía la
   * usa, la clave foránea frena el borrado — que es exactamente lo que
   * queremos, así no queda ningún tema apuntando al vacío.
   */
  async borrarCategoria(nombre) {
    const res = await fetch(
      `${this.url}/rest/v1/categoria?nombre=eq.${encodeURIComponent(nombre)}`,
      { method: 'DELETE', headers: await this.cabeceras() });

    if (!res.ok) {
      const detalle = await res.text().catch(() => '');
      if (res.status === 409 || /foreign key/i.test(detalle)) {
        throw new Error('todavía hay temas en esa categoría');
      }
      throw new Error(`Supabase ${res.status}: ${detalle.slice(0, 160) || res.statusText}`);
    }
  }

  /* notas privadas: el email lo pone la base desde el JWT, no el cliente */
  misNotas()                   { return this.rpc('mis_notas'); }
  guardarNota(jam, song, txt)  { return this.rpc('guardar_nota', { p_jam: jam, p_song: song, p_texto: txt }); }

  /* ---------- los acordes ---------- */
  async cifrasDe(songId) {
    const res = await fetch(`${this.url}/rest/v1/cifra?select=*,cifra_guia(renglon,nombre,nota),cifra_elegida(semitonos)&song_id=eq.${encodeURIComponent(songId)}&order=orden`,
      { headers: await this.cabeceras() });
    if (!res.ok) throw new Error(`Supabase ${res.status}`);
    return res.json();
  }

  /** Corrige los acordes de una versión, si nadie los tocó desde que se
      leyeron (`banda_en`). @returns lo guardado, o null si otro llegó antes */
  async guardarPartes({ song_id, version, banda_en }, partes) {
    const v = encodeURIComponent;
    const res = await fetch(`${this.url}/rest/v1/cifra?song_id=eq.${v(song_id)}&version=eq.${v(version)}`
      + `&banda_en=${banda_en ? 'eq.' + v(banda_en) : 'is.null'}&select=partes_banda,banda_en`, {
      method: 'PATCH', headers: { ...await this.cabeceras(), Prefer: 'return=representation' },
      body: JSON.stringify({ partes_banda: partes, banda_en: new Date().toISOString() }),
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}`);
    const [quedo] = await res.json();
    return quedo || null;
  }

  /** Con qué versión de un tema se queda quien entró, y en qué tono. */
  async elegirCifra({ song_id, version }, semitonos) {
    const res = await fetch(`${this.url}/rest/v1/cifra_elegida?on_conflict=quien,song_id`, {
      method: 'POST', headers: { ...await this.cabeceras(), Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({ song_id, version, semitonos }),
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}`);
  }

  /* ---------- los clips ---------- */
  async clipsDe(jamId) {
    const res = await fetch(
      `${this.url}/rest/v1/clip?select=*,clip_favorito(quien),clip_propuesto(quien,nombre)`
      + `&jam_id=eq.${encodeURIComponent(jamId)}&order=orden`,
      { headers: await this.cabeceras() });
    if (!res.ok) throw new Error(`Supabase ${res.status}`);
    const yo = (this.auth?.email || '').toLowerCase();
    /* De los favoritos la base manda solo los propios (db/34); de las
       propuestas, todas, con quién fue (db/36). */
    return (await res.json()).map(({ clip_favorito: mios, clip_propuesto: p, ...c }) => ({
      ...c, mio: !!mios?.length, proponen: p, propuestas: p.length, propuse: p.some(x => x.quien === yo) }));
  }

  /** Corrige la ficha de un clip y devuelve cómo quedó. Con `cambios` en
      null vuelve a la original; `visto` evita pisar a otro. */
  corregirClip(id, cambios, visto) {
    return this.rpc('corregir_clip', { p_id: id, p_cambios: cambios, p_visto: visto || null });
  }

  marcarFavorito(id, si)       { return this.rpc('marcar_favorito', { p_id: id, p_si: si }); }
  proponerClip(id, si)         { return this.rpc('proponer_clip', { p_id: id, p_si: si }); }
  votarClip(id, si)            { return this.rpc('votar_clip', { p_id: id, p_si: si }); }
  clipsParaRedes(jamId)        { return this.rpc('clips_para_redes', { p_jam: jamId }); }

  /** El bucket es privado: cada miniatura se pide con una dirección que
      vence. @returns {Promise<Map<string, string>>} camino → dirección */
  async firmarMiniaturas(caminos, segundos) {
    if (!caminos.length) return new Map();
    const res = await fetch(`${this.url}/storage/v1/object/sign/clips`, {
      method: 'POST', headers: await this.cabeceras(),
      body: JSON.stringify({ expiresIn: segundos, paths: caminos }),
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}`);
    return new Map((await res.json()).filter(x => x.signedURL)
      .map(x => [x.path, `${this.url}/storage/v1${x.signedURL}`]));
  }

  listarMiembros()             { return this.rpc('listar_miembros'); }
  agregarMiembro(email, admin) { return this.rpc('agregar_miembro', { p_email: email, p_admin: !!admin }); }
  sacarMiembro(email)          { return this.rpc('sacar_miembro', { p_email: email }); }
  setAdmin(email, admin)       { return this.rpc('set_admin', { p_email: email, p_admin: !!admin }); }

  /** Cierra una jam guardando el hash del código, nunca el código. */
  async cerrarJam(jamId, codigo) {
    this.revision = await this.rpc('cerrar_jam', { jid: jamId, codigo });
  }

  /** ¿Este código abre esa jam? La comparación la hace la base. */
  async abrirJam(jamId, codigo) {
    return this.rpc('abrir_jam', { jid: jamId, codigo });
  }

  /**
   * La última versión de esta jam que este navegador escribió o leyó.
   *
   * Es la base para fusionar cuando dos personas guardan a la vez: sin
   * ella no se puede saber si un tema que está en una versión y no en la
   * otra lo agregó uno o lo borró el otro.
   */
  baseDeJam(jamId) {
    const json = this.ultimo.get('jam:' + jamId);
    try { return json ? JSON.parse(json) : null; } catch { return null; }
  }

  /** Acepta la versión que tiene el servidor, para reescribir sobre ella. */
  fijarVersion(jamId, version) {
    this.versiones.set(jamId, version ?? null);
  }

  async clear() {
    await this.rpc('vaciar_todo');
    this.ultimo.clear();
    this.revision = -1;
  }
}

/**
 * Parte el estado en documentos: el catálogo y uno por jam. Es el
 * mismo corte que se manda a la base, así que también es la unidad
 * de comparación para no reescribir lo que no cambió.
 */
function documentos(state) {
  const docs = new Map();
  docs.set('catalogo', {
    version: state.version,
    songs: state.songs,
    cantantes: state.cantantes,
    musicos: state.musicos,
    categorias: state.categorias,
    porConfirmar: state.porConfirmar,
  });
  for (const jam of state.jams || []) docs.set('jam:' + jam.id, jam);
  return docs;
}

/* ---------- lo que hay que correr una vez en Supabase ---------- */
export const PASOS_SQL = [
  { archivo: 'db/01-esquema.sql',     que: 'las tablas, los tipos y los índices' },
  { archivo: 'db/02-vistas.sql',      que: 'lo derivado: historial, músicos, contadores' },
  { archivo: 'db/03-app-estado.sql',  que: 'la función que le arma el estado a la app' },
  { archivo: 'db/04-escritura.sql',   que: 'las funciones de guardado' },
  { archivo: 'db/05-permisos.sql',    que: 'quién puede entrar' },
  { archivo: 'db/10-datos.sql',       que: 'el repertorio y las jams históricas' },
];
