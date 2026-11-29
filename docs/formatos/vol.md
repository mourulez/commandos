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
- **Contrastado con el ejecutable** ([ejecutable.md](ejecutable.md)): el juego lee cada línea con `sscanf` y estos formatos, así que todos los números son enteros (también `brillo`):
  `MAPDIMXY %l,%l` · `MAPTABPOLYS %x` · `POLY %s,%l,%l,%l,%l,%l,%l` · `POLYRAMPA %s,%l,%l,%l,%l,%l,%l,%l` · `POLYZOOM %s,%l,%l,%l,%l,%l,%l,%l` · `POINT %l,%l` · `RADIO %l` · `EXTRAINFO %l,%l,%l,%l,%l,%l,%l,%l` · `TILE %l,%l,%l,%l,%l,%l,%l,%s,%s` · `EXTRASPRITE %s`.
- `MAPTABPOLYS` admite un argumento hexadecimal que ningún VOL del juego trae; no afecta al parser.
- Nombres con significado: `BASE` (suelo), `ARBOLnn` / `ARBOLnnS` (árbol / su sombra), `CASAnn[A|B…]`, `AGUA`, `*.EXP1` (explosión), `NONAME`.

### TILE

- `x,y`: destino en píxeles de pantalla. **`y = -1` se pinta en `y = 0`.** Otros negativos (hasta −103 en `y`, −82 en `x`) se pintan tal cual: son sprites que asoman por el borde.
- `ancho,alto`: tamaño del rectángulo de destino.
- `offX,offY`: recorte dentro del sprite.
- En texturas `.BMP` el rectángulo puede ser mayor que la textura: **se repite en mosaico** empezando en `(offX mod ancho, offY mod alto)`. En MAPA0000, 157 tiles BMP se salen de su textura. El manejador de `TILE` del juego hace esa misma normalización (`offX mod anchoTextura`, pasado a positivo) cuando la textura es de mosaico; después recorta un ancho a `anchoTextura − offX`, sin saber aún si es el de origen o el de destino.
- `brillo`: 0 normal, +20 blanco, −20 negro. En MAPA0000 siempre vale 0.
- Prefijo `-` en el nombre del sprite → oculto (estado tras una destrucción). **No se pinta.** El guion forma parte del nombre en el WAD.
- `TRANSF`: `X` = espejo horizontal; `Y` = volteo vertical; `L` = explosión o luz (en MAPA0000 solo lo llevan tiles ocultos).

### `TRANSF` — confirmado (ejecutable)

El juego recorre **todos los caracteres** de `TRANSF` y, en cualquier posición, activa un bit de dibujo (distingue mayúsculas):

| Carácter | Bit de dibujo |
| --- | --- |
| `L` | `0x08` |
| `X` | `0x10` |
| `Y` | `0x20` |

Son los mismos bits que salen de `flags` en el [ANM](anm.md#flags--confirmado-ejecutable): `X` es el espejo del bit 0 y **`L` es la misma marca que el bit 1 de `flags`**.

Nuestro parser lo lee por posición (`X` en la 1.ª, `Y` en la 2.ª, `L` en la 3.ª), y con los datos reales da lo mismo. En los 42 VOL solo aparecen estos valores: `"   "` 30 576, `"  L"` 7497, `"X  "` 3452, `"XY "` 1144, `" Y "` 952 y `"X L"` 19.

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

## Orden de dibujado — v2 por huellas (el algoritmo original sigue sin conocerse)

Cada `POLY` es un **volumen**: una huella en el suelo (sus `POINT`, o un círculo de `RADIO` alrededor del centro) extruida por su altura. Lo confirma el tutorial de herbert3000: el punto rojo del polígono (su centro) se coloca "donde el objeto toca el suelo", los puntos de la tienda van en las esquinas de su base y se les da un `HEIGHT`, y al árbol se le da `RADIO` y `HEIGHT`. El tutorial nunca fija un orden a mano: lo calcula el motor.

Las entidades de la misión entran en el mismo orden como volúmenes, con su huella de colisión (ver [entidades.md](entidades.md)).

[sortPolys.ts](../../src/engine/map/sortPolys.ts), para cada par de polígonos cuyos sprites se solapan en pantalla:

1. Si sus huellas, en el rango de x que comparten, están separadas en y, va delante la que queda más al sur (y de mundo mayor). Se deduce de la proyección: x de pantalla = x de mundo y la cámara mira al norte desde el sur.
2. Un volumen plano (altura 0: sombras `ARBOLnnS`, `SBAR*`, `SRAD*`) nunca tapa a uno con altura: una superficie en el suelo no puede ocultar lo que está de pie sobre ella.
3. Si no (huellas solapadas en planta, sin x en común, sin huella), no hay restricción.

Las restricciones se aplican con un orden topológico que, cuando puede elegir, toma el `cy` (centro Y de mundo) menor: el criterio de la v1. `BASE` va siempre primero; dentro de un polígono, los tiles en el orden del fichero.

En MAPA0000: 310 pares ordenados por geometría, 0 ciclos. Frente a la v1 (solo `cy`) cambian 43 pares con píxeles solapados, revisados uno a uno:

- **Muro `MURO0000-0002` y rocas `ROC10011`** (fallo encontrado en el visor): el muro es largo y diagonal, así que su centro (`cy` 2752) queda más al sur que el de las rocas (2743) y la v1 lo pintaba encima. En toda la x que comparten, la huella del muro está al norte de la de las rocas (p. ej. en x = 348: muro 2647–2681, rocas 2682–2828), así que las rocas van delante.
- **Otros 4 pares de rocas**: uno pierde un corte recto que tenía; los otros tres quedan neutros.
- **~33 árboles con su volumen plano `ARBOLnnS`**, y sombras de casas, la radio y rocas: la v1 pintaba la sombra encima de la base del tronco o del objeto, porque su centro está 1–2 unidades más al sur. Ahora quedan debajo.

`mapa0000_render_prueba.jpg` se hizo con la v1, así que no sirve para validar el orden. La validación definitiva sería comparar con capturas del juego. Para buscar casos dudosos: capa "Contornos VOL" + "Info de tile al tocar".

## CHOQxxxx.VOL

Mismo formato. Son obstáculos pequeños (troncos…) que repiten tiles que ya están en MAPA0000.VOL. Solo se usa como capa de depuración (contornos); sus tiles no se pintan. `CHOQ0000.VOL` usa `ARB20001.RLE`, que no está en `FASE0000.WAD` (no importa porque no se pinta).

## Abierto

- Si la altura desplaza la proyección, y el offset exacto. **La Z sí:** las partículas del juego proyectan `Δy = Δy·cos 50° − Δz·sin 50°`, y las entidades usan una matriz de cámara que probablemente lleva los mismos coeficientes ([ejecutable-gameplay.md](../motor/ejecutable-gameplay.md#5-reglas-de-paso-sobre-el-sec)).
- Escala real de `brillo` (el visor supone que ±20 es un 20 % hacia blanco o negro).
- Qué hace al pintar el bit `0x08` (`L`; el visor lo pinta en modo aditivo). Es el mismo bit que el 1 de `flags` en el ANM.
- Uso de `RADIO`, `EXTRAINFO` y `EXTRASPRITE`.
- `-EXPLO00.RLE` (tiles ocultos de `ARBOL27EXP1`) no está en `FASE0000.WAD`; vendrá de otro WAD.
