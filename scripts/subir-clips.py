#!/usr/bin/env python3
"""
Carga los clips de una jam: la ficha de cada uno en la tabla `clip` y la
miniatura en el bucket privado `clips` (db/30-clips.sql).

    PORTALJAM_SERVICE_KEY=… python3 scripts/subir-clips.py <jam-id> <carpeta>

En la carpeta van `clips.json` y `m/<archivo>.jpg`. Es una lista con:
id (del video en Drive), archivo, muestra, canta, estado, tambien, otros,
tema, mood, momentos [{seg, tipo, texto}], reel, puntaje y motivo.

Se puede correr de nuevo: pisa lo que había de esos mismos videos, menos
las fichas que alguien ya corrigió en la app (db/31). Los
clips son datos de la banda, con caras y nombres: no van al repo.
"""
import json
import os
import pathlib
import sys
import urllib.parse
import urllib.request

URL = 'https://qvqrwjzbfenupkqjrhli.supabase.co'
CAMPOS = ('id', 'archivo', 'muestra', 'canta', 'estado', 'tambien', 'otros', 'tema',
          'mood', 'momentos', 'reel', 'puntaje', 'motivo')


def pedir(camino, cuerpo, clave, **cabeceras):
    req = urllib.request.Request(URL + camino, data=cuerpo, method='POST', headers={
        'apikey': clave, 'Authorization': f'Bearer {clave}', **cabeceras})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    jam, carpeta = sys.argv[1], pathlib.Path(sys.argv[2])
    clave = os.environ['PORTALJAM_SERVICE_KEY']
    clips = json.loads((carpeta / 'clips.json').read_text(encoding='utf-8'))

    req = urllib.request.Request(
        f'{URL}/rest/v1/clip?jam_id=eq.{urllib.parse.quote(jam)}&revisado_en=not.is.null&select=id',
        headers={'apikey': clave, 'Authorization': f'Bearer {clave}'})
    with urllib.request.urlopen(req, timeout=60) as r:
        corregidos = {f['id'] for f in json.load(r)}

    filas = []
    for i, c in enumerate(clips):
        if c['id'] in corregidos:
            continue
        foto = carpeta / 'm' / f"{c['archivo']}.jpg"
        camino = f"{jam}/{c['archivo']}.jpg" if foto.exists() else ''
        if camino:
            pedir('/storage/v1/object/clips/' + urllib.parse.quote(camino), foto.read_bytes(), clave,
                  **{'Content-Type': 'image/jpeg', 'x-upsert': 'true', 'cache-control': '86400'})
        filas.append({**{k: c[k] for k in CAMPOS}, 'jam_id': jam, 'orden': i, 'miniatura': camino})

    pedir('/rest/v1/clip?on_conflict=id', json.dumps(filas).encode(), clave,
          **{'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates'})
    print(f"{len(corregidos)} ya corregidos a mano, sin tocar")
    print(f"{len(filas)} clips en {jam}, {sum(bool(f['miniatura']) for f in filas)} con miniatura")


if __name__ == '__main__':
    main()
