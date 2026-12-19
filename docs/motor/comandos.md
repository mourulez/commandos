# Los comandos: energía, retratos y selección

Los personajes que maneja el jugador. En MAPA0000 son tres: el boina verde (`COMANDO`), el marine (`LANCHERO`) y el conductor (`CONDUC`); otras misiones traen más (la 2, cinco). Todo lo de aquí sirve para cualquier número.

Código: [src/sim/constants.ts](../../src/sim/constants.ts) (`COMMANDOS`), [src/sim/world.ts](../../src/sim/world.ts) (`Unit.energy`), [src/engine/game/selection.ts](../../src/engine/game/selection.ts), [src/engine/game/missionWorld.ts](../../src/engine/game/missionWorld.ts) (quiénes son los comandos), [src/engine/game/gameSession.ts](../../src/engine/game/gameSession.ts), [src/components/squad.ts](../../src/components/squad.ts) y [PortraitCard.vue](../../src/components/PortraitCard.vue). Los gráficos los genera `pnpm convert:ui` ([tools/README.md](../../tools/README.md)).

## Quién es un comando

- **Supuesto:** un personaje de la clase `BICHOALIADO` del MIS (`isCommando`). En MAPA0000 son exactamente los tres; los alemanes son `BICHO` o `PATRULLA`.
- **Observado:** el juego reconoce a cada comando por su **nombre** (`bicho+0x14`, el `.TOKEN` del elemento), no por su ANM. `FUN_005ab7e0` lo busca en la tabla de `0x76bd70`. El conductor se llama `CONDUC` y se dibuja con `MECANIC`; el marine, `LANCHERO` con `LANCHIST`.

## Energía (observado)

`FUN_005ab7e0`, al encontrar el nombre en la tabla de `0x76bd70` (registros de 16 bytes `{nombre, energía, velocidad de correr, …}`):

```
bicho+0x1f0 = energía     // la actual
bicho+0x1f4 = energía     // la máxima
bicho+0x324 = velocidad   // correr, u/tick
```

| Comando | Energía | Correr (u/tick) |
| --- | --- | --- |
| `COMANDO` | 200 | 6,0 |
| `FRANCOT` | 100 | 5,0 |
| `LANCHERO` | 160 | 5,0 |
| `ARTIFIC` | 130 | 5,0 |
| `CONDUC` | 130 | 6,0 |
| `ESPIA` | 160 | 5,0 |
| `PILOTO` | 100 | 5,0 |
| `PRESO` | 100 | 5,0 |

Cada comando empieza con la energía al máximo. En la simulación es `Unit.energy = { current, max }` (enteros). Los demás personajes con `acMuerte` tienen 100 (el constructor del bicho); sin ella, `null`. La quitan los impactos ([muerte.md](muerte.md)): el cuchillo, la bomba y el cepo.

Antes se buscaba la velocidad de correr por el nombre del ANM, y el conductor (`MECANIC`) corría a 5 en vez de a 6. Ahora se busca por el nombre, como el juego.

## La barra de energía (observado)

`ClassVentanaCaras` (vtable `0x6fb93c`, constructor `FUN_0060e8d0`) carga `SANGRE.BMP` (9 × 37, en `GLOBAL.WAD`) en `+0x98` y el marco `MARC0000.RLE` (62 × 44) en `+0x94`. Su método 15 (`FUN_0060c670`) los pinta:

- los marcos, uno cada 65 px (`0x41`);
- por cada comando, con la energía (`[cara+0x3c]` apunta al valor) y la máxima (`cara+0x40`), todo en enteros:

  ```
  pct  = trunc(energía · 100 / máxima)
  alto = trunc(pct · 37 / 100)
  ```

  Si `alto` es 0 no pinta nada. Si no, copia las `alto` **filas de abajo** de `SANGRE.BMP` (origen `y = 37 − alto`) en `x = 47 + 65·i`, `y = 39 − alto`, con 9 de ancho. La barra está pegada abajo y se vacía desde arriba.

Aquí: `energyBarRows` hace la misma cuenta, y la tarjeta enseña esas filas de `SANGRE.BMP` en el hueco del marco, pegadas abajo.

## Los retratos (observado)

`DATOS/RECURSOS/BMPS/SYSTEM/CARAS/<COMANDO>.WAD`: diez BMP de 38 × 38 por comando. `0001` está en blanco y negro, `0002`–`0008` van cogiendo color, `0009` es otro gesto y `0010` es la calavera.

Al arrancar (`0x6d5ba0`), `FUN_005e6fe0` crea un descriptor de `0x4c` bytes por comando (desde `0x7b32b8`, en el orden de la tabla): nombre, dos identificadores, el RLE pequeño, la tabla de la animación, el retrato de muerto y un `5` en `+0x44` cuyo uso no se ha visto.

| Comando | WAD | Prefijo | Muerto |
| --- | --- | --- | --- |
| `COMANDO` | `COMANDO.WAD` | `COM` | `COM0010.BMP` |
| `FRANCOT` | `FRANCOT.WAD` | `FRA` | `FRA0010.BMP` |
| `LANCHERO` | `LANCHERO.WAD` | `LAN` | `LANC0010.BMP` |
| `ARTIFIC` | `ARTIFIC.WAD` | `BOM` | `BOM0010.BMP` |
| `CONDUC` | `CONDUC.WAD` | `MEC` | `MEC0010.BMP` |
| `ESPIA` | `ESPIA.WAD` | `ESP` | `ESP0010.BMP` |
| `PILOTO` | `PILOTO.WAD` | `PIL` | `PIL0010.BMP` |
| `PRESO` | `PRESO.WAD` | `PRI` | `PRI0010.BMP` |

La animación de cada comando es una tabla de 18 nombres (`0x7714a0`, `0x50` bytes por comando, terminada en dos ceros): `0001`…`0008` y después `7 6 7 8 7 6 7 8 7 6 7 8 7 6`. Pasa del blanco y negro al color y luego mueve un poco la cara. El `0009` no sale en ella.

**Supuesto:** un retrato por tick (50 ms), así que la animación dura 0,9 s y se queda en el último (`0006`). No se ha encontrado dónde la cronometra el juego. Sin seleccionar se ve el `0001`, y muerto (energía 0) el `0010`.

## Selección

En el original, el clic selecciona a un comando y Ctrl + clic lo añade. Aquí, en pantalla táctil (nuestro):

- **Pulsación corta** en el retrato o en el cuerpo del comando: selecciona solo a ese.
- **Pulsación larga** (500 ms, `LONG_PRESS_MS`): lo añade a la selección. Si ya estaba, pasa a ser el último.
- El **último seleccionado** es al que siguen la cámara, el estado del panel de depuración y la ruta dibujada.
- Cada vez que se selecciona a uno, la cámara **viaja** hasta él en 350 ms (`CameraGlide`), con el zoom que haya y sin pasar de los bordes del mapa (sin bandas). Un arrastre o un pellizco del jugador la paran. El original salta.
- Los verbos (la postura entre ellos) están en la pila de la derecha: [verbos.md](verbos.md). Cada comando tiene su postura; con varios, la pila enseña la del último y vale para todos.

## Orden a varios comandos (observado)

`ClassSubInterfaceMultiple` (vtable `0x6f9054`) es el interfaz con varios comandos seleccionados. Su método 9 (`FUN_005e40f0`) recorre la lista de seleccionados (`this+0xd80`, entradas de 8 bytes `{id, flags}`) y manda a cada uno **el mismo mensaje con el mismo punto** (`MSGA_MULTIPLEACTUASOBREPUNTO`, o `…DBLCLK` con doble clic). No calcula formación ni desplazamientos. Cada comando lo recibe en su `ClassSubInterfaceAliado` (método 9, `FUN_005e0570`), que lo trata como un clic suyo sobre ese punto.

Así que **no se conservan las distancias entre ellos**: todos van al mismo punto. Su simulador es `SimPeaton`, de prioridad 1, y un peatón no rodea a otro de prioridad 1: por el camino se atraviesan. Al llegar, en cambio, no se quedan uno encima de otro. En la segunda pasada de la física, el parachoques del que ya no pide moverse corrige su velocidad para sacarlo del otro (`ParachoquesPeaton` método 6, [obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)), y se separan hasta quedar tocándose. Aquí se hace igual: `moveTo` al mismo punto para cada seleccionado, y el doble toque los hace correr a todos.

## Interfaz (nuestro)

El original pinta las caras en la banda de arriba, fuera del mapa, con más botones. Aquí es una pila abajo a la izquierda, flotando sobre el mapa, en espejo de la de verbos ([verbos.md](verbos.md)) y dentro de los márgenes seguros (`env(safe-area-inset-*)`):

- una tarjeta por comando, en el orden de `.INFOCARAS` del MIS (MAPA0000: `COMANDO`, `LANCHERO`, `CONDUC`) y, si falta alguno, en el de la tabla del juego (`COMANDO`, `FRANCOT`, `LANCHERO`, `ARTIFIC`, `CONDUC`…). Que `.INFOCARAS` sea el orden en pantalla es inferido ([verbos.md](verbos.md));
- el marco es el del juego, `MARC0000.RLE` (62 × 44), con un cambio. El juego lo pegaba al borde de arriba de la pantalla: arriba solo tiene una fila y abajo una franja biselada de 5 (la 39 y el bisel de las 40–43). Flotando sobre el mapa se veía cortado, así que `pnpm convert:ui` (`mirrorBottomStrip`, [tools/frame.ts](../../tools/frame.ts)) cambia la fila de arriba por esa franja en espejo: queda de 62 × 48 y simétrico. El retrato llena exactamente su ventana de 38 × 38, en (6, 5), y la barra va en (47, 6) con 9 × 37: el mismo sitio que la pinta `FUN_0060c670` (6, 2 en el original), bajado con la ventana;
- las tarjetas van pegadas, sin hueco: el marco ya hace de borde. El original las separaba 3 px en horizontal (65 − 62);
- el tamaño (`stackScale`, [src/components/stackLayout.ts](../../src/components/stackLayout.ts)): el mismo para retratos y verbos. Como mucho 4/3 de píxel CSS por píxel del marco en pantalla táctil (tarjetas de 72 px en un iPad) y 2 en escritorio (96 px); si no caben los 7 verbos que puede llegar a tener un comando (o los retratos, bajo los botones de arriba), justo la escala que los llena, aunque sea fraccionaria: 48 px en un Android de 360 px de alto, 57 en uno de 423. El pixel art (marcos, retratos y barra) se pinta entonces con *sharp bilinear*, como el mapa ([src/components/sharp.ts](../../src/components/sharp.ts)): una copia ampliada por bloques al número entero siguiente que el navegador reduce con filtrado lineal, así que cada píxel es un bloque igual y nítido. No depende de cuántos verbos tenga el seleccionado. Los márgenes son de 12 px, o los seguros si son mayores.

## Muerte

Un comando muere como cualquiera con `acMuerte` ([muerte.md](muerte.md)): en el port, solo con la explosión de una bomba (el zapador que no se aleja), que es muerte instantánea y no dice nada; `DI` sale con la muerte por daño. **Nuestro**, lo mínimo:

- sale de la selección en cuanto empieza a morir, y no se puede volver a seleccionar (ni con el retrato ni tocándolo); la simulación ignora sus órdenes;
- su retrato es el de muerto (`0010`, energía 0) y su barra queda vacía; su pila de verbos, vacía (ya no está seleccionado);
- sus sonidos unidos (el buzo, el señuelo encendido que lleve) se apagan, y lo que llevaba (barril, cuerpo) cae a su lado;
- no hay fin de misión.

## Voces

Al seleccionar a uno solo y al mandarlo andar, el comando habla: [voces.md](voces.md).

## Abierto

- Dónde cronometra el juego la animación de los retratos, y qué es el `5` de `+0x44` del descriptor.
- Si `.INFOCARAS` es de verdad el orden en que el juego pone las caras (inferido).
- **En el juego:** cómo quedan los comandos que llegan al mismo punto. Según el código, separados por la segunda pasada de la física.
