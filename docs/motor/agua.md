# Agua animada (`.WATER`)

Cómo ondula `Commandos.exe` el mar: qué lee del MIS, qué hace en cada tick y cómo redibuja la textura. Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce y falta comprobarlo.

## Resumen

El juego no tiene sprites animados para el agua. Redibuja **en su sitio** una textura del WAD del mapa (`MAR0DST.BMP`, 256 × 256) a partir de una copia intacta, una vez por tick. Todos los tiles que usan esa textura cambian a la vez. La deformación es una ondulación senoidal de ±7 píxeles con una fase que avanza `SININC` por tick, más una deriva opcional de `VELINC` píxeles por tick hacia `ANGINC` grados.

| Clave del MIS | Tipo | MAPA0000 | Uso |
| --- | --- | --- | --- |
| `.BMPDST` | nombre | `MAR0DST.BMP` | la textura que se redibuja |
| `.VELINC` | `float` | 0 | deriva, píxeles por tick |
| `.ANGINC` | `float` | 220 | dirección de la deriva, grados |
| `.SININC` | `long` | 1 | avance de la fase por tick |
| `.BMP`, `.BMPSRC` | nombre | `MAR01.BMP`, `MAR0SRC.BMP` | **no los usa el juego**: solo el diálogo del editor (`0x4ae820`). No existen en los datos |

Los 31 tiles de `MAR0DST.BMP` de MAPA0000 están en `BASE`. Otros mapas usan `VELINC` 3–8 (MAPA0001, 0002, 0010, 0011, 0012, 0017) y `SININC` de 0 a 5.

## 1. Carga (observado)

- La carga de la misión (`0x5ada91`, en `FUN_005ad030`) crea un objeto de 0x20 bytes (constructor `FUN_005fef70`), lo guarda en **`mundo+0x1444`** (justo antes del gestor de pisadas, `+0x1448`) y llama al lector `FUN_005ff310` con el bloque `.WATER`.
- El lector lee `BMPDST`, `VELINC`, `ANGINC` y `SININC` (este último a entero con `FUN_006519c0`) y llama a `FUN_005ff240`:
  1. Busca la imagen por nombre en el WAD del mapa (`FUN_00623f70`): índice de la **original**, en `+4`.
  2. La copia en una ranura libre (`FUN_00624bf0` → constructor de copia `FUN_00627e20`): índice de la **copia**, en `+0`.
  3. **Renombra la copia a `OLVIDAME`** ("olvídame"), para que ninguna búsqueda por nombre la encuentre.
  4. Guarda `VELINC` en `+8`, `ANGINC` en `+0xc` y `SININC` en `+0x18`.

Así los tiles siguen apuntando a la original, que es la que se redibuja, y la copia es la fuente intacta.

| Offset | Campo | Inicial |
| --- | --- | --- |
| `+0x00` | índice de la copia (fuente) | −1 |
| `+0x04` | índice de la original (destino, la que pintan los tiles) | −1 |
| `+0x08` | `VELINC` (`float`) | 0 |
| `+0x0c` | `ANGINC` (`float`) | 0 |
| `+0x10`, `+0x14` | deriva acumulada x, y (`float`) | 0 |
| `+0x18` | `SININC` (`int`) | 0 |
| `+0x1c` | fase (`int`) | 0 |

## 2. Tick (observado)

`FUN_005ff190`. Lo llama el frame de la partida `FUN_0059bad0` (`0x59bb9c`) justo después del tick del gestor de pisadas y **solo sin pausa** (bajo la misma comprobación de `global+0x114`):

```
ang  = ANGINC · 0.017453292519943295        // double 0x6dd478
dx  += float(cos(ang) · VELINC)             // +0x10 (cos: FUN_00651ec0, fcos)
dy  += float(sin(ang) · VELINC)             // +0x14 (sin: FUN_00651d90, fsin)
fase += SININC                              // +0x1c
FUN_00629db0(copia, original, fase, { trunc(dx), trunc(dy) })   // _ftol: cvttsd2si
```

`FUN_0059bd80`, otro estado del frame del motor, también llama al tick (`0x59be9c`). No se ha visto en qué situación se usa ese estado.

## 3. Redibujo de la textura (observado)

`FUN_00629db0(fuente, destino, fase, &deriva)`:

1. `FUN_00626cc0` compacta la fuente una sola vez: las filas del BMP del WAD ocupan `ancho + 2` bytes (ver [wad.md](../formatos/wad.md)) y pasan a ocupar `ancho`.
2. Recorre el destino en 16 × 16 bloques de 16 × 16 píxeles. Las cuentas están fijadas para **256 × 256** (`alto >> 4` filas por bloque y `ancho >> 6` grupos de 4 píxeles). Al final de cada fila del último bloque copia los 2 primeros píxeles detrás de la fila, que es el relleno de `ancho + 2`.
3. Cada píxel, con todos los índices en registros de un byte (dan la vuelta en 256):

   ```
   a = dx + c + T[fase + r]        // fila de la fuente
   b = dy + r + T[a + fase]        // columna de la fuente
   destino[r][c] = fuente[a][b]
   ```

   El índice de la fuente es `a·256 + b`: **la fila de la fuente sigue a la columna del destino**, así que la textura sale traspuesta además de ondulada. Con la textura del mar, que es igual en todas las direcciones, no se nota.
4. Trabaja sobre índices de paleta y solo mueve píxeles, sin mezclar colores.

**Tabla `T`** (256 bytes en `0x7d0a10`, `FUN_00629a60` con amplitud 8,0 en `0x6ded98`): `T[i] = trunc(8 · sin aᵢ)` guardado como byte, con `a₀ = 0` y `aᵢ₊₁ = float(aᵢ + 0.02454369328916073)` (el double `0x6fc350`, 2π/256 redondeado a `float`). El redondeo es por truncamiento (control word `0xc00`). Valores de −7 a 7: el pico no llega a 8.

**Solo si se ha pintado** (observado): `FUN_00629db0` no hace nada si el global `0x7d1128` vale 0, y al salir lo pone a 0 y guarda el índice del destino en `0x7d1124`. El dibujo de tiles (`0x635569`, `0x636d23`) lo vuelve a poner a 1 cuando pinta esa textura, y el constructor también. Inferido: es una optimización para no redibujar el agua si no está en pantalla. No cambia lo que se ve, porque la fase avanza igual.

## 4. En el port

- **Assets:** `pnpm convert:mission` lee el bloque con `resolveWater` ([mis.ts](../../src/formats/mis.ts)) y lo guarda en `mission.json` como `water: { texture, velInc, angInc, sinInc }`. Avisa si la textura no está en el WAD o no mide 256 × 256. La imagen ya estaba en el atlas del mapa.
- **Simulación** ([water.ts](../../src/sim/water.ts)): `World` crea el estado con `WaterParams` y ejecuta `stepWater` al final de cada tick, después de envejecer las pisadas. Se para en pausa, sigue la velocidad de depuración y es determinista. Los `float` se imitan con `Math.fround`.
- **Redibujo** ([waterWarp.ts](../../src/engine/map/waterWarp.ts)): `warpWater` es `FUN_00629db0` sobre RGBA, con la misma tabla y la misma trasposición.
- **Dibujo** ([waterLayer.ts](../../src/engine/map/waterLayer.ts)):
  - La textura original se lee del atlas una vez (`extract.pixels`, a resolución 1).
  - El resultado va a un `BufferImageSource` de 256 × 256 con filtrado `nearest`, que solo se sube a la GPU cuando cambian la fase o la deriva.
  - Cada tile de agua es un sprite por trozo de mosaico (`tilePieces`, el mismo cálculo que el horneado), en una capa **debajo** del suelo horneado.
  - En el suelo horneado, esos tiles se pintan con mezcla `erase` en su sitio del orden de `BASE`: dejan un agujero y las orillas, el embarcadero y las rocas que se pintan después siguen encima, también sus píxeles semitransparentes.
- Hasta el primer tick se ve la textura tal como está en el WAD, como en el juego.
- **Interruptor:** "Agua animada" en el panel de depuración (encendido por defecto). Al apagarlo, los tiles vuelven a hornearse con la textura quieta.

Supuestos del port:

- Solo se animan los tiles de la textura que están en polígonos de suelo (`BASE`). En el juego cambian todos los que la usan; en los mapas vistos todos están en `BASE`.
- Una clave numérica que falta vale 0. No se ha mirado qué hace el lector del juego con una clave ausente.

## Direcciones

| Qué | Dirección |
| --- | --- |
| Crear el objeto en la carga de la misión / lector / inicio | `0x5ada91` / `FUN_005ff310` / `FUN_005ff240` |
| Constructor | `FUN_005fef70` |
| Tick | `FUN_005ff190` (desde `0x59bb9c` y `0x59be9c`) |
| Redibujo / compactar la fuente | `FUN_00629db0` / `FUN_00626cc0` |
| Tabla de senos / su dirección | `FUN_00629a60` / `0x7d0a10` |
| Buscar imagen por nombre / copiarla | `FUN_00623f70` / `FUN_00624bf0` |
| Flag de "pintada" / índice del destino | `0x7d1128` / `0x7d1124` |
| `sin` / `cos` del CRT | `FUN_00651d90` / `FUN_00651ec0` |
| Diálogo del editor (lee `BMP` y `BMPSRC`) | `FUN_004ae820` |
