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

Se crea como cualquier otra, en su `.XYZ` (sin ella, en el primer punto de la ruta) y con la formación de siempre. Nada más crear a todos, `FUN_00465950` manda `MSGA_ORDEN_INITIALIZEPATROL` (`FUN_0054c430`); con el bit 2 llama a `FUN_0054a3f0(casa)`. **Sin casa no hace nada**: esa patrulla empieza fuera y anda su ruta.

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

Al salir se enseña, vuelve a las listas y conserva el ángulo que tenía.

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
