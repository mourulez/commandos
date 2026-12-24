# Soldados con ruta (`acPatrulla`)

Cómo recorre un soldado su ruta en el original: la acción `acPatrulla` de los `BAP2` (`.AcPatrulla [ acPatrulla [ .PATRULLA [ … ] ] ]` en el MIS). Las patrullas de grupo (`.PATRULLAS`) comparten el formato de ruta, pero las mueven otras clases (`AcpSargento`, `AcpPatrullero`). Aquí está cómo marchan; **qué hacen al ver a un comando, un cuerpo o perder a uno de los suyos, en [patrullas-reaccion.md](patrullas-reaccion.md)**. Su creación, en [entidades.md](../formatos/entidades.md#patrullas--confirmado-ejecutable). Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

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
| `.CONT` | `+0x14`: el nombre de un elemento al que subir o del que bajar (un vehículo, una casa) | vacío |
| `.CASA` | `+0x34`: el enlace es una casa | 0 |
| `.ANGULO` | `+0x38`, `float` | 0 |
| `.VELOCIDADTRAMO` | `+0x3c` (copia en `+0x40`) | el `.VEL` de la ruta |

En MAPA0000, los `BAP2` traen `.VEL 2` o `.VEL 1.5` y `PINGPONG`, sin `ESPERA` ni `ANGULO`. `.VEL [ ]` (las patrullas de grupo) es una lista vacía. Que cuente como si faltara es inferido: la consulta de la clave devuelve el número de elementos.

## El recorrido (observado)

El estado está en `+0x40`: **5** mientras anda hacia un punto y **4** al llegar. Hay otros para las pausas y los eventos (9 pausa, 6 y 7 esperar un obstáculo, 1 fin, 10 parado, 11). El subestado está en `+0x48`.

- **Al empezar** (`FUN_005172a0`): manda al soldado al punto `+0x34` (0) con `FUN_005165c0`, es decir, `MSGA_ROUTE_CHANGED` al bicho con la velocidad del tramo (`+0x78`). El soldado ya está ahí en los datos.
- **Andando** (estado 5, subestado 9, `FUN_005163f0`, **cada tick**): manda al motor del bicho (`bicho+0x208`, o el del vehículo en que va) **`MSGO_MOTOR_GOTO`** con el punto del tramo (`+0x6c`, que copia `FUN_00515a90`) y `MSGO_MOTOR_SETVEL` con la velocidad (`+0x78`). Es una línea recta: ni buscador (A*) ni seguidor de ruta. `MSGA_ROUTE_CHANGED` no lleva el punto, solo la velocidad y el rumbo hacia él (`+0x28`, `+0x78`), para las demás acciones.
- **Al llegar** (`MSGA_MOTOR_PUNTOALCANZADO`, `FUN_00517cd0`): si el punto del mensaje es el del tramo (`FUN_00441790`, los tres `float` iguales), estado 4 y, desde el subestado 9, el 2. Es lo único que acaba un tramo: si el motor se rinde, `FUN_005163f0` le vuelve a mandar el punto el tick siguiente.
- **En el punto** (`FUN_005177e0`, cada tick del estado 4, encadenando subestados en el mismo tick):

  | Subestado | Qué hace | Siguiente |
  | --- | --- | --- |
  | 2 | si el `.ANGULO` del punto no es 0: `MSGO_MOTOR_PARAR` y `MSGO_MOTOR_SETANG` (girar). Se acaba el tick | 4 |
  | 4 | enlace por nombre (`.CONT`, `+0x14`; vacío en MAPA0000). A pie, `FUN_00516230` le pide entrar si está a menos de 200 (`0x6ebea0` = 40000, al cuadrado; `MSGA_PUEDO_SUBIR`) y guarda en `+0x6c` dónde; si no hay a qué subir, estado 11. En un vehículo, `FUN_00516070` lo para (`PARAR`, salvo con `.CASA`) y pone la cuenta a 25 | 5 o 6 |
  | 5 | va al punto de entrada hasta que está dentro: en un vehículo, sigue; en una casa, cuenta su `.ESPERA` | 0, o 7 en una casa |
  | 6 | pide bajar (`MSGA_PUEDO_BAJAR`) cada tick mientras dura la cuenta; si sale, sigue; si se acaba la cuenta dentro, estado 11 | 0 (3 si sale de una casa) |
  | 7 | en la casa, la cuenta; luego sale como en el 4 (`FUN_00516070`) | 6 |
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

[patrol.ts](../../src/sim/patrol.ts), `patrolRoute`: el comportamiento de los personajes con `acPatrulla` y una ruta (en MAPA0000: `VIGI_COM0`, `VIGI_LANCH0`, `VIGI_LANCH2` y `CUARTEL1`). Copia los estados, los subestados y `FUN_00517560` tal cual. Mientras anda, cada tick manda el tramo como `moveTo` con `direct` y su velocidad (`moveTo.speed`): el motor y la física, sin A* ni seguidor. El tramo acaba cuando el motor avisa que ha alcanzado su punto (`MSGA_MOTOR_PUNTOALCANZADO`, `World.arrivedAt`): el de un soldado, parado a menos de `GOTO_REACH` (2); el de un vehículo, a menos de su velocidad ([vehiculos.md](vehiculos.md)).

Todos los tramos de las rutas de MAPA0000 se pueden andar en línea recta. Con A* (como estaba antes), `VIGI_LANCH0` se iba por el agua de la orilla: sus sectores de tierra son cuñas largas, y el A* del original (coste entre puntos medios de aristas, estimación desde el centro del sector, parar en cuanto aparece el sector del destino) empataba casi exacto entre la tierra (sector 210, `g + h` ≈ 503) y el agua (228, ≈ 502).

Las rutas se convierten en `entities.json` (`routes`, ver [entidades.md](../formatos/entidades.md)) con `parseRoute` ([entities.ts](../../src/formats/entities.ts)).

Supuestos:

- El giro al `.ANGULO` es una orden `face`: el personaje se queda quieto y gira 45° por tick como mucho (lo que hace el simulador con el paso de solo giro de `MSGO_MOTOR_SETANG`).
- El enlace por nombre (`.CONT`) se hace con el camión y el búnker de MAPA0001 ([vehiculos.md](vehiculos.md#el-camión-de-mapa0001-piloto-ruta-cont-y-casa-observado)): en el subestado 5 el soldado va en línea recta al punto de entrada (el del vehículo, `World.linkEntry`; el `XYZENTRADA` de la casa) y entra al llegar a menos de 200. Dentro de una casa no se pinta, no choca y no deja pisadas.
- Con un código de la misión, un elemento con `.REACTIVIDADES` cambia de ruta por el nombre, en un punto con `.ENLAZAR` o esperando con `.ESPERAEVENTO` ([alarma.md §1.6](alarma.md#16-el-cambio-de-ruta-de-acpatrulla-obs)). No se hacen el `.EVENTO` de un punto ni los mensajes de la IA.

## Patrullas de grupo (`.PATRULLAS`, observado)

Cómo se crean y su formación inicial: [entidades.md](../formatos/entidades.md#patrullas--confirmado-ejecutable).

**Las acciones** (las que crean `FUN_004684d0` y `FUN_00468da0`, por nombre con `FUN_005c0b50`):

- **cabo:** `AcPisar`, `AcVigilar`, `AcUsaHab`, **`AcPatrulla`** (con el `.RUTADEF` como `.PATRULLA`), `AcBuscador`, `AcpAndar`, `AcDisparar`, **`AcpSargento`** (`CARISMA` 550) y `AcMuerte`;
- **soldados:** `AcPisar`, `AcVigilar`, `AcUsaHab`, `AcBuscador`, **`AcpAndar`**, `AcDisparar`, **`AcpPatrullero`** (`CARISMA` 500, que se apunta al cabo con `MSGA_REGISTER_SOLDIER`) y `AcMuerte`.

Así que **el cabo recorre la ruta con el mismo `acPatrulla`** de los soldados sueltos (arriba), y los dos llevan `AcPisar`: todos dejan pisadas.

**El cabo** (`AcpSargento`, tick `FUN_00552740`, estado en `+0x28`):

- **Estado 0, reunirse** (`FUN_00550f60`): para su motor (`MSGO_MOTOR_PARAR`) y manda a cada soldado a su sitio de salida (`MSGA_ORDEN_MUEVETE`). Cuando todos están a menos de **2** de su sitio, o han pasado **80** ticks (contador `+0x18`), pasa al estado 2, o antes al 1 si el punto de la ruta que le toca le queda a más de **10**. Cada 10 ticks da cada sitio al soldado que lo tiene más cerca (`FUN_00550c80`) y manda a todos la orden otra vez. Durante la reunión su velocidad es 1,25, así que los soldados van a 1,75. Como la creación los pone por delante del cabo (la fórmula reflejada de `FUN_0046aac0`), lo primero que se ve es a los soldados pasar por él para ponerse detrás: van recto (`MSGO_MOTOR_GOTO`) y entre peatones no hay rodeo, así que lo apartan; él se hace a un lado de su camino ([obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)) y sus sitios se mueven con él.
- **Andando** (estados 1, 2, 3, 5, 6, 15 y 16, `FUN_0054cd70`): manda su sitio a los soldados que tienen la marca de orden (abajo). Para su motor ese tick si uno de los de la primera fila está a más de `FORMX + FORMY` de su sitio (`FUN_00549380`), pero solo durante los 30 primeros ticks de cada 120: no espera para siempre. Además vigila su rumbo para detectar la media vuelta (abajo).

**El sitio de cada soldado** (`FUN_0054c570`, con `+0x68` columnas, `+0x6c` `FORMX` y `+0x70` `FORMY`; columnas = `min(NCOLUMNS, soldados)`):

| | Referencia | A la derecha | Detrás |
| --- | --- | --- | --- |
| Al reunirse | el cabo | `trunc((1 − columnas)·FORMX·0,5 + (i mod columnas)·FORMX)` | `trunc((i div columnas + 1)·FORMY)` |
| Andando, primera fila (`i < columnas`) | el cabo | igual | `FORMY` |
| Andando, el resto | el soldado `i − columnas` | 0 | `FORMY` |

**Mientras la patrulla tiene blancos**, los sitios que cuelgan del cabo van `trunc(1,5·FORMY)` más atrás (`0x54c66b`): la primera fila, a **75** en vez de a 30, con sitio para los presos.

Andando van **en fila**: cada soldado sigue al de delante de su columna. El punto es `ref + derecha·(cos, sin)(a + 90°) − detrás·(cos, sin)(a)`. Para el cabo (`FUN_00550140`, al reunirse y para ver si alguno se queda atrás), `a` es el rumbo de la referencia. Para el soldado, `a` es su copia de ese rumbo (abajo).

**La orden** (`MSGA_ORDEN_MUEVETE`, observado). El cabo no manda el sitio cada tick: lo manda solo a los soldados que tienen la marca (bit 0 de `+0x13c`, uno por soldado, registros de `0x18` desde `+0x128`):

- la levantan el registro del soldado (`FUN_005495f0`), cada cambio de estado del cabo (`FUN_00547c10`, p. ej. al echar a andar) y la reordenación de la media vuelta (`FUN_00549430`, antes del bucle de órdenes del mismo tick);
- se baja al final del tick (`FUN_00552740`), salvo en el tick de un cambio de estado (`+0x30` = 0), así que la orden llega uno o dos ticks seguidos;
- el tick en que acaba la reunión, `FUN_00550f60` cambia de estado y después manda todavía los sitios de salida; los de la marcha llegan el tick siguiente.

El registro de la orden (`FUN_0054c570`, `0x780c10`) lleva referencia, derecha y detrás, y la **velocidad: `0,5 + velocidad del cabo`** (`+0x64`, el double 0,5 de `0x6dcdb8`). La velocidad del cabo es la de su tramo: la pone `MSGA_ROUTE_CHANGED` (`FUN_005476e0`, `+0x60` y `+0x64`), y al cambiar de estado `FUN_00547c10` la vuelve a fijar con `FUN_00546170` (el tramo, `+0x60`, al seguir la ruta; 1,5 en conflicto, matando o yendo a por refuerzos, y 1,25, `0x6f0928`, en los demás casos). `+0x60` vale también 1,25 hasta que llega a su primer punto ([patrullas-reaccion.md §1.3](patrullas-reaccion.md#13-los-estados-del-cabo)): las órdenes de la primera marcha van a 1,75, y el soldado conserva esa velocidad hasta la orden siguiente (una media vuelta, una baja o un cambio de estado). El soldado (`AcpPatrullero`, `FUN_00543dc0`) guarda la referencia, derecha, detrás, el **rumbo que tiene la referencia en ese momento** y la marca "en fila" (`derecha = 0` y la referencia no es su cabo, `+0x4c`, que fija `MSGA_ORDEN_SETSARGENT`), y se lo pasa a `AcpAndar` con `MSGA_ANDAR_FOLLOW` (`FUN_0053fa50`, copia de 5 dwords a `+0x60`) y `MSGA_ANDAR_SETVEL`.

**El soldado** (`AcpAndar`, `FUN_00540150`), con `d` la distancia a su sitio y `s` la velocidad de la orden:

- **su copia del rumbo** (`+0x6c`, `FUN_0053efe0`): cada tick se acerca al rumbo de la referencia **2° como mucho**, por el lado corto; a menos de 2°, lo copia. El sitio se mide con ella. Al doblar una esquina el cabo gira en uno o dos ticks, pero los sitios de los soldados giran a su alrededor despacio, y el de fuera no salta 30 o 40 unidades;
- va **en línea recta** (`MSGO_MOTOR_GOTO`, sin A* ni seguidor de ruta) si, al recibir la orden, la línea hasta su sitio está libre. Si no, con el buscador hasta ella, y mira cada 64 ticks si ya puede ir recto; si su motor no puede seguir, con el buscador también ([obstaculos-choq.md](obstaculos-choq.md#salidas-de-un-atasco-observado)). En el port es un `moveTo` con `direct`: el motor y la física, sin el tick sin paso al cruzar de sector que tiene el seguidor, y con la fase 4 de paredes (subestado 1, máscara `0xff`: [obstaculos-choq.md](obstaculos-choq.md#la-máscara-de-fases-del-motor-observado));
- velocidad `v = s`, y si `d > 2`, `v = s + (d − 2)/5`. `s` es 2,5 al crearse (`FUN_0053f4b0`, el float de andar de `0x6dc054`), pero la orden la cambia con `MSGA_ANDAR_SETVEL`: con el cabo a 1,5 (el `.VEL` por defecto), **`s` = 2**, y con la primera orden de la marcha, 1,75;
- si `d > v`, va hacia el sitio (`MSGO_MOTOR_GOTO` + `MSGO_MOTOR_SETVEL`) a `v`, como mucho `2s`, con `CORRE` si `v` supera 2,8 y `d ≥ 10` (14 si `d < 10`, es decir, nunca), o con `ANDAR`;
- si no, tras 5 ticks así (`+0x30`) se para y gira hacia su copia del rumbo, como mucho 5° por tick (`MSGO_MOTOR_SETDIR`);
- **en fila** (`+0x70`): antes de todo eso, si su sitio queda a más de 90° del rumbo de la referencia, o está más cerca de la referencia que de su sitio y que `detrás`, es que la ha adelantado: se para y se queda parado 5 ticks más (`+0x18`). No da la vuelta para ponerse detrás.
- **Fumar en reposo** (`FUN_0053fcd0`): tras 200 ticks parado, `FUMAR` mirando a 135° o 45°, solo si su ANM tiene `FUMAR` (`+0x38`, en `FUN_0053f4b0`). `ALEGABAR` no lo tiene.

**La media vuelta** (observado):

- **Detectarla** (`FUN_0054cd70`): el cabo guarda su rumbo del tick anterior (`+0x80`). Cuando empieza a cambiar, apunta el rumbo de partida (`+0x7c`) y marca que está girando (`+0x84`). Cuando dos ticks seguidos coinciden, el giro ha terminado: si en total pasa de **135°**, llama a `FUN_00549430`.
- **Reordenar** (`FUN_00549430`): con más de una columna, **invierte el orden de los soldados dentro de cada fila** (la última puede tener menos) y los marca para mandarles su sitio nuevo. Las filas no cambian de orden. Al dar media vuelta, la derecha y la izquierda del cabo se cambian; con la reordenación, cada soldado se queda en su lado de la marcha en vez de cruzarse con el otro. Con una sola columna (`pat_cond0`) no hace nada: el soldado rodea al cabo para volver a quedar detrás.
- Como los peatones se atraviesan ([obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)), el cabo pasa entre sus soldados al darse la vuelta sin desviarse. El que está parado no lo atraviesa sin más: la segunda pasada de la física corrige su velocidad y lo aparta. Al que anda no se le corrige.

### En el port

[squad.ts](../../src/sim/squad.ts), `squadBehaviours`: el cabo con su `patrolRoute` y los estados de reunión, marcha y vuelta a la ruta (lo que hace con un blanco está en [patrullas-reaccion.md](patrullas-reaccion.md#4-en-el-port)); cada soldado con el seguimiento de `AcpAndar`, que está en [walkOrder.ts](../../src/sim/walkOrder.ts). Las entidades llevan la formación en `formation` (ver [entidades.md](../formatos/entidades.md)). Lo que recuerdan el cabo, cada soldado y la ruta está en `Behaviour.memory`, con lo que se guarda en una partida ([guardado.md](guardado.md)). "Parar el motor un tick" es `Unit.held`: el personaje no se mueve ese tick y conserva su orden.

Supuestos: los blancos (`+0x9c`, que alargan el sitio de la primera fila) no se usan; el `.VEL [ ]` de las patrullas cuenta como si faltara (1,5); dos rumbos cuentan como iguales a menos de 10⁻⁶° (el juego compara los `float` exactamente, y aquí el rumbo se recalcula en doubles en cada tick).

### El motor de los alemanes (`MotorAndante`, observado)

`MotorAndante` (vtable `0x6de47c`) anda hacia un punto como el del comando: en su método 16 (`FUN_00449ed0`, estado 3), `FUN_00447cf0(+0x88)` mantiene el rumbo hacia el punto (lo renueva a más de √1,5 radios), reparte los últimos 4 ticks en pasos iguales, va a la mitad en agua (y pide la mitad del giro) y manda al simulador **el paso recto hacia el punto y el giro entero** hasta el rumbo. Antes del paso, da el punto por alcanzado a menos de **2** (`d² < 4`, el float de `0x6de414`, salvo en el modo `+0x70` = 3): manda `MSGA_MOTOR_PUNTOALCANZADO` con el punto y se para (`FUN_004474e0`). En el port es la orden directa ([gotoMotor.ts](../../src/sim/world/walking/gotoMotor.ts), `gotoOrder` y `seekGoto`, `GOTO_REACH`), con el rodeo de lo que toca ([obstaculos-choq.md](obstaculos-choq.md#el-motor-de-los-soldados-rodea-lo-que-toca-motorandante-observado)); el motor del comando la da por alcanzada a menos de 1. Quien limita el giro es el simulador: `SimPeaton` método 16 (`0x460b70`) lo recorta a **±45° por tick** (`sim+0xc4`, el float 45 de `0x6dd658` que pone su constructor `FUN_00461070`). Así que el personaje puede avanzar un par de ticks de lado mientras se termina de girar, y una media vuelta dura 4 ticks.

Al doblar una esquina, el cabo tarda uno o dos ticks en girar, pero los sitios de los soldados giran 2° por tick (la copia del rumbo de `AcpAndar`): el de fuera abre la curva andando y el de dentro la cierra a pasos cortos, porque su sitio se mueve despacio y a veces de lado. Nadie corre.

## Abierto

- Lo que queda de los demás estados de `AcpSargento`: [patrullas-reaccion.md](patrullas-reaccion.md#5-abierto).
- `MotorAndante` (vtable `0x6de47c`): velocidad (`+0x8c`), giro y frenada.
- Si `MSGO_MOTOR_GOTO` repetido con el mismo punto rehace el rumbo del motor cada tick (el port lo rehace, como con el seguidor del comando).
- El tipo de ruta por defecto sin `.TIPORUTA`.

## Direcciones

| Qué | Dirección |
| --- | --- |
| `ClassAcPatrulla`: vtable / lectura / tick / mensajes | `0x6ee240` / `FUN_005172a0` / `FUN_00518960` / `FUN_00517cd0` |
| Lectura de una ruta | `FUN_00516780` |
| Mandar el tramo (`MSGA_ROUTE_CHANGED`) | `FUN_005165c0` |
| En el punto (subestados) / siguiente punto | `FUN_005177e0` / `FUN_00517560` |
| Enlace: entrar / salir; alcance | `FUN_00516230` / `FUN_00516070`; `0x6ebea0` (40000) |
| Andando: `MSGO_MOTOR_GOTO` + `MSGO_MOTOR_SETVEL` / punto del tramo / ¿es el punto? | `FUN_005163f0` / `FUN_00515a90` / `FUN_00441790` |
| Cambio de ruta por evento | `FUN_00518650` |
| Crear cabo / soldado | `FUN_004684d0` / `FUN_00468da0` |
| `AcpSargento`: tick / reunirse / andando / sitio / su punto / ¿se queda atrás? / media vuelta | `FUN_00552740` / `FUN_00550f60` / `FUN_0054cd70` / `FUN_0054c570` / `FUN_00550140` / `FUN_00549380` / `FUN_00549430` |
| `AcpSargento`: cambio de estado / registrar soldado / velocidad (`MSGA_ANDAR_SETVEL`) / `MSGA_ROUTE_CHANGED` | `FUN_00547c10` / `FUN_005495f0` / `FUN_00546170` / `FUN_005476e0` |
| `AcpPatrullero`: tick / cambio de estado / `MSGA_ORDEN_MUEVETE` | `FUN_00545450` / `FUN_00542a80` / `FUN_00543dc0` |
| `AcpAndar`: init / seguir / su sitio y copia del rumbo / `MSGA_ANDAR_FOLLOW` / animación de reposo | `FUN_0053f4b0` / `FUN_00540150` / `FUN_0053efe0` / `FUN_0053fa50` / `FUN_0053fcd0` |
