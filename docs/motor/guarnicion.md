# La guarnición: patrullas en casa y refuerzos

Las patrullas que empiezan dentro de un edificio (`STARTATHOME`), cómo salen con la alarma y cómo se reponen desde el cuartel. Sigue a [patrullas-reaccion.md](patrullas-reaccion.md) (los estados del cabo), [alarma.md](alarma.md) (quién manda el evento) y [casas.md](casas.md) (`ClassAcCasa`). La cárcel es de [detencion.md §7](detencion.md).

Método y herramientas en [docs/formatos/ejecutable.md](../formatos/ejecutable.md). Lo observado es del código, sin comprobar jugando. 1 tick = 50 ms. Las cuentas de ticks pueden bailar en uno.

**En corto:**

- Empiezan dentro, sin que nadie las vea ni las oiga, y no hacen caso de nada salvo de su evento.
- Con el evento sale primero el cabo y después los soldados, uno cada 20 ticks. **Una vez fuera no vuelven nunca**: el código de volver existe, pero nadie lo usa.
- Con más bajas que soldados, el cabo va andando al cuartel y saca de golpe los que le faltan, mientras queden.
- Si muere toda la patrulla y tiene `REGENERATEPATROL`, se crea otra entera en ese mismo tick.

## 1. En casa (obs.)

### 1.1 Las claves

`FUN_005bec90` las guarda como bits en `+0x68` de la ficha de la patrulla: `REGENERATE` 1, `STARTATHOME` 2, `SIGUEHUELLAS` 4, `NONSTOP` 8, `LOOKBACK` `0x10`, `REGENERATEPATROL` `0x20`.

| Clave | Por defecto | Qué hace |
| --- | --- | --- |
| `STARTATHOME` | 0 | empieza dentro de `HOME` |
| `HOME` | ninguna | la casa, por su nombre. Si no existe, como si no la tuviera |
| `EXITHOME_EVENTS` | ninguno | un código o una lista: con cualquiera, sale |
| `REGENERATE` | | siempre 1, diga lo que diga el MIS: el cabo pide refuerzos |
| `REGENERATEPATROL` | 0 | se crea otra patrulla cuando muere entera |
| `NUMREGENSOLDIERS` | 0 | en el `acCasa` de la casa (`+0x78`): cuántos soldados puede dar, para todas las patrullas que la comparten |

### 1.2 Entrar al empezar

Se crea como cualquier otra, en su `.XYZ` y con la formación de siempre. **Sin `.XYZ`, en (0, 0, 0)**: es lo que pone el constructor de la ficha (`0x4661b8`), y el lector no lo toca si falta la clave (`FUN_0056bf60`). Le pasa a `PATR_CARCEL` y a otras 25 de las que empiezan en casa, y da igual, porque salen por la puerta. Nada más crear a todos, `FUN_00465950` manda `MSGA_ORDEN_INITIALIZEPATROL` (`FUN_0054c430`); con el bit 2 llama a `FUN_0054a3f0(casa)`. **Sin casa no hace nada**: esa patrulla empieza fuera y anda su ruta.

Con casa, en este orden:

1. El cabo pasa al estado `0xc`.
2. Cada soldado, en orden, recibe `MSGA_ORDEN_STARTATHOME`: modo 1 («en casa»), y entra. En la ficha del cabo lleva las marcas 4 y 8 (`+0x13c`).
3. Entra el cabo, y se hace **invencible** (`MSG_SET_INVENCIBLE 1`).

Los soldados ocupan las plazas de la 0 a la n − 1 y el cabo la n: la primera libre de las 20. Los alemanes entran en todos los tipos de casa (`FUN_00538b20`). Entran al momento, sin esperar a la puerta.

**Dentro** (`FUN_00538530`): sale de las listas de colisión, de la vista y de la selección, no se pinta y se le apagan el motor (`bicho+0x210`) y la vista (`+0x20c`): el tick del bicho (`FUN_0055c0a0`) no los llama. Por eso **su posición sigue siendo la de creación** hasta que sale, y eso cuenta en §2.3.

### 1.3 Qué les llega

| | |
| --- | --- |
| ¿Se les ve, se les oye? | no |
| ¿Ven u oyen? | no. El cabo en `0xc` descarta ruidos, avisos de enemigos y órdenes (`FUN_005511a0`); los soldados en modo 1, casi todo |
| ¿Se les puede matar? | no con tiros ni explosiones. Solo si cae la casa |
| ¿Qué atiende el cabo? | `ORDEN_PATROL_EXIT`, `ORDEN_STARTATHOME`, `ARGG`, `REPORT_PATROLHERIDO` y `REPORT_PATROLMUERTO` |

### 1.4 Si cae la casa con ellos dentro

La casa (`acCasa`, `FUN_004eec60`) pone a 0 los soldados que puede dar y manda a cada uno de los de dentro un impacto `BOMBA` de 100.

- **Los soldados mueren. El cabo no**: `AcMuerte` no hace caso a los impactos de un invencible (`+0x34`; `FUN_005135c0`). Deja de serlo un tick después, al borrar de la formación al último (`FUN_0054aa40`), cuando el impacto ya ha pasado.
- **Se queda dentro para siempre**, oculto y sin motor. Las bajas lo pasan al estado 7, y a los 80 ticks pide el siguiente estado en calma; pero la casa ya no tiene acciones que contesten, así que ni sale ni recibe refuerzos. Desde el 7, tampoco le vale el evento (§2.1).
- Si el cabo ya está fuera, mueren solo los que queden dentro.
- **La puntuación:** cada soldado muerto cuenta como baja (`AcMuerte` manda el evento 3). Se enseñan, pero no puntúan ([mision.md §6.2](mision.md#62-las-fórmulas)). El cabo no cuenta. No decide el final de ninguna misión salvo que su lista lo nombre, y las de la 1 y la 2 no lo hacen.

En la 0001, `CASA_CARCEL` cae con `CARCEL01`. `BUNKER` no tiene `acCasaLogica`: **no puede caer**.

**Una bomba en `CARCEL01`** mata a los soldados de `PATR_CARCEL` antes de que salgan (inf.): la casa cae al empezar a arder, y el cabo necesita 6 ticks desde el evento.

## 2. La salida (obs.)

### 2.1 Quién la pide

`MSGA_ORDEN_PATROL_EXIT`, con un código de sus `EXITHOME_EVENTS` (`FUN_004650b0`). `FUN_0054e3d0`:

| Estado del cabo | Qué hace |
| --- | --- |
| `0xc`, en casa, con casa | pasa a `0xd` |
| `0xe`, volviendo | sale otra vez; no ocurre nunca (§3) |
| cualquier otro | nada |

Así que **el segundo evento se pierde**, también a mitad de la salida, y no se guarda nada para después.

### 2.2 Uno sale: la puerta

En `0xd` el cabo pide `MSGA_PUEDO_BAJAR` cada tick (`FUN_00547230`); el soldado, igual en su modo 2 (`FUN_00545450`). La primera vez (`FUN_005377f0`):

1. Busca el sector de `XYZSALIDA`. Si no hay, no sale y lo repite el tick siguiente.
2. **No mira si la puerta está ocupada**: calcula la colisión (`FUN_00440d90`) y no usa el resultado. Puede salir encima de otro.
3. Lo coloca en `XYZSALIDA`, aún dentro, y avisa a la casa (`MSGA_CASA_GET_OUT`).
4. Según la puerta (`FUN_004ef690`):

| Puerta | |
| --- | --- |
| cerrada o cerrándose | empieza a abrirse, y él sale **al sexto tick** (cuenta de 5, `FUN_00538c30`) |
| abierta | sale **en ese tick** (`MSGA_PUEDO_SALIR` → `FUN_005388a0`) |

La puerta tarda 6 ticks en abrirse, está 5 abierta y tarda 6 en cerrarse: unos 17. Como los soldados salen cada 20, la encuentran cerrada. Abierta solo la pillan con otra patrulla, o con alguien que entra, en la misma casa.

Al salir se enseña y vuelve a las listas. `FUN_005388a0` no le cambia el ángulo.

### 2.3 El cabo y los soldados

**El cabo sale primero.** Con `MSGA_SALIDA_HABITACULO` (`FUN_0054e650`) pide el estado 2, que pasa al 1 si el punto de la ruta está a más de 10: va a él a 2,5 por tick (1,25 × 2). **No pasa por el estado 0**: no se para a reunirlos.

**Los soldados, de uno en uno.** En los estados 1, 2, 3, 5, 6, `0xf` y `0x10` (`FUN_0054cd70`), cuando el contador del estado (`+0x18`) es múltiplo de 20, `MSGA_ORDEN_PATROL_EXIT` al **primero** de la formación que siga en casa. En los estados 0, 4, 7 y 8, a nadie.

- En conflicto (estado 9, `FUN_0054d900`) es la misma regla y el contador empieza en 0, así que el primero recibe la orden al momento. La batalla no los deja dentro.
- Cambiar de estado pone el contador a 0 y retrasa al siguiente.

El soldado sale (§2.2), avisa (`MSGA_REPORT_PATROL_OUT`, `FUN_005477d0`) y pasa al modo 0. El cabo le quita las marcas y, en su tick siguiente, le manda a su sitio de la marcha (`MUEVETE`, modo 5): se forma andando.

**El cabo es invencible hasta que sale el primer soldado**, aunque ya esté a la vista: unos 26 ticks.

**Se para en la puerta.** La espera de siempre (`FUN_00549380`: uno de la primera fila a más de `FORMX + FORMY` de su sitio, solo con el contador por debajo de 30) mira también a los que están en casa, con la posición de creación. Si está lejos de la puerta, el cabo espera 29 ticks antes de echar a andar.

### 2.4 Ejemplo: las dos de la 0001

`T` es el primer tick del cabo en `0xd`.

| Tick | |
| --- | --- |
| T | el cabo, en `XYZSALIDA`, aún dentro; la puerta empieza a abrirse |
| T + 6 | sale, estado 1, contador 0, invencible |
| T + 26 | orden al soldado 0 |
| T + 32 | sale el soldado 0; el cabo ya no es invencible |
| T + 35 | el cabo echa a andar |
| T + 46, + 66, + 86 | orden a los soldados 1, 2 y 3 |
| T + 52, + 72, + 92 | salen |

| | `PATR_CARCEL` (`REXT`) | `PATR_BUNKER` (`RINT`) |
| --- | --- | --- |
| Casa y salida | `CASA_CARCEL`, (1588, 821) | `BUNKER`, (754, 692) |
| Primer punto de la ruta | (1712, 896), a 144,9 | (885, 658), a 135,3 |
| Llega (a menos de 10, en línea recta) | T + 89, más o menos | T + 86, más o menos |

En `PATR_BUNKER` esa llegada coincide con la orden al último soldado. Si llega antes, el contador vuelve a 0 y el soldado 3 sale unos 20 ticks más tarde. **Un test no debería fijar ese último.**

### 2.5 El sucesor (`FUN_0054c130`)

- El de más energía **de los que están fuera**.
- Si todos están en casa, el primero sale al momento (`MSGA_PUEDO_SALIR`) y es el cabo. Si después de eso no hay nadie más fuera y quedan soldados, es invencible, como el anterior.
- Si no hay nadie, se acaba la patrulla, y se mira si se crea otra (§5).

## 3. Volver a casa: no ocurre (obs.)

Hay código (`FUN_0054a610`, estado `0xe`; `FUN_0054e0b0`: el cabo va a menos de 100 de la entrada, mete a los soldados de uno en uno y entra). Pero lo arranca `MSGA_ORDEN_PATROL_GOHOME`, y ese mensaje solo lo manda el propio estado `0xe`, a los soldados. **Al cabo no se lo manda nadie**, ni el motor ni los guiones de las misiones.

Salen una vez por partida y siguen su ruta hasta el final. Los estados `0xe` y 3 no hay que programarlos.

Tampoco va a un punto de salida del mapa mientras le quede cuartel (§4). Y salir del mapa (`FUN_00547670`) lo quita de las listas, pero no es morir: no crea otra patrulla.

## 4. Los refuerzos (obs.)

### 4.1 Cuándo los pide el cabo

Solo al pasar al «siguiente estado en calma» (`FUN_0054b6e0`: al acabar un conflicto, la vuelta de mirar alrededor, una detención…), nunca con blancos. Antes van los presos. Después, si **los soldados que tiene son menos que las bajas** (`+0x94 < +0x98`), `MSGA_ORDEN_GET_MORESOLDIERS(casa)`. Un cabo solo es el caso extremo, no el único.

`FUN_0054a650` acepta si la casa existe y contesta un número distinto de 0 a `MSGA_CASA_GET_NREGENSOLDIERS`. Si no acepta:

- con soldados, estado 0, como siempre;
- solo, al punto de salida del mapa más cercano (`0xf`), y si no hay, estado 0.

**Así que el cabo solo que tiene cuartel con soldados va al cuartel, no fuera del mapa.** Las bajas cuentan también al soldado que ascendió a cabo.

### 4.2 El viaje: estado `0x10`

Va con los que le queden, en formación, a `XYZENTRADA` a 3 por tick (1,5 × 2). A menos de 10, o **si no encuentra camino** (`MSGA_ANDAR_CRISIS`: `FUN_0054e650` no los distingue), llama a `FUN_0046b4c0(cabo, bajas)`.

- Si de camino aparece un blanco, conflicto. Al volver a la calma, los pide otra vez.
- Si de camino cae la casa, llega y no consigue nada.
- No mira si hay comandos cerca ni si lo ven.

### 4.3 Cuántos y cómo

`FUN_0046b4c0` llama a `FUN_0046b170` tantas veces como bajas, **todas en ese tick**, y para al primer fallo. Cada una:

1. Pide a la casa cuántos le quedan. Con 0, falla. También con 25 soldados en la patrulla.
2. Crea un soldado con la ficha de la patrulla: el mismo gráfico, arma y recarga, energía 100, y el siguiente nombre del contador (`PATR_BUNKER_0006`).
3. Suma 1 a los soldados de la ficha (`NSOLDIERS`, `+0x20`; lo usa §5).
4. `MSGA_CASA_SUBSTRACT_NREGENSOLDIERS 1`.

El nuevo **aparece dentro**, no en la puerta: al registrarse con el cabo en `0x10` (`FUN_005495f0`) recibe `ORDEN_STARTATHOME`, y las bajas bajan en 1.

Después, con blancos, conflicto. Sin ellos, estado 0: el cabo se queda parado hasta que estén todos en su sitio, 81 ticks como mucho. Como a los de dentro no los llama nadie en ese estado, se agotan los 81. Luego la ruta, y salen de uno en uno cada 20 ticks (§2.3).

### 4.4 Qué los para

- Que la casa se quede sin soldados. No se rellena.
- **Que caiga la casa**: ya no contesta, y eso vale 0. Un cuartel sin `acCasaLogica` no puede caer.
- Que muera el cabo sin sucesor. Entonces vale §5.

## 5. La patrulla entera: `REGENERATEPATROL` (obs.)

Cuando el cabo muere y no hay sucesor, al final de ese tick, `FUN_0054c130` llama al método `+0x50` de `ClassIntendencia` (`FUN_0046b510` → `FUN_0046adf0`):

1. Quita la ficha de la patrulla. Las de detrás suben un puesto.
2. Si tiene el bit `0x20`, casa, y a la casa le queda **más de 1**, crea otra con N = mín(`NSOLDIERS`, quedan − 1) soldados (`FUN_0046aac0`), al final de la lista (20 patrullas como mucho).
3. Resta N + 1 a la casa: el cabo también cuenta.

`NSOLDIERS` es el de la ficha, con los refuerzos ya creados sumados: puede ser mayor que el del MIS.

La nueva es igual que la primera: la misma ruta desde el principio, los mismos códigos y sin bajas.

- **Con `STARTATHOME`, se queda dentro esperando otra vez su código.**
- Sin él, recibe `ORDEN_STARTATHOME` y `ORDEN_PATROL_EXIT` seguidos: sale en el acto.

Se repite mientras le quede más de 1. El punto 2 es lo que `to-do.md` dejaba abierto.

### 5.1 Ejemplo: `PATR_BUNKER` (4 soldados, 6 en `BUNKER`)

| Qué pasa | Resultado | Quedan |
| --- | --- | --- |
| Mueren los cinco a la vez | N = mín(4, 5) = 4. Otra patrulla de 5 dentro, que espera otro `RINT` | 6 − 5 = 1 |
| Muere también la segunda | 1 no es más que 1: ninguna más | 1 |
| Mueren 2 soldados | bajas 2, soldados 2: no pide | 6 |
| Mueren 3 soldados | 1 < 3: va al búnker, saca 3. Bajas 0, `NSOLDIERS` 7 | 3 |
| …y después mueren todos | N = mín(7, 2) = 2: una patrulla de 3 | 0 |
| Mueren los 4 soldados | va el cabo solo, saca 4. `NSOLDIERS` 8 | 2 |
| Muere el cabo y después un soldado | asciende uno (3, bajas 1); luego 2 y 2: no pide | 6 |
| …y otro más | 1 < 3: saca 3. El cabo queda con 4 | 3 |

`PATR_CARCEL` no tiene nada de esto: `CASA_CARCEL` da 0 soldados y `REGENERATEPATROL` es 0. Su cabo, solo, se va del mapa.

### 5.2 Las bajas de la pantalla de logros

Un soldado creado durante la partida **no cuenta como baja**: la clase que se cuenta (`bicho+0x22c`) solo la pone `FUN_00467860`, al cargar la misión.

## 6. Lo que comparten otras piezas (obs.)

### 6.1 Un comando en una casa con alemanes (SOL-06)

`ClassAcCasa` se defiende sola. Con un comando dentro que no esté detenido (`FUN_004efd50`, `+0x58`):

- La casa entra en la lista de lo que se ve, y quien la ve recibe `MSGA_CASA_VISTA` (`FUN_004ef600`).
- Si la casa **puede dar soldados o hay dentro un alemán vivo**, cada 5 ticks da un impacto de tipo 0 y 30 de daño a cada comando de dentro (`FUN_004f05f0`).
- `MSGA_ESCUPE_ALIADOS` (`FUN_004ef820`) los saca a todos.
- Para el cabo es un blanco en modo 5 (`FUN_0054fe00`), y para el soldado, «Target at home» (`FUN_00543520`).

Los comandos solo entran en las de tipo `0x200`, y en la cárcel con un preso. En la 0001 no se puede coincidir con una patrulla: `BUNKER` es `0x100` y `CASA_CARCEL` no está en `SELE`.

### 6.2 La cárcel (SOL-07.2)

Usa las mismas piezas: entrar, la puerta, salir y las 20 plazas. Lo suyo (`FUN_004ef4e0`, soltar a los presos; `REPORT_PRESO`) está en [detencion.md §7](detencion.md).

### 6.3 Soldados sueltos que empiezan en una casa

Los elementos dentro del `.ELEMENTOS` de otro reciben `MSGA_INSERTA_EN_HABITACULO` al cargar. En casas, solo pasa en la `MAPA0013`: `COMANDO` en `CASA_INICIO`, `FRANCOT` en `CASA_ARTIFIC`, `PRESO` en `CARCEL` y un soldado, `BAP2_REACTIVIDAD`, en `CASA_REACT_SUR`. **Ninguno en la 1 ni en la 2.**

Los demás que salen de una casa lo hacen con su ruta (`acPatrulla`, [alarma.md §1.6](alarma.md)).

## 7. Los datos de las 20 misiones (obs.)

De `MAPA0000` a `MAPA0020`, sin la 0014. Las de entrenamiento (0021 a 0026) no tienen nada.

- **72 patrullas con `STARTATHOME 1`.** 67 en una casa. Las otras 5 no tienen `HOME` y empiezan fuera: `PAT_NORTE_SIDECAR` y `PAT_DE_MAS_ABAJO` (0002), `PAT_LEOPOLDO` y `PAT_CENTRO` (0007), `PATRULLA_CENTRO` (0015).
- **Las 67:** 60 en un cuartel, 2 en una casa sin soldados (`PATR_CARCEL` de la 0001, `PAT_REAC_INICIO` de la 0015), 1 en una cárcel (`PAT_REACT_POZ1`, 0015) y 4 en un `CUARTEL` cuya variable no se define (0010, 0013, 0017 y 0020).
- **61 con `REGENERATEPATROL 1`.** Una, `PATRULLA_CHOQUE` (0015), no tiene `HOME`: no le sirve.
- **`HOME` que no existe:** `PATR_NORTE` (0000) y `PATRULLA_UNIFORME` (0010).
- **`NUMREGENSOLDIERS`** viene casi siempre por la variable `.NumRegenSoldiers` de las macros `CUARTEL` y `CUARTELG`: de 4 a 32.
- **Casas compartidas** por dos o tres patrullas en 0002, 0004, 0007, 0008, 0012, 0017 y 0019, con una sola cuenta. Ninguna pasa de 20 plazas.

| | `PATR_NORTE` | `PATR_ESTE` | `PATR_CARCEL` | `PATR_BUNKER` |
| --- | --- | --- | --- | --- |
| Misión 0001: soldados | 2 | 3 | 4 | 4 |
| `STARTATHOME` | 0 | 0 | 1 | 1 |
| `HOME` | `CARCEL_EXT` | `CARCEL_EXT` | `CASA_CARCEL` | `BUNKER` |
| Soldados que da | 0 | 0 | 0 | 6 |
| Sale con | | | `REXT` | `RINT` |
| `REGENERATEPATROL` | 0 | 0 | 0 | 1 |
| La casa cae con | `CARCEL01` | `CARCEL01` | `CARCEL01` | nada |
| `.XYZ` | (349, 72) | (1672, 499) | no: (0, 0, 0) | (842, 708) |

En la 0000 no hay nada de esto: sus patrullas empiezan fuera y sin casa.

## 8. Lo inferido

- Una variable de macro sin definir (`$NumRegenSoldiers`) vale 0. No se ha seguido cómo la lee el original.
- La patrulla nueva sigue el contador de nombres de su token: la segunda de `PATR_BUNKER` empezaría en `PATR_BUNKER_0006`.
- El conductor del camión de la 0001 ocupa una plaza de `BUNKER` y no estorba: caben 20.

## 9. Para el port

Hoy `PATR_BUNKER` está fuera desde el principio, y **`PATR_CARCEL` no existe**: no tiene `.XYZ`, y `isCharacter` ([missionWorld.ts](../../src/engine/game/missionWorld.ts)) descarta a quien no tiene posición. El código `REXT` no le llega a nadie. Y todo cabo que se queda solo sale del mapa, tenga o no cuartel.

### 9.1 Datos que faltan

`entities.json` ya trae `home` y `jail` en `formation.combat`, los eventos en `tree` (`patrolEvents`) y `NUMREGENSOLDIERS` en las acciones de la casa. Faltan:

| Dato | Dónde |
| --- | --- |
| `startAtHome`, `regeneratePatrol` | `EntityPatrolCombat` ([entities.ts](../../src/formats/entities.ts)), y volver a convertir las misiones. Están en `tree`: también se pueden leer de ahí, como los eventos |
| `soldiers` de la casa | `HouseInit`, en `missionHouses` ([missionWorld.ts](../../src/engine/game/missionWorld.ts)), que hoy solo lo usa para el tipo |
| La posición de una patrulla sin `.XYZ` | [0, 0, 0] en `entities.ts`, y los soldados en formación desde ahí. Hoy es nula, e `isCharacter` descarta a la patrulla entera |

### 9.2 Dónde va cada cosa

| Pieza | Dónde |
| --- | --- |
| La puerta: cuatro estados y su cuenta por casa, y «sale ya» si está abierta | `houses.ts`. La usan también `stepHouseExit` (comandos) y `linkLeave` (hoy saca al momento) |
| Meter al empezar, sin puerta: soldados y luego el cabo | al crear el mundo, con `enterHouse` |
| Los estados `0xc`, `0xd` y `0x10`; los modos 1 y 2; «en casa» e invencible | `SQUAD_STATE`, `SOLDIER_MODE` y las memorias de [squad.ts](../../src/sim/squad.ts) |
| `exitHome` del cabo, y la orden al siguiente cada 20 ticks | `squadBehaviours` (`lead`), y en conflicto `stepCorporal` |
| Pedir refuerzos, antes de `wayOut` | `calmDown` de [squadBrain.ts](../../src/sim/squadBrain.ts) |
| Elegir sucesor entre los de fuera, y crear otra patrulla si no hay | `succeed` y `replaceCorporals` ([patrols.ts](../../src/sim/world/soldiers/patrols.ts)) |
| El invencible no recibe el impacto | `impact` ([impact.ts](../../src/sim/world/impacts/impact.ts)), que hoy no lo tiene |

**Ojo con lo que ya hay:**

- `looks` ([seeing.ts](../../src/sim/world/soldiers/seeing.ts)) y `stepEars` no miran `Unit.house`: tal como están, el que está en casa vería y oiría. En el original no.
- El corte `arrests` deja sin reacción a las cuatro patrullas de la 0001 hasta SOL-07.2. **Salir de casa y crear otra patrulla funcionan con él; pedir refuerzos, no**: `calmDown` no se llama. Hasta entonces se prueba con una patrulla `NONSTOP` de test.
- Al caer la casa, el cabo se queda con `house` puesto y vivo. No hace falta nada más: `standingHouse` ya no lo deja salir.
- El orden de los soldados (`order`) es el de la formación, y puede haber cambiado antes de pedir refuerzos: sale «el primero que siga en casa», no el de menor número.

### 9.3 Personajes nuevos durante la partida

Es lo que no tiene precedente en el port: `World.units` se crea una vez, y las vistas de [gameSession.ts](../../src/engine/game/gameSession.ts), también. Dos maneras:

- **Crearlos de verdad.** El mundo guarda la plantilla de cada patrulla (cabo y soldado) y añade unidades, y el motor crea la vista de las que no conoce. Al restaurar, antes de leer las unidades, hay que volver a crear las que falten.
- **Tenerlos de reserva.** Al cargar, tantos ocultos como dé la casa. En la 0001 son 6 más. Con una casa compartida haría falta la cuenta entera por patrulla: en la 0019, 80.

Las dos dan el mismo juego. Se propone la primera: el coste no crece con los datos, y MEC y las demás misiones la van a necesitar.

Los gráficos no son un problema: son los mismos de la patrulla, ya cargados.

### 9.4 Lo que hay que guardar

Y subir `SAVE_VERSION`:

- de cada casa, los soldados que le quedan y su puerta (estado y cuenta);
- del cabo, los estados nuevos, si es invencible y el `NSOLDIERS` de la ficha;
- de cada soldado, si está en casa y su modo;
- la cuenta de la salida de cada uno (5 ticks);
- las unidades creadas: patrulla, si es cabo o soldado, y nombre; las patrullas nuevas y su orden; el contador de nombres.

`house` ya se guarda.

### 9.5 Cómo partirlo

Es más grande que una L. Tres entregas:

1. **SOL-08.1 · En casa y salir** (M). §1, §2 y la puerta. No crea a nadie. Con ella, en la 2, `RINT` y `REXT` ya sacan a las dos patrullas, aunque no reaccionen.
2. **SOL-08.2 · Crear personajes en marcha** (M). §9.3 y §5: la patrulla entera. Se puede ver en la 2 con el corte puesto.
3. **SOL-08.3 · Los refuerzos** (S). §4. **Antes de SOL-07.2**, para que el cabo de `PATR_BUNKER` no se vaya del mapa.

El comando en una casa con alemanes (§6.1) no entra: es de SOL-06 y SOL-04.7. En la 1 y la 2 no se da con patrullas.

### 9.6 Pruebas

1. **En casa.** `PATR_BUNKER` no se ve, no ve a un comando en la puerta y no le afecta una bomba en (754, 692).
2. **La salida**, con los números de §2.4: cabo en T + 6; soldados en T + 32, T + 52 y T + 72, sin fijar el último.
3. **El segundo `RINT`**, a mitad de la salida o después: no cambia nada.
4. **Invencible**: un tiro al cabo entre T + 6 y T + 31 no le hace nada; en T + 33, sí.
5. **Cae `CARCEL01`** con `PATR_CARCEL` dentro: 4 bajas, el cabo vivo e invisible, y `REXT` ya no saca a nadie.
6. **La tabla de §5.1**, fila a fila.
7. **Una casa con sitio para otra patrulla**: dos que comparten cuenta (como `CUARTEL1` de la 0007, con 5) no sacan más de 5 entre las dos.
8. **Guardar** a mitad de la salida y con soldados creados.

## 10. Abierto

- **Comprobar jugando** la salida en la 2: el ritmo de 20 ticks y los 29 que el cabo espera en la puerta.
- Si el último soldado de `PATR_BUNKER` recibe la orden antes o después de que el cabo llegue a su ruta (§2.4).
- Qué ángulo tiene la puerta al empezar y cuál deja al acabar de abrirse. Solo se ve en `PBUNK01`: es de NIV-04.
- Cómo lee el original una variable de macro sin definir (§8).
- El orden entre el `REXT` de una explosión en `CARCEL01` y la caída de la casa. No cambia el resultado: el cabo no llega a salir.

## 11. Direcciones

| Qué | Dónde |
| --- | --- |
| Lector de `.PATRULLAS` / inicio de la patrulla | `FUN_005bec90` / `FUN_00465950`, `FUN_0054c430` |
| Empezar en casa: cabo / soldado | `FUN_0054a3f0` / `FUN_00543c10` |
| Salir: orden / tick del cabo / orden y tick del soldado | `FUN_0054e3d0` / `FUN_00547230` / `FUN_00543d60`, `FUN_00541d20` |
| Uno cada 20 ticks: marcha / conflicto | `FUN_0054cd70` / `FUN_0054d900` |
| Ya está fuera / espera a la primera fila | `FUN_005477d0` / `FUN_00549380` |
| Entrar / pedir salir / cuenta / salir | `FUN_00538530` / `FUN_0053a470`, `FUN_005377f0` / `FUN_00538c30` / `FUN_005388a0` |
| Casa: mensajes / tick y puerta / salir / caer | `FUN_004efd50` / `FUN_004f07e0` / `FUN_004ef690` / `FUN_004eec60` |
| Casa: comandos dentro / a la vista / echarlos | `FUN_004f05f0` / `FUN_004ef600` / `FUN_004ef820` |
| Sucesor / siguiente estado en calma | `FUN_0054c130` / `FUN_0054b6e0` |
| Refuerzos: pedir / crear los que faltan / crear uno / registrarlo | `FUN_0054a650` / `FUN_0046b4c0` / `FUN_0046b170` / `FUN_005495f0` |
| Otra patrulla / crear una patrulla / cabo / soldado | `FUN_0046adf0` / `FUN_0046aac0` / `FUN_004684d0` / `FUN_00468da0` |
| Volver a casa (no se usa) | `FUN_0054a610`, `FUN_0054e0b0` |
| Tick del bicho: motor y vista apagados | `FUN_0055c0a0` (`+0x210`, `+0x20c`) |
