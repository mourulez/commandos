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
- El giro al `.ANGULO` es instantáneo, como el de todos los personajes del port.
- El motor del soldado (`MotorAndante`) se comporta como el del comando: frenada en los últimos 4 ticks, mitad en agua y parada de un tick al cambiar de sector. No se ha leído.
- No se hacen el enlace por nombre, los eventos ni los mensajes de la IA.

## Abierto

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
