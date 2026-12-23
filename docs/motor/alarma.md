# La alarma general

Los sensores que mandan un código a la misión, la sirena que tocan los de zona, su indicador y a quién le llega el código. El canal de los eventos está en [ruidos-eventos.md](ruidos-eventos.md#12-los-eventos-obs), los ruidos que oyen los sensores, en su §1.1, y lo que hace una patrulla con el suyo, en [patrullas-reaccion.md](patrullas-reaccion.md).

**obs.** = leído en `Commandos.exe`; **inf.** = deducido; **nuestro** = decidido aquí. Direcciones con la base de `python tools/re/exe.py`.

## 1. El original

### 1.1 Los sensores de zona (obs.)

`ClassGestorPorZonas` (vtable `0x6fb9a8`) tiene dos hijas: `_Sonidos` (`0x6f3210`, `mundo+0x1480`, clave `.SENSORES_SND_ZONA`) y `_Explosiones` (`0x6f31e0`, `mundo+0x147c`, clave `.SENSORES_EXP_ZONA`). El lector, `FUN_0060fb90`, hace un registro de `0x14` bytes por entrada:

| Campo | Qué es |
| --- | --- |
| `+0` | la zona, por su `.ZONA`: el índice de la primera con ese nombre exacto entre las áreas del SEC (`FUN_006106a0`). Si no está, no salta nunca |
| `+4`, `+8` | la palabra y el bit de la zona en la máscara de cada sector (`sector+0x2c`). Caben 160 zonas |
| `+0xc` | el código: `.UMENSAJE` (un número) o, si falta, `.MENSAJE` |
| `+0x10` | el rango: 1 ambiente, 2 atención, 4 peligro, 7 todos |

**`.RANGO` no lo lee el juego.** Tras cada registro se llama a `FUN_0060f610`, que pone siempre un 4. La cadena `.RANGO` solo la usa `FUN_0060f630`, que es lo que escribe el editor de misiones. Así que **un sensor de sonidos solo salta con los ruidos de peligro** (tipo 3), diga lo que diga el MIS: tiros, `PING`, ráfagas, explosiones y el «¡alarma!» (`ALRM`). No con «¡alto!», «¿quién va?», «¡un muerto!» ni el señuelo.

**El reparto** (`FUN_0060f8c0(sector, tipo)`): con un sector, recorre los registros en orden y por cada uno cuya zona tenga ese sector y que admita el tipo manda su evento (`FUN_00465300`): el 6 los de sonidos (`0x60faf0`) y el 5 los de explosiones (`0x60fb40`). El rango de los de explosiones no se mira (`FUN_00591d80` siempre da 1).

**Cuándo:**

- **Sonidos:** `FUN_005d9cb0`, al final de la fase de acciones, cuando todos han actuado y antes de envejecer los ruidos. Pasa todos los de una vez y después los que duran, cada uno por el sector de su punto B. Como un ruido de una vez vive dos ticks, **su sensor salta en dos ticks seguidos**; con uno que dura, en todos.
- **Explosiones:** al empezar `FUN_00598140`, antes de los detectores de las casas y los árboles, con el sector de la explosión. La llaman el daño de toda explosión (`FUN_005754e0`), el tiro de un cañón (`0x5d1877`) y la carga de profundidad (`0x53055b`). Las casas y los vehículos que revientan no hacen ruido, pero su explosión sí salta.

### 1.2 Los sensores sueltos (obs.)

Son acciones de un elemento. Mandan el tipo 0: **ni sirena ni indicador**.

| Acción | Qué hace |
| --- | --- |
| `acSensorSonido [ .EVENT código ]` (vtable `0x6eed9c`, lector `0x529ec0`, mensajes `0x529fa0`) | manda su código con **cada** `MSGA_SONIDO_PELIGRO` o `_PANICO` que le llega: cada ruido de peligro que oye, cada tick, sin límite. `MSGA_ARGG` (su elemento muere) la apaga para siempre |
| `acBuscaAyuda [ .EVENTO código ]` (vtable `0x6ebbf0`, lector `0x4e9170`, mensajes `0x4e92c0`) | igual, y también con `MSGA_ENEMIGO_VISTO`, pero **una sola vez**: después pone su código a 0. Al leerse apaga la vista de su elemento. Solo la usa un elemento de `MAPA0002` |

Las dos oyen por el `.OIDO` de su elemento: su punto, el radio de cada código y sin los ruidos propios. `Oido01` manda `_PELIGRO` por los de tipo 3 y `_PANICO` nunca.

En las misiones 1 y 2 hay uno: `CASA_CARCEL`, de la 2, en (1588, 821), con el código `REXT`. Cae con `CARCEL01` (`.TOKENCASA`), y entonces deja de oír.

### 1.3 La sirena (obs.)

Los tipos 2, 5 y 6 llaman primero a `FUN_00465470` y después reparten el código. Si `ClassIntendencia+0x2f4c` no es 0 (vale 1 al empezar la misión):

1. pone el volumen (`+0x2f50`) a 0,75 y `+0x2f48` a 1: está sonando;
2. enciende el indicador (`FUN_00594880(1)`);
3. arranca su sonido, `SIRN` (`SIRENA01.WAV`), sin lugar: ni la distancia ni el lado lo cambian;
4. pone `+0x2f4c` a 0: **una vez por misión**.

`SIRN` tiene radio en la tabla de los ruidos, pero `#SIRN` lo crea `FUN_005d8b20`, que solo hace un sonido: **no es un ruido** y nadie lo oye.

**Cada tick** (`FUN_004683f0`, el de la misión, el primero de la fase de acciones): volumen −0,0015. Si sigue por encima de 0, es el nuevo; si no, para el sonido, `+0x2f48` = 0 y **apaga el indicador**. Con números de 32 bits son exactamente **500 ticks (25 s)**.

La intendencia de la misión 2 crea otro `#SIRN` (`+0x2fb0`) que no usa.

### 1.4 El indicador (obs.)

Es `ClassLinterna` (vtable `0x6fb7a4`), una ventana de la interfaz que se ve mientras suena la sirena y se apaga con ella. `FUN_0060adb0` pinta `ALMR0000.RLE` y encima, centrado, el ciclo `ALMR0001`, `ALMR0002`, `ALMR0001`, `ALMR0003` (tabla `0x772938`), un paso por repintado. Los sprites están en `DATOS/RECURSOS/BMPS/SYSTEM/GLOBAL/GLOBAL.WAD`; el sitio sale de la tabla `0x7b3640`, ventana `0x14` (`FUN_005ec310`).

`ALARMA00` a `ALARMA03` no son el indicador: los carga `FUN_005db9a0` como elementos del mapa, ninguna misión los trae y a quien los pinta (`FUN_005dba30`) no lo llama nadie.

### 1.5 A quién le llega el código (obs.)

`FUN_004650b0(código)`, por este orden:

1. el guion de la misión (`vtbl+0x44`), vacío en la base, en la 1 y en la 2;
2. cada patrulla, en su orden: si está en sus `EXITHOME_EVENTS`, `MSGA_ORDEN_PATROL_EXIT`; si está en sus `REACT_EVENTS`, `MSGA_TRIGGER_REACT`;
3. los elementos con `.REACTIVIDADES` que lo tengan, en el orden en que se cargaron y 20 como mucho: `MSGA_TRIGGER_REACT` con el código.

Los nombres se comparan exactos (`FUN_005be3d0`). El mensaje no deja nada guardado: el sargento solo atiende la salida en su casa (estado `0xc`) o volviendo a ella (`0xe`), y si no la ignora (`FUN_0054e3d0`).

### 1.6 El cambio de ruta de `acPatrulla` (obs.)

Con `MSGA_TRIGGER_REACT` (`FUN_00517cd0`) busca el código entre los nombres de sus rutas, sin distinguir mayúsculas. Si varias valen, la última. Cuenta la ruta en la que no está, o también la suya si espera un evento (`+0x60`). La deja pendiente (`+0x2c`, `+0x68`); con el recorrido terminado (estado 1), nada.

**Cuándo cambia** (`FUN_00518650`): al empezar el tick de la acción, si está parado en un punto (también durante la espera), al final de una ruta `STOPPED` o esperando un evento, y además el punto tiene `.ENLAZAR` o espera un evento. Entonces empieza la ruta nueva por su punto 0, en ese mismo tick. Si va dentro de algo que lo exige (inf.: una casa), antes pide salir durante 25 ticks como mucho.

`.ESPERAEVENTO n`, distinto de 0, es un parámetro de la acción (`FUN_005172a0`): no empieza a andar hasta que un código nombre una de sus rutas.

El `.EVENTO` de un punto manda su código, tipo 0, al llegar (`0x5179b8`).

### 1.7 El `.UMBRAL` del oído (obs.)

**No lo usa nadie en el juego.** Solo lo lee `WinEditClassOido01` (`0x5b5100`, `0x5b51e0`), la ventana del editor de misiones; el lector de `Oido01` (`0x5b50f0`) no hace nada.

### 1.8 Los datos de las misiones 1 y 2

| Misión | Dato |
| --- | --- |
| 1 | `.SENSORES_SND_ZONA [ [ .ZONA CAMP .MENSAJE REAC ] ]`. Nadie escucha `REAC`: es solo la sirena |
| 2 | `.SENSORES_EXP_ZONA [ [ .ZONA CAMPAMENTO .MENSAJE RINT ] ]` |
| 2 | `.SENSORES_SND_ZONA [ [ .ZONA CAMPAMENTO .MENSAJE RINT .RANGO [ PELIGRO PANICO ] ] ]` |
| 2 | `CASA_CARCEL`: `acSensorSonido [ .EVENT REXT ]` |
| 2 | `PATR_BUNKER` sale de su casa con `RINT` y `PATR_CARCEL` con `REXT` (`.EXITHOME_EVENTS`) |

Ningún elemento de las dos tiene `.REACTIVIDADES`: aparecen en `MAPA0002`.
