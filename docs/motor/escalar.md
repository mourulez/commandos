# Escalar muros

Cómo sube y baja el boina verde por los muros que marca el SEC, en el ejecutable y en el port. Las escaleras de mano (`acEscala`, `MSG_SOY_UNA_ESCALA`) usan la misma acción y el mismo motor: §8.

Código: [src/sim/climb.ts](../../src/sim/climb.ts) (geometría y motor, puro), [src/sim/world/verbs/climbing.ts](../../src/sim/world/verbs/climbing.ts) (la acción `AuEscalar`: `startClimbing`, `stepClimbing`, `turnClimbTo`, `climbStep`, `wallAt`, `climbing`), el toque en `tap` de [src/engine/game/gameSession.ts](../../src/engine/game/gameSession.ts), la marca del piolet en [tapMarks.ts](../../src/engine/game/tapMarks.ts) y [tapMarkLayer.ts](../../src/engine/game/tapMarkLayer.ts) y el punto de un toque sobre lo alto del muro en [groundPick.ts](../../src/engine/game/groundPick.ts). Pruebas: [src/sim/\_\_tests\_\_/climb.spec.ts](../../src/sim/__tests__/climb.spec.ts) y, con los mapas de las dos misiones, [src/engine/game/\_\_tests\_\_/climb.spec.ts](../../src/engine/game/__tests__/climb.spec.ts).

## 1. Quién escala (obs.)

`auEscalar` lee `.ESCALAMUROS SI` (`FUN_004284b0`) y pone el bit 1 de `bicho+0x30c`; la interfaz solo ofrece el muro a quien lo tiene (`FUN_005dffe0`). En los dos MIS lo lleva solo el boina verde (`COMANDO`): MAPA0000 línea 232 y MAPA0001 línea 726. Los demás comandos tienen `auEscalar` (con su `.CARISMA`) pero sin `.ESCALAMUROS`: les sirve para las escaleras. No hace falta ningún verbo: no se escala con el piolet (`IT_PIOLET`, que el boina verde no tiene en estas misiones), sino tocando el muro.

En el port: `CommandoLoadout.climbsWalls` (`commandoLoadout`, [src/formats/interface.ts](../../src/formats/interface.ts)) → `KitInput.climbsWalls` → `Unit.climb` (solo si además tiene `auEscalar`).

## 2. Los bordes escalables (obs.)

El cargador del SEC (`FUN_006157b0`, en `0x61593c`) recorre los sectores con el flag 64 (y luego lo borra). Para cada borde con vecino, si el vecino no tiene el flag 4 y la altura de los dos planos en el punto medio del borde difiere en más de **8** (`0x6ded98`), marca el bit 1 de `borde+0x14` en ese borde y en su gemelo del vecino (el borde del vecino cuyo vecino es este sector).

- MAPA0000: el sector 393 (z = 70): sus bordes 0 (a 526) y 2 (a 65), y los gemelos 526:4 y 65:2.
- MAPA0001: los sectores 0, 38, 39 y 314 (z = 77) con sus vecinos: 24 bordes.

`climbableEdges` devuelve ese conjunto.

## 3. Las caras que se tocan (obs., salvo lo marcado)

`FUN_00570500` construye, en `[0x7812b8]+0x14e4`, una cara por cada borde marcado (de cualquier sector) que cumple:

- su dirección (de `p` a `q`, `FUN_0041efc0`, en grados y truncada) está entre 1° y 179°: las que mira la cámara;
- tiene vecino;
- mide más de 1 en x.

Cada cara (`FUN_00570090`) guarda su altura, la del vecino menos la del sector en `p` (si no es positiva, **20**: el borde de arriba del muro visto desde detrás), y un paralelogramo en píxeles del mapa: `x0 < x ≤ x1` y `c0 < y − pendiente·x ≤ c1`, con la pendiente de los extremos proyectados y `c` de la base y de lo alto, todo truncado. Inferido: la base es el borde a la altura de su sector y lo alto está `altura` más arriba (las proyecciones están en línea).

El toque (`FUN_005703d0`) busca la primera cara que lo contiene; el punto es el de la recta del borde en `x` = x del toque (la x del mapa es la del mundo) y `z` = la mitad de la altura sobre el sector.

- MAPA0000: dos caras, el frente del muro (65:2, 70 de alto) y, encima en pantalla, el borde de arriba del lado de atrás (393:0, 20).
- MAPA0001: doce.

En el port, `wallFaces` y `faceHit`; `World.wallAt(comando, mx, my)` las consulta. El motor lo pregunta en `tap` después de los objetos que se usan, con un solo comando seleccionado, y manda la orden `climb`: como en el original, el toque sobre la cara es la acción de escalar y no un punto en el suelo de al lado.

## 4. La interfaz (obs.)

`FUN_005de580`: cancela la acción en curso (métodos 10 y 13), pone `AuEscalar` (acción `0x29`) de acción del comando, la interfaz en el estado 4 con `IT_PIOLET` de verbo en marcha, y le manda `MSGA_ESCALAMURO(cara, correr)`.

Mientras `AuEscalar` dure, los toques en el mapa son suyos (`MSGA_ACTUASOBREPUNTO`, `DBLCLK`, `ELEMENTO`, en `FUN_00429260`):

- en el estado 4 (escalando): si el comando está más arriba en pantalla que el punto tocado, abajo; si no, arriba (`FUN_00429110` → `MSGO_MOTOR_SETTREPAR ±1`). No anda;
- en los demás estados, el toque no hace nada;
- el botón derecho (`MSG_BOTON2VIRTUAL`): escalando, pausa (`SETTREPAR 2`, el motor deja de moverse hasta el siguiente `SETTREPAR`); si no, dice `NM` y acaba.

Su método 10 (¿se deja cancelar?) responde que no en el estado 4: no se puede empezar otra cosa mientras escala. Mientras escala, `FUN_005e0570` tampoco mira si el toque cae en una cara o en un elemento (solo lo hace sin acción, o con la del pseudoverbo `0x23`): todo toque en el mapa es de la acción.

**El cursor.** Con el ratón el original enseña lo que hará el clic antes de hacerlo. `FUN_005e0f10`, sin verbo en marcha: sobre un elemento que el comando usa, el cursor `0x15`; si no hay elemento y `FUN_005dffe0` encuentra una cara que ese comando escala, el `0x20`; si no, el `0x14`. La tabla de cursores (`FUN_006d5d10`) registra cada uno con su nombre, su imagen de `CURSORES.WAD` y su punto caliente: el `0x20` es `CUR_PIOLET`, `C_PICO.RLE` (el piolet, 19×28), con el punto caliente en (1, 8), la punta; el `0x14`, `C_FLECHA.RLE`, en (0, 0). Escalando, el cursor es el que dé la acción (método 15), y el de `AuEscalar` no hace nada (`0x41cc90`, `ret 4`).

En el port, sin cursor, el toque lo marca después: ver §7.

## 5. La acción `AuEscalar` (obs.)

`ClassAUEscalar`, vtable `0x6dcfd4`. Estado en `+0x28`.

**`MSGA_ESCALAMURO`** (`FUN_00428870`): de la cara (sector S, borde e) y su gemelo en el vecino N, el de abajo es el del lado más bajo en el punto. Elige el de arriba si el comando está por encima de la media de las dos alturas (está arriba: va a bajar); si no, el de abajo. (El código elige también el de abajo cuando `FUN_00594760` devuelve `0xc` y el comando está en el semiplano del de abajo; no se ha leído qué es, y el port solo mira la altura.) Anda (método 24: dice `MV`) hasta 5 dentro de ese lado desde el punto (`climbFoot`); estado 2.

**Tick** (`FUN_00429600`):

- **2**, andando: al llegar, `FUN_00428700` le manda girarse contra la normal del borde (de cara al muro, o al vacío si va a bajar), con 5 ticks de espera (`+0x16c`); estado 3. Si el "ir a" falla, `IM` y acaba.
- **3**: de cara al muro, o agotada la espera, pide `ANDAR` a velocidad 0 y manda `MSGO_MOTOR_SETTREPAR` (`FUN_00428ce0`): arriba si el otro lado, donde su punto cae en la recta del borde, no está más bajo que él; abajo si lo está. Si el motor empieza a trepar: estado 4 y, subiendo, pide `ESCALAR_EMPIEZA`; bajando, solo marca la animación (`+0x99`). Si no: `IM` y acaba.
- **4**: cuando el motor deja de trepar, `NM` y acaba (suelta la animación). Mientras, pide la animación según la fase del motor (`FUN_00428260`): 7 y 12 (subiendo o bajando por la pared), `ESCALAR_EMPIEZA` si no estaba puesta; 8 (pasando arriba), `ESCALAR_FIN`; 11 (saliendo de arriba hacia abajo), `ESCALAR_FIN` hacia atrás. Las demás fases solo la marcan.

`ESCALAR_EMPIEZA` es una cadena (4 ticks) que sigue en `ESCALAR_CICLICO` (bucle de 14 ticks); `ESCALAR_FIN` (16 ticks) sigue en `ANDAR`. En el port, `SequenceInfo.to` y `from` guardan la cadena y `climbStep` la sigue. Supuesto: hacia atrás, una cadena vuelve a la secuencia de la que viene.

Métodos: 10, cancelable salvo en el estado 4; 11, acabada en el estado 0; 12, empezar (estado 1); 13 (`FUN_004285a0`), parar: en el estado 4 suelta el motor (`SETTREPAR 0`) y la animación.

## 6. El motor trepando (obs.)

`MotorAliado` (vtable `0x6de0a4`), modo 4 (`+0x94`). Las fases van en `+0x98`; el punto final (A) en `+0x104`, el de partida (B) en `+0x110`, el ángulo en `+0x11c`, el borde en `+0x120`, la altura del cuerpo en `+0x124` (llena, 40) y `+0x128`. Las fases 6, 9 y 10 las mueve `SimPeaton`; las demás, `SimEscalador` (vtable `0x6dfac4`, solo sube y baja, con `ParachoquesEscalador`, `0x6dfa7c`).

**Empezar** (`FUN_00445210`, desde `FUN_00445830` arriba y `FUN_00445800` abajo, con el umbral `+0x134` = 15 o `+0x130` = 20): el borde tiene que estar marcado y su vecino no tener el flag 4; el motor no puede estar ya trepando; el comando tiene que mirar al borde (`−n·(cos a, sin a) ≥ 0`). Con P, la proyección del cuerpo sobre el segmento (recortada a sus extremos): el otro lado tiene que estar más de 15 por encima (arriba) o más de 20 por debajo (abajo). A es P más allá del borde a radio + 0,25, a la altura del otro lado. Allí el suelo bajo el cuerpo (`FUN_00436850`, en `[propia, 10000]` arriba o `[−10000, propia]` abajo) tiene que ser plano (mínimo y máximo a 0,001) y estar más de 15 por encima o 20 por debajo, y el cuerpo tiene que caber (`FUN_00440270`). El ángulo: subiendo, el de la normal + 180 (de cara al muro); bajando, el de la normal (de espaldas al vacío). Fase 6 arriba, 10 abajo.

**Tick** (`FUN_00443400`; nada si está en pausa):

| Fase | Qué hace |
| --- | --- |
| 6 | se gira al ángulo, 45° por tick como mucho; de cara (< 0,001°), 7 |
| 7 | sube 2 por tick mientras su cabeza (z + cuerpo) quede a menos de 15 sobre A; luego se pone justo ahí y pasa a 8 |
| 8 | el cuerpo encoge 4 por tick y sube 4; al llegar a la altura de A, vuelve a ella y pasa a 9 |
| 9 | el cuerpo crece 8 por tick; entero, se pone en A (2 por encima, cae al suelo) y acaba |
| 10 | el cuerpo encoge 8 por tick; mientras pase de 15, retrocede 1 hacia el borde girándose al ángulo; luego, con el cuerpo a 15, si su centro está a menos de radio + 0,1 de la recta del borde, pasa a A en x e y (sin cambiar de altura) y, de espaldas al vacío, a 11; si no, sigue retrocediendo |
| 11 | baja 4 por tick, el cuerpo crece 4 (hasta entero), hasta estar 15 por debajo de donde empezó; entonces 12 |
| 12 | baja 3 por tick; al llegar a la altura de A, se queda en ella y acaba |

Al acabar vuelve al modo 0. En el muro de MAPA0000 (70 de alto) la subida son 23 ticks de fase 7, 8 de fase 8 y 4 de fase 9.

**`MSGO_MOTOR_SETTREPAR` trepando** (`FUN_004462e0`): arriba, 10 → 9, 11 → 8, 12 → 7 (si aún está por debajo de B − 15 + 40) u 8; abajo, 6 → se anula, 7 → 12, 8 → 11 (si está más arriba que A − 15) o 12, 9 → 10. Al darse la vuelta, A y B se cambian. 0 anula (`FUN_004421c0(0, 0)`); 2 pausa (`+0x12c`). Sin trepar, ±1 empiezan arriba o abajo.

En el port, `startClimb`, `stepClimb` y `turnClimb`.

## 7. Lo que el port hace distinto (nuestro)

- **La marca del piolet.** Con el dedo no hay cursor que avise antes de tocar. Un toque que escala (sobre una cara: `climb`) o que da la vuelta a la escalada (escalando: `climbTurn`) deja el cursor del piolet (`C_PICO.RLE`, con su punto caliente, quieto) donde ha caído, hasta que acaba la escalada (`Kit.climbing`), se cancela o muere; el siguiente toque de la escalada lo lleva a donde cae. Así se distingue de un toque en el suelo de al lado, y mientras está no sale la marca de destino del comando. Hasta el tick siguiente al toque no se mira si sigue (la orden se aplica entonces). El toque que usa un elemento (coger un barril, subir a un vehículo) deja de la misma forma la mano de `CUR_USAR`, animada ([vehiculos.md](vehiculos.md#la-balsa-subir-remar-y-bajar)).
- **Escalando, el toque es de la escalada.** El motor no lo convierte en un punto del suelo: manda `climbTurn` con el píxel del mapa tocado, y el mundo compara su `y` con la de los pies del comando en pantalla, como `FUN_00429110`. Un `moveTo` que le llegue escalando no hace nada. Con varios seleccionados, los que escalan dan la vuelta o no y los demás andan al punto.
- **Lo alto del muro.** Arriba (en MAPA0000, los sectores 393 y 391, a 70; en MAPA0001, varios a 77 y 80) se anda como en cualquier sitio. El toque sobre lo alto da su punto y su sector (`groundPick`), no el suelo que hay detrás del muro a la misma altura de pantalla: ver [navegacion.md](navegacion.md#diferencias-con-el-original).
- **Toque mientras va al muro.** El original se lo traga y se anula con el botón derecho. Sin botón derecho, el toque anula la escalada (dice `NM`) y el comando anda al punto.
- **Pausa.** El botón derecho escalando no tiene equivalente táctil: no hay pausa.
- **Fin del "ir a".** El original distingue llegar de fallar con las banderas de su "ir a". El port da por llegado al comando si su paseo acaba a menos de radio + 6 del punto (el andador se para contra el muro antes de llegar a él), y si no, falla (`IM`).
- **El punto de pie.** No se mira la condición de `FUN_00594760` (§5), solo la altura.
- **La pila de verbos no cambia.** El original pone `IT_PIOLET` de verbo en marcha (§4); el port no toca la pila (decidido): lo que escala lo dice la marca del piolet. Mientras escala, los verbos no arrancan (`takeOver` se niega en el estado 4, como el método 10 de `AuEscalar`).
- **Morir trepando.** Se suelta del muro y cae al suelo de debajo.
- **Pisadas y rastro.** Mientras el motor trepa no deja ni unas ni otro.
- **Ver al que trepa.** Los soldados lo ven a su altura, con las reglas de siempre ([vision.md](vision.md)).

## 8. Las escaleras de mano

Una escalera es un elemento del mapa con `acEscala` (`ClassAcEscala`, vtable `0x6eebd8`). La sube y la baja cualquier comando con `auEscalar`, tenga o no `.ESCALAMUROS` (en MAPA0001, los cinco); el código es [ladder.ts](../../src/sim/ladder.ts) y, en `src/sim/world/verbs/`, el `auUsar` ([use.ts](../../src/sim/world/verbs/use.ts)) y el `AuEscalar` ([ladders.ts](../../src/sim/world/verbs/ladders.ts) y [climbing.ts](../../src/sim/world/verbs/climbing.ts)).

### Dónde está (obs.)

El lector (`FUN_00527710`) pone la secuencia `ESCALERA` parada en su frame 0 (velocidad 0) y lee `.PORTATIL` (`+0x38`, 0 si falta), `.BAJA` (`+0x3c`, 1 si falta), `.PUNTOALTO` y `.PUNTOBAJO`; con los dos puntos llama a `MSGA_ESCALA_SET_ESCALABLE` (`FUN_00527450`), y con `.DESENRROLLADA` distinto de 0, a desenrollarla (`FUN_00527170`), que la deja en su último frame. El `.XYZ` de la entidad no cuenta: la escalera se pone en su muro.

`FUN_00527450` recorre de sector en sector el segmento de `.PUNTOALTO` a `.PUNTOBAJO` (`FUN_006125a0`, con la llamada `FUN_00527070`): el primer borde en el que el sector que deja está más de 10 por encima del siguiente es el muro. Guarda los dos sectores (`+0x28` el de arriba, `+0x2c` el de abajo), el borde de arriba (`+0x34`) y su gemelo abajo (`+0x30`, `FUN_00526d60`) y el desnivel truncado (`+0x40`). Sin ese borde queda en el estado 5 (nadie la usa). Con él, en el 4 (enrollada): su cuerpo tiene radio 5 (`bicho+0x54`) y 1,2 veces el desnivel de alto (`+0x58`); su gráfico se ordena con radio 2 y esa altura (`FUN_00558d40` → `FUN_00582030`, el volumen de `graph+0x4c`); y está en `.PUNTOALTO` proyectado en la recta del borde (`FUN_00428b40`), 0,1 hacia el lado de abajo, a la altura de `.PUNTOALTO` menos el desnivel (`ladderWall`).

`ESC-01.ANM` (`ESCALA_EXT` de MAPA0001) tiene la escalera en un solo sprite (`ESCA0001`, 14×55) que baja 46 píxeles en 25 frames: en el 0 está recogida en lo alto del muro, sobre las cuerdas que pinta la tesela `ESCA0002` del mapa; en el 24 cuelga hasta el pie. La macro `ESCALA` (`ESCALA.MAC`, la de `ESCALA_INT` de MAPA0001 y la de las otras once misiones que tienen escaleras) no tiene gráfico: la escalera está pintada en el mapa y empieza desenrollada.

### Desenrollarla (obs.)

`FUN_00527170` necesita los dos sectores y los dos bordes, el estado 4 y un desnivel de más de 10. Reproduce `ESCALERA` hacia delante, pone el estado 2 (desenrollada) y le da su caja de selección (`FUN_0055aaa0`: `bicho+0x144`, la que el guardado llama `.BOXSELESPECIAL`; `FUN_0055c370` la prefiere al rectángulo del sprite). Con `c` = 0,8 veces el desnivel, truncado, y relativa a su punto en pantalla: si la normal del borde de arriba apunta hacia arriba de la pantalla (`ny` < 0), `(−10, 10 − c, 20, c)`, la escalera colgada; si no, `(−10, 10 − c − 40, 40, 40)`, un cuadrado sobre ella (`ladderBox`). Enrollada no tiene caja: se toca por su sprite, y sin gráfico no se toca.

### El toque: `auUsar` y `MSG_ACTUASOBRE` (obs.)

La escalera tiene la máscara de usar `0x101` y `auUsar` la `0x1`: cualquier comando la usa con un toque, como un vehículo o una casa. `auUsar` (`FUN_00432720`, el elemento con el bit `0x100`) le pide `MSGA_ESCALA_GET_PUNTOS`: dos puntos a medio radio del comando de la escalera, uno por la normal de cada lado, con sus sectores; anda (dice `MV`) al de arriba si el comando está por encima de la media de sus alturas, si no al de abajo (`ladderApproach`). Al acabar de andar (`FUN_00432c60`), si la alcanza (`FUN_0055aca0`: su cuerpo, alto como el muro y más, llega a quien está arriba) se gira hacia ella (dentro de 5°, o al agotar la cuenta) y le manda `MSG_ACTUASOBRE`. Si no la alcanza, lo deja.

`MSG_ACTUASOBRE` (`FUN_00527df0`), con la mitad de la escalera = desnivel / 2 (entero) + la altura del sector de abajo en su centro (`ladderMiddle`):
- **Desenrollada (2):** le responde `MSG_SOY_UNA_ESCALA` y el comando la sube o la baja.
- **Enrollada (4):** con `.BAJA` 1 (todas las del juego), se desenrolla si el comando está por encima de la mitad: se desenrolla desde arriba. Con `.BAJA` 0, si está por debajo. Si no, nada.

### Subir y bajar: `AuEscalar` (obs.)

`MSG_SOY_UNA_ESCALA` llega al comando (`FUN_00560bf0`, en `0x56147a`): `FUN_00560100` pone `AuEscalar` de acción y le pasa el mensaje (`FUN_00428f50`). Pide `MSGA_ESCALA_GETINFO` (los dos bordes) y toma el de arriba si el comando está por encima del pie de la escalera más la mitad de su cuerpo (`+0x58`), si no el de abajo. Lo pone junto a la escalera en ese lado: la escalera proyectada en la recta del borde, a su radio más 0,1, a su propia altura (`ladderStance`). Luego `MSGO_MOTOR_SETTREPAR` (`FUN_00428ce0`) con la bandera de escalera, que hace que el motor (`FUN_00445210`, `cmp [esp+0x3c],0`) no mire si el borde es escalable (bit 64 del SEC, §2): sube si el otro lado no está más bajo, baja si lo está. Desde ahí es la escalada de un muro (§5, estado 4; subiendo, `ESCALAR_EMPIEZA`); si el motor no empieza, `IM` y acaba. Mientras sube, los verbos no arrancan y la pila no cambia, como en el muro (§7).

### Lo que no está o es nuestro

- **Recogerla y enrollarla** (`MSGA_OBJETO_RECOGER`, `FUN_00527f60`; `FUN_00527340` y su cuenta en el tick, `FUN_00527400`, estado 3): solo con `.PORTATIL`, y ninguna escalera del juego lo tiene. No se modela.
- **Sin cuerpo sólido** (nuestro): la escalera no tapa el paso, no la alcanzan los tiros ni las explosiones, ni deja polvo; el original le da choque (`CHOC` de `ESCALA.MAC`), que no se modela.
- **Con varios seleccionados**, todos los que saben van a la escalera (nuestro, como con los vehículos y las casas).
- **La marca de la mano** (`C_USAR1.RLE`, `C_USAR2.RLE`) queda donde se tocó mientras van, como al subir a un vehículo (§7); al empezar a subir, la del piolet no sale (el toque no era al muro).

## 9. Abierto

- Qué es `FUN_00594760` y su `0xc`.
- Qué hace la física con un cuerpo al que se le anula la escalada a media pared.
