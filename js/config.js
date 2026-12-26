/* ============================================================
   config.js — a qué base apunta la app
   ------------------------------------------------------------
   La clave publicable está pensada para vivir en el navegador:
   no da acceso a nada por sí sola. Identifica al proyecto, y
   nada más. Quién ve qué lo decide el RLS contra la tabla
   `miembro`, con el JWT que devuelve el login.

   Comprobado contra este proyecto: con esta clave y sin sesión,
   la base contesta `permission denied` a todo.

   Si alguien quiere apuntar la app a otro proyecto, lo hace
   desde Datos → Base compartida y eso pisa lo de acá.
   ============================================================ */

export const NUBE = {
  url: 'https://qvqrwjzbfenupkqjrhli.supabase.co',
  key: 'sb_publishable__uhmgdmoIAqP6ar_oJqXFQ_b9GnG_JH',
};

/* Spotify, para armar la playlist de una jam (js/spotify-sync.js).
   El Client ID es público: el flujo es PKCE, sin client secret.
   Vacío = el botón explica cómo configurarlo. Se saca de
   developer.spotify.com/dashboard, con Redirect URI
   https://jamportal.vercel.app/spotify-callback */
export const SPOTIFY_CLIENT_ID = '152653760f7c464ab996b4dc7a3c9707';

/* Entrar con Google, a través de Auth0 (js/auth.js). Los dos datos son
   públicos: es una aplicación de navegador, con PKCE y sin secreto. El
   mismo dominio tiene que estar en Supabase → Authentication →
   Third-Party Auth. */
export const AUTH0 = { dominio: 'portalbosque.us.auth0.com', clientId: 'GymPULPZwqzLqFtlktea1aA1q9QxjXeY' };
