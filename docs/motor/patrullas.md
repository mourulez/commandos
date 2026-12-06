# Soldados con ruta (`acPatrulla`)

Cómo recorre un soldado su ruta en el original: la acción `acPatrulla` de los `BAP2` (`.AcPatrulla [ acPatrulla [ .PATRULLA [ … ] ] ]` en el MIS). Las patrullas de grupo (`.PATRULLAS`) comparten el formato de ruta, pero las mueven otras clases (`AcpSargento`, `AcpPatrullero`); ver [entidades.md](../formatos/entidades.md#patrullas--confirmado-ejecutable). Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce y falta comprobarlo.

## La ruta (`FUN_00516780`, observado)

`ClassAcPatrulla` (vtable `0x6ee240`) lee `.PATRULLA` (`FUN_005172a0`): una lista de rutas, cada una en un registro de 0x30 bytes. `+0x28` dice cuál se recorre (empieza en 0).

| Clave | Campo | Si falta |
| --- | --- | --- |
| `.TIPORUTA` | `+8`: `LOOP` 0, `JUMP` 2, `EXIT` 3, `STOPPED` 4; **cualquier otra palabra, 1** (`PINGPONG`) | sin leer: el valor del constructor (supuesto: 0, `LOOP`) |
| `.NOMBRE` | `+0x10` | |
| `.VEL` | `+0xc`, `float`, u/tick | **1,5** (`0x3fc00000`) |
| `.RUTA [ [ … ] … ]` | `+0`, `+4`: puntos de 0x4c bytes | |

Cada punto:

| Clave | Offset | Si falta |
| --- | --- | --- |
| `.XYZ` | `+0`…`+8` | 0 (solo se lee si tiene 3 valores) |
| `.ESPERA` | `+0xc`, entero, ticks | 0 |
| `.DELTA`, `.ENLAZAR`, `.EVENTO`… | `+0x10`, `+0x48`, `+0x44` | |
| `.ANGULO` | `+0x38`, `float` | 0 |
| `.VELOCIDADTRAMO` | `+0x3c` (copia en `+0x40`) | el `.VEL` de la ruta |

En MAPA0000, los `BAP2` traen `.VEL 2` o `.VEL 1.5` y `PINGPONG`, sin `ESPERA` ni `ANGULO`. `.VEL [ ]` (las patrullas de grupo) es una lista vacía. Que cuente como si faltara es inferido: la consulta de la clave devuelve el número de elementos.

## El recorrido (observado)

El estado está en `+0x40`: **5** mientras anda hacia un punto y **4** al llegar. Hay otros para las pausas y los eventos (9 pausa, 6 y 7 esperar un obstáculo, 1 fin, 10 parado, 11). El subestado está en `+0x48`.

- **Al empezar** (`FUN_005172a0`): manda al soldado al punto `+0x34` (0) con `FUN_005165c0`, es decir, `MSGA_ROUTE_CHANGED` al bicho con la velocidad del tramo (`+0x78`). El soldado ya está ahí en los datos.
- **Al llegar** (`MSGA_MOTOR_PUNTOALCANZADO`, `FUN_00517cd0`): si el motor está en el punto (`FUN_00441790`), estado 4 y, desde el subestado 9, el 2.
- **En el punto** (`FUN_005177e0`, cada tick del estado 4, encadenando subestados en el mismo tick):

  | Subestado | Qué hace | Siguiente |
  | --- | --- | --- |
  | 2 | si el `.ANGULO` del punto no es 0: `MSGO_MOTOR_PARAR` y `MSGO_MOTOR_SETANG` (girar). Se acaba el tick | 4 |
  | 4 | enlace por nombre con otro bicho (`+0x14`; vacío en MAPA0000) | 0 |
  | 0 | cuenta = `.ESPERA`; si no es 0, se acaba el tick | 1 o 3 |
  | 1 | mientras la cuenta no sea 0, resta 1 y se acaba el tick | 3 |
  | 3 | el `.EVENTO` del punto, si lo hay (`FUN_00465300`) | 8 |
  | 8 | estado 5, subestado 9 | |

- **Siguiente punto** (`FUN_00517560`, en el mismo tick en que se vuelve al estado 5): `anterior = i`, `i += sentido`. Si se sale de la ruta (`i ≥ n`, sin signo, así que también `−1`):
  - `LOOP`: `i = 0`, sentido 1.
  - `PINGPONG`: `i −= 2·sentido` y se invierte el sentido.
  - `JUMP`: el bicho se coloca en el primer punto sin andar (`MSGO_MOTOR_BORRAFISICA`) e `i = 1`.
  - `EXIT`: estado 1 (fin).
  - `STOPPED`: estado 10, `i = anterior`.

  Después manda el tramo. **La velocidad** es la del punto de destino. En un `PINGPONG` de vuelta (sentido −1), la del punto que deja (`anterior`): cada tramo usa la velocidad de su punto de índice mayor.
- Los mensajes `MSGA_PATRULLA_SETVEL`, `_VELNORMAL`, `_PAUSE`, `_UNPAUSE`, `_INVERT_ROUTE` y `_GETNEXTPOINT`, y `MSGA_ESPERA_OBSTACULO` (estado 6: parar dos ticks y, en un vehículo, tocar el claxon), son para la IA y los vehículos.

**Velocidad.** Es la que el MIS da en u/tick, la misma unidad que los 2,5 de andar del comando. A 1,5 o 2, los alemanes andan más despacio que el comando, y como `ANDAR` se anima por distancia (`a` = 33), las piernas se mueven más despacio sin hacer nada más.

## En el port

[patrol.ts](../../src/sim/patrol.ts), `patrolRoute`: el comportamiento de los personajes con `acPatrulla` y una ruta (en MAPA0000: `VIGI_COM0`, `VIGI_LANCH0`, `VIGI_LANCH2` y `CUARTEL1`). Copia los estados, los subestados y `FUN_00517560` tal cual. Cada tramo es una orden "ir a" con su velocidad (`moveTo.speed`): A* sobre el SEC, seguidor de ruta y física, como el comando.

Las rutas se convierten en `entities.json` (`routes`, ver [entidades.md](../formatos/entidades.md)) con `parseRoute` ([entities.ts](../../src/formats/entities.ts)).

Supuestos:

- **Llegar al punto es acabar la orden**, también si acaba antes (el juego espera `MSGA_MOTOR_PUNTOALCANZADO` con el motor en el punto). Así un tramo imposible no deja al soldado parado para siempre.
- El giro al `.ANGULO` es una orden `face`: el personaje se queda quieto y gira 45° por tick como mucho (lo que hace el simulador con el paso de solo giro de `MSGO_MOTOR_SETANG`).
- El motor del soldado (`MotorAndante`) se comporta como el del comando: frenada en los últimos 4 ticks, mitad en agua y parada de un tick al cambiar de sector. No se ha leído.
- No se hacen el enlace por nombre, los eventos ni los mensajes de la IA.

## Patrullas de grupo (`.PATRULLAS`, observado)

Cómo se crean y su formación inicial: [entidades.md](../formatos/entidades.md#patrullas--confirmado-ejecutable).

**Las acciones** (las que crean `FUN_004684d0` y `FUN_00468da0`, por nombre con `FUN_005c0b50`):

- **cabo:** `AcPisar`, `AcVigilar`, `AcUsaHab`, **`AcPatrulla`** (con el `.RUTADEF` como `.PATRULLA`), `AcBuscador`, `AcpAndar`, `AcDisparar`, **`AcpSargento`** (`CARISMA` 550) y `AcMuerte`;
- **soldados:** `AcPisar`, `AcVigilar`, `AcUsaHab`, `AcBuscador`, **`AcpAndar`**, `AcDisparar`, **`AcpPatrullero`** (`CARISMA` 500, que se apunta al cabo con `MSGA_REGISTER_SOLDIER`) y `AcMuerte`.

Así que **el cabo recorre la ruta con el mismo `acPatrulla`** de los soldados sueltos (arriba), y los dos llevan `AcPisar`: todos dejan pisadas.

**El cabo** (`AcpSargento`, tick `FUN_00552740`, estado en `+0x28`):

- **Estado 0, reunirse** (`FUN_00550f60`): para su motor (`MSGO_MOTOR_PARAR`) y manda a cada soldado a su sitio de salida (`MSGA_ORDEN_MUEVETE`). Cuando todos están a menos de **2** de su sitio, o han pasado **80** ticks (contador `+0x18`), pasa al estado 2. Como la creación los pone por delante del cabo (la fórmula reflejada de `FUN_0046aac0`), lo primero que se ve es a los soldados rodearlo para ponerse detrás.
- **Andando** (estados 1, 2, 3, 5, 6, 15 y 16, `FUN_0054cd70`): cada tick manda a cada soldado su sitio. Para su motor ese tick si uno de los de la primera fila está a más de `FORMX + FORMY` de su sitio (`FUN_00549380`), pero solo durante los 30 primeros ticks de cada 120: no espera para siempre. Además vigila su rumbo para detectar la media vuelta (abajo).

**El sitio de cada soldado** (`FUN_0054c570`, con `+0x68` columnas, `+0x6c` `FORMX` y `+0x70` `FORMY`; columnas = `min(NCOLUMNS, soldados)`):

| | Referencia | A la derecha | Detrás |
| --- | --- | --- | --- |
| Al reunirse | el cabo | `trunc((1 − columnas)·FORMX·0,5 + (i mod columnas)·FORMX)` | `trunc((i div columnas + 1)·FORMY)` |
| Andando, primera fila (`i < columnas`) | el cabo | igual | `FORMY` |
| Andando, el resto | el soldado `i − columnas` | 0 | `FORMY` |

Andando van **en fila**: cada soldado sigue al de delante de su columna. El punto (`FUN_00550140`) es `ref + derecha·(cos, sin)(a + 90°) − detrás·(cos, sin)(a)`, con `a` el rumbo de la referencia.

**El soldado** (`AcpPatrullero` → `MSGA_ANDAR_FOLLOW` → `AcpAndar`, `FUN_00540150`), con `d` la distancia a su sitio:

- va **en línea recta** (`MSGO_MOTOR_GOTO`, sin A* ni seguidor de ruta). En el port es un `moveTo` con `direct`: el motor y la física, sin la parada de un tick al cruzar de sector que tiene el seguidor;
- velocidad `v = s`, y si `d > 2`, `v = s + (d − 2)/5`, como mucho `2s`. **`s` = 2,5** (`FUN_0053f4b0` copia el float de andar, `0x6dc054`; solo lo cambia `MSGA_ANDAR_SETVEL`). El cabo va a 1,5 (el `.VEL` por defecto), así que los soldados lo alcanzan;
- si `d > v`, va hacia el sitio (`MSGO_MOTOR_GOTO` + `MSGO_MOTOR_SETVEL`) con `CORRE` si `v` supera 2,8 y `d ≥ 10` (14 si `d < 10`, es decir, nunca), o con `ANDAR`;
- si no, tras 5 ticks así se para y gira hacia el rumbo de su referencia, como mucho 5° por tick (`MSGO_MOTOR_SETDIR`).
- **Fumar en reposo** (`FUN_0053fcd0`): tras 200 ticks parado, `FUMAR` mirando a 135° o 45°, solo si su ANM tiene `FUMAR` (`+0x38`, en `FUN_0053f4b0`). `ALEGABAR` no lo tiene.

**La media vuelta** (observado):

- **Detectarla** (`FUN_0054cd70`): el cabo guarda su rumbo del tick anterior (`+0x80`). Cuando empieza a cambiar, apunta el rumbo de partida (`+0x7c`) y marca que está girando (`+0x84`). Cuando dos ticks seguidos coinciden, el giro ha terminado: si en total pasa de **135°**, llama a `FUN_00549430`.
- **Reordenar** (`FUN_00549430`): con más de una columna, **invierte el orden de los soldados dentro de cada fila** (la última puede tener menos) y los marca para mandarles su sitio nuevo. Las filas no cambian de orden. Al dar media vuelta, la derecha y la izquierda del cabo se cambian; con la reordenación, cada soldado se queda en su lado de la marcha en vez de cruzarse con el otro. Con una sola columna (`pat_cond0`) no hace nada: el soldado rodea al cabo para volver a quedar detrás.
- Como los peatones se atraviesan ([obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)), el cabo pasa entre sus soldados al darse la vuelta sin desviarse.

### En el port

[squad.ts](../../src/sim/squad.ts), `squadBehaviours`: el cabo con su `patrolRoute` y los estados de reunión y marcha; cada soldado con el seguimiento de `AcpAndar`. Las entidades llevan la formación en `formation` (ver [entidades.md](../formatos/entidades.md)). "Parar el motor un tick" es `Unit.held`: el personaje no se mueve ese tick y conserva su orden.

Supuestos: el contador del cabo vuelve a 0 al echar a andar, y también el rumbo que recuerda; `NONSTOP` y `LOOKBACK` no se usan; el `.VEL [ ]` de las patrullas cuenta como si faltara (1,5); dos rumbos cuentan como iguales a menos de 10⁻⁶° (el juego compara los `float` exactamente, y aquí el rumbo se recalcula en doubles en cada tick).

### El motor de los alemanes (`MotorAndante`, observado)

`MotorAndante` (vtable `0x6de47c`) anda hacia un punto como el del comando: en su método 16 (`FUN_00449ed0`, estado 3), `FUN_00447cf0(velocidad)` mantiene el rumbo hacia el punto (lo renueva a más de √1,5 radios), reparte los últimos 4 ticks en pasos iguales, va a la mitad en agua (y pide la mitad del giro) y manda al simulador **el paso recto hacia el punto y el giro entero** hasta el rumbo. Da el punto por alcanzado a menos de **2** (`d² < 4`). Quien limita el giro es el simulador: `SimPeaton` método 16 (`0x460b70`) lo recorta a **±45° por tick** (`sim+0xc4`, el float 45 de `0x6dd658` que pone su constructor `FUN_00461070`). Así que el personaje puede avanzar un par de ticks de lado mientras se termina de girar, y una media vuelta dura 4 ticks.

Al doblar una esquina, el cabo tarda uno o dos ticks en girar y los sitios de los soldados, que cuelgan de su rumbo, giran con él: el soldado del lado de fuera puede quedar a 30 o 40 unidades de su sitio nuevo y corre (`CORRE`, a 5 u/tick) a recolocarse. Es lo que dan las fórmulas del juego.

## Abierto

- `NONSTOP`, `LOOKBACK` y el resto de estados de `AcpSargento`.
- `MotorAndante` (vtable `0x6de47c`): velocidad (`+0x8c`), giro y frenada.
- `FUN_005163f0` (lo que hace el estado 5 tras volver de un punto) y `FUN_00515a90` (preparar el tramo).
- El tipo de ruta por defecto sin `.TIPORUTA`.

## Direcciones

| Qué | Dirección |
| --- | --- |
| `ClassAcPatrulla`: vtable / lectura / tick / mensajes | `0x6ee240` / `FUN_005172a0` / `FUN_00518960` / `FUN_00517cd0` |
| Lectura de una ruta | `FUN_00516780` |
| Mandar el tramo (`MSGA_ROUTE_CHANGED`) | `FUN_005165c0` |
| En el punto (subestados) / siguiente punto | `FUN_005177e0` / `FUN_00517560` |
| Cambio de ruta por evento | `FUN_00518650` |
| Crear cabo / soldado | `FUN_004684d0` / `FUN_00468da0` |
| `AcpSargento`: tick / reunirse / andando / sitio / su punto / ¿se queda atrás? / media vuelta | `FUN_00552740` / `FUN_00550f60` / `FUN_0054cd70` / `FUN_0054c570` / `FUN_00550140` / `FUN_00549380` / `FUN_00549430` |
| `AcpPatrullero`: tick / cambio de estado | `FUN_00545450` / `FUN_00542a80` |
| `AcpAndar`: init / seguir / animación de reposo | `FUN_0053f4b0` / `FUN_00540150` / `FUN_0053fcd0` |
