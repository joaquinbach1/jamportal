#!/usr/bin/env python3
"""
Carga la selección de clips para redes de una jam: los pedacitos en el
bucket privado `clips` y la lista en `clip_redes` (db/36-votar-clips.sql).

    PORTALJAM_SERVICE_KEY=… python3 scripts/subir-redes.py <jam-id> <carpeta>

En la carpeta van `redes.json` y `m/<archivo>.mp4` y `.jpg`. Es una lista
con: archivo, quien, tema, texto, tramo y clips (los ids de Drive de los
videos de donde sale). El orden de la lista es el de la página.

Se puede correr de nuevo: actualiza los que ya estaban sin tocar sus
votos. Los que ya no estén en la lista se avisan pero no se borran,
porque se llevarían los votos.
"""
import json
import os
import pathlib
import sys
import urllib.parse
import urllib.request

URL = 'https://qvqrwjzbfenupkqjrhli.supabase.co'


def pedir(camino, clave, cuerpo=None, **cabeceras):
    req = urllib.request.Request(URL + camino, data=cuerpo, method='POST' if cuerpo else 'GET', headers={
        'apikey': clave, 'Authorization': f'Bearer {clave}', **cabeceras})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    jam, carpeta = sys.argv[1], pathlib.Path(sys.argv[2])
    clave = os.environ['PORTALJAM_SERVICE_KEY']
    lista = json.loads((carpeta / 'redes.json').read_text(encoding='utf-8'))

    filas = []
    for i, c in enumerate(lista):
        for ext, tipo in (('mp4', 'video/mp4'), ('jpg', 'image/jpeg')):
            pedir('/storage/v1/object/clips/' + urllib.parse.quote(f"{jam}/redes/{c['archivo']}.{ext}"), clave,
                  (carpeta / 'm' / f"{c['archivo']}.{ext}").read_bytes(),
                  **{'Content-Type': tipo, 'x-upsert': 'true', 'cache-control': '86400'})
        filas.append({'id': f"{jam}/{c['archivo']}", 'jam_id': jam, 'orden': i,
                      'video': f"{jam}/redes/{c['archivo']}.mp4", 'foto': f"{jam}/redes/{c['archivo']}.jpg",
                      **{k: c[k] for k in ('quien', 'tema', 'texto', 'tramo', 'clips')}})

    pedir('/rest/v1/clip_redes?on_conflict=id', clave, json.dumps(filas).encode(),
          **{'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates'})
    estan = json.loads(pedir(f'/rest/v1/clip_redes?jam_id=eq.{urllib.parse.quote(jam)}&select=id', clave))
    sobran = {f['id'] for f in estan} - {f['id'] for f in filas}
    print(f'{len(filas)} clips para redes en {jam}')
    if sobran:
        print('No están en la lista y siguen cargados:', ', '.join(sorted(sobran)))


if __name__ == '__main__':
    main()
