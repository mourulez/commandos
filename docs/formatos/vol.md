# VOL: volúmenes estáticos de un mapa

`DATOS/MISIONES/MAPAxxxx.VOL` (y `CHOQxxxx.VOL`, mismo formato). Texto Latin-1 con CRLF; `;` empieza un comentario.

Código: [src/formats/vol.ts](../../src/formats/vol.ts). Los recuentos que declara cada polígono se comprueban: si sobra o falta un `POINT` o un `TILE`, el parser falla con el número de línea. Lee los 42 VOL del juego.

## Estructura — confirmado

```
{
MAPDIMXY ancho,alto            tamaño del mapa en píxeles de pantalla (MAPA0000: 1453×2450)
MAPTABPOLYS
{
  POLY "nombre",cx,cy,cz,altura,nVert,nTiles
  POLYRAMPA "n",cx,cy,cz,altura,alturaFinal,nVert,nTiles
  POLYZOOM "n",cx,cy,cz,zoom,altura,nVert,nTiles
    POINT x,y                  nVert líneas, relativas al centro, coordenadas de mundo
    RADIO r                    opcional
    EXTRAINFO a,b,c,d,e,f,g,h  opcional: 8 ids de escombros para destrucciones (sin uso todavía)
    TILE x,y,ancho,alto,offX,offY,brillo,"SPRITE","TRANSF"   nTiles líneas
}
EXTRASPRITE "NOMBRE.RLE"       opcional, fuera del bloque de polígonos (no aparece en MAPA0000)
}
```

- MAPA0000: 188 polígonos (186 `POLY` + 2 `POLYRAMPA`), 1549 `TILE` (885 de `BASE`, 481 ocultos). `POLYZOOM` aparece en MAPA0006 y MAPA0020.
- Nombres con significado: `BASE` (suelo), `ARBOLnn` / `ARBOLnnS` (árbol / su sombra), `CASAnn[A|B…]`, `AGUA`, `*.EXP1` (explosión), `NONAME`.

### TILE

- `x,y`: destino en píxeles de pantalla. **`y = -1` se pinta en `y = 0`.** Otros negativos (hasta −103 en `y`, −82 en `x`) se pintan tal cual: son sprites que asoman por el borde.
- `ancho,alto`: tamaño del rectángulo de destino.
- `offX,offY`: recorte dentro del sprite.
- En texturas `.BMP` el rectángulo puede ser mayor que la textura: **se repite en mosaico** empezando en `(offX mod ancho, offY mod alto)`. En MAPA0000, 157 tiles BMP se salen de su textura.
- `brillo`: 0 normal, +20 blanco, −20 negro. En MAPA0000 siempre vale 0.
- Prefijo `-` en el nombre del sprite → oculto (estado tras una destrucción). **No se pinta.** El guion forma parte del nombre en el WAD.
- `TRANSF`, leído por posición de carácter: `X` en la 1.ª = espejo horizontal; `Y` en la 2.ª = volteo vertical; `L` en la 3.ª = explosión o luz (en MAPA0000 solo lo llevan tiles ocultos).

### Espejo + recorte — confirmado en esta implementación

**El recorte `offX,offY` se mide sobre el sprite ya volteado.** En coordenadas del sprite original, la columna de origen de un tile con `X` es `anchoTextura − offX − ancho` (lo mismo en vertical con `Y`). Para los BMP en mosaico, se repite la textura volteada.

Prueba: recortando antes de voltear quedaban 4463 píxeles sin cubrir en MAPA0000, en franjas verticales junto a tiles con `"X  "` y recorte (p. ej. `PANT0007.RLE`, 32 de 100 px de ancho). Midiendo el recorte sobre el sprite volteado quedan 9, todos en los bordes del mapa.

### Coordenadas mundo → pantalla — confirmado (aproximado)

`POLY`, `POINT` y el SEC están en coordenadas de mundo:

```
pantallaX = mundoX
pantallaY ≈ mundoY · 0,6428 + 7,7      (0,6428 = cos 50°)
```

El 7,7 sale de encajar el polígono `BASE` con `MAPDIMXY`. Con esta fórmula el navmesh SEC encaja sobre orillas, islas, rocas y el embarcadero. Código: [projection.ts](../../src/engine/map/projection.ts).

## Orden de dibujado — abierto (v1 que funciona)

[sortPolys.ts](../../src/engine/map/sortPolys.ts): primero `BASE`, después el resto de polígonos ordenados por `cy` (centro Y de mundo) ascendente, con el orden del fichero en los empates; dentro de un polígono, los tiles en el orden del fichero. Con eso MAPA0000 coincide a simple vista con el render de referencia: casas, árboles, rocas, muro, carretera y embarcaderos.

No he encontrado casos mal ordenados en MAPA0000 comparando con `mapa0000_render_prueba.jpg`, pero la comparación es visual y a escala reducida. Para buscarlos: capa "Contornos VOL" (marca el centro de cada polígono) + "Info de tile al tocar". El algoritmo original no se conoce.

## CHOQxxxx.VOL

Mismo formato. Son obstáculos pequeños (troncos…) que repiten tiles que ya están en MAPA0000.VOL. Solo se usa como capa de depuración (contornos); sus tiles no se pintan. `CHOQ0000.VOL` usa `ARB20001.RLE`, que no está en `FASE0000.WAD` (no importa porque no se pinta).

## Abierto

- Si la Z o la altura desplazan la proyección, y el offset exacto.
- Escala real de `brillo` (el visor supone que ±20 es un 20 % hacia blanco o negro).
- Qué indica exactamente `L` (el visor lo pinta en modo aditivo).
- Uso de `RADIO`, `EXTRAINFO` y `EXTRASPRITE`.
- `-EXPLO00.RLE` (tiles ocultos de `ARBOL27EXP1`) no está en `FASE0000.WAD`; vendrá de otro WAD.
