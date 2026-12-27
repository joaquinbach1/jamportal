#!/usr/bin/env python3
"""
Carga en la tabla `cifra` (db/42-cifras.sql) los acordes que trajo
scripts/traer-cifras.js.

    PORTALJAM_SERVICE_KEY=… python3 scripts/subir-cifras.py cifras.json

Se puede correr de nuevo: pisa las versiones que ya estaban y no borra
ninguna.
"""
import json
import os
import sys
import urllib.request

URL = 'https://qvqrwjzbfenupkqjrhli.supabase.co'


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    clave = os.environ['PORTALJAM_SERVICE_KEY']
    with open(sys.argv[1], encoding='utf-8') as f:
        filas = json.load(f)
    req = urllib.request.Request(
        f'{URL}/rest/v1/cifra?on_conflict=song_id,version', data=json.dumps(filas).encode(), method='POST',
        headers={'apikey': clave, 'Authorization': f'Bearer {clave}', 'Content-Type': 'application/json',
                 'Prefer': 'resolution=merge-duplicates'})
    urllib.request.urlopen(req, timeout=60).read()
    print(f"{len(filas)} versiones de {len({x['song_id'] for x in filas})} temas")


if __name__ == '__main__':
    main()
