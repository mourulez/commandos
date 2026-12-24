# Los soldados: calma, alerta y disparo

Qué hacen los soldados alemanes: en calma (fumar, barrer con la vista) y lo que hace su cerebro con lo que ven (girarse, gritar, disparar, ir a mirar un cuerpo o una pisada) y con lo que oyen. Qué ven está en [vision.md](vision.md#la-detección-observado); qué se oye y a qué distancia, en [ruidos-eventos.md](ruidos-eventos.md); cómo disparan, en [disparo.md](disparo.md). La alarma general y las patrullas en alerta quedan para más adelante. Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce y falta comprobarlo.

## Las acciones de un soldado

`BAP2.MAC` y `BANPE2.MAC` dan a cada soldado varias acciones con su `CARISMA`. Las que cuentan en calma son estas:

| Acción | Carisma | Clase (vtable) | Qué hace en calma |
| --- | --- | --- | --- |
| `AcBap2` / `AcBanpe2` | 600 | `ClassAcBap2` `0x6eb51c` / `ClassAcBanpe2` `0x6eab5c` | el "cerebro": estados de alerta y, en calma, fumar (solo `BANPE2`) |
| `AcBap1` / `AcBanpe1` | | `ClassAcBap1` `0x6eb49c` / `ClassAcBanpe1` `0x6eaad4` | el cerebro de los `BAP` antiguos (`AcBap`, abajo) |
| `AcVigilar` | 400 | `ClassAcVigilar` `0x6efeec` | barre con la cabeza de la vista (no con el cuerpo) |
| `acPatrulla` | 200 | `ClassAcPatrulla` `0x6ee240` | la ruta (solo `BAP2`, fase 4) |
| `AcPisar` | 100 | | las pisadas ([pisadas.md](pisadas.md)) |

`AcBanpe2` hereda de `AcBap2`: su constructor (`FUN_004d9760`) llama al de `AcBap2` (`FUN_004e0430`, que con `FUN_004dbc20` deja `+0x180 = 0`), cambia la vtable y pone **`+0x180 = 1`: fumar activado** y `+0x178 = 1` (el centinela, §[El centinela](#el-centinela-fun_004de720)). Los dos comparten la lectura del MIS (`FUN_004dfb40` → `FUN_004da390`: `NERVIOSISMO`, `COMPANERO`, `ZONAPERMITIDA`…) y el tick (`FUN_004dc990`).

**La vtable de `AcBanpe2`** (`0x6eab5c`) tiene todos los métodos de `AcBap2` (`0x6eb51c`) salvo el destructor (0), el 9 (que acaba en la misma función, `0x4d98c0`) y el **25**: el centinela también va a mirar los cadáveres y las pisadas (m16 y m20 son los de `AcBap2`). El método 25 da el punto al que vuelve en 0x12: el de `AcBap2` (`0x4df700`) se lo pide a su patrulla con `MSGA_PATRULLA_GETNEXTPOINT`, que `acPatrulla` (`FUN_00517cd0`) contesta con el punto al que va (`+0x6c..+0x74`); el de `AcBanpe2` (`0x4d9710`) da su casa, la posición que guardó en el estado 3 (`+0x70..+0x78`). `AcBap` no tiene método 25.

**`AcBap1` y `AcBanpe1`** (constructores `FUN_004df4e0` y `FUN_004d8f20`) usan **todos los métodos de `AcBap`** (`0x6eac0c`) salvo el destructor: no tienen los estados de `AcBap2` (0xa, 0xc, 0x12…). `AcBanpe1`, como `AcBanpe2`, pone `+0x178 = 1` y `+0x180 = 1`. En `MAPA0001` hay dos `AcBap1` (uno con `acPatrulla`) y un `AcBanpe1`, el `BANPE1_BARRERISTA` (NERV 20, con `AcControladorBarrera`); en `MAPA0000`, ninguno.

## El cerebro (`AcBap`, `AcBap2`, observado)

El método 11 de `AcBap2` (`FUN_004e10a0`) es una máquina de estados sobre `+0x24`. Los estados 0xa, 0xc, 0xd, 0xe y 0x12 son de `AcBap2` (ir a mirar, escanear a cuatro lados, la casa aliada, volver a la patrulla). Cualquier otro va a `FUN_004dea90`, el método 11 de `AcBap` (el de `BAP1` y `BANPE1`), donde están los estados de calma y los del enemigo (§[En alerta](#en-alerta-observado)):

- **Estado 3** (al empezar): guarda la posición, y si fumar está activado (`+0x180`) fija la primera espera (`FUN_004da900`). Pasa al 4 (`FUN_004d9b40`).
- **Estado 4** (en calma), solo con `+0x34 == 0`: contadores, `FUN_004dc140` (los compañeros), `FUN_004de720` (el centinela), con `+0x180` el **reloj de fumar** `FUN_004de950`, con `+0x170` `MSGA_PATRULLA_INVERT_ROUTE` y, al final, el evaluador (`0x4df24d`). En `AcBap2`, antes: con `+0x2b0` (fuera de su patrulla), **0x12**, y ese tick nada más (0x12 no es un estado de `AcBap`, así que `FUN_004dea90` no hace nada).

### El centinela (`FUN_004de720`)

Con `+0x178` (`AcBanpe1` y `AcBanpe2`), en el estado 4: el contador `+0x17c` baja y, por debajo de 1, vuelve a 70. Entonces, si el ángulo del cuerpo no es exactamente el de casa (`+0x6c`), deja de fumar si fumaba (`FUN_004dca30`) y `MSGO_MOTOR_SETANG(+0x6c)`; y si está a más de 5 de casa (distancia² > 25 con `+0x70`, `+0x74`), deja de fumar, `MSGO_MOTOR_GOTO(+0x70)` (recto, sin buscador) y el contador a 7. Los dos empiezan a 0 (`FUN_004dbc20`): mira en el primer tick de calma y después cada 70.

### Fumar (`FUN_004de950`)

Cada tick del estado 4:

1. `+0x188` (cuenta atrás) baja 1. Mientras sea mayor que 0, nada más.
2. Si está fumando (`+0x184`): `FUN_004dca30` deja de fumar (`+0x184 = 0`, quita la petición de animación y resta un fumador) y pone una espera nueva.
3. Si no: si el bicho está en calma (`bicho+0x11c == 0`), mira exactamente hacia el ángulo que tenía al asentarse (`+0x6c`, comparación de `float`) y no hay **más de 14 fumando** en todo el mapa, empieza a fumar: pide `FUMAR` (`FUN_004dc8e0`, modo 2), `+0x184 = 1`, **`+0x188 = 500`** (25 s) y suma un fumador. Si no se cumple, pone una espera nueva sin fumar.

**La espera** (`FUN_004da900`): un contador **compartido por todo el mundo** (`[[mundo+0x40]+0x1454]+0x2f78`) sube 1 y elige un factor de una tabla de 40 `float` en `0x769070`:

```
n = ++contador
espera = trunc(T[n mod 40] · 700 + 300)          // 700 y 300: doubles 0x6eac98 y 0x6e22c0
T = 0.1 0.3 0.7 0.4 0.2 0.9 1.0 0.5 0.6 0.8 0.2 0.1 0.5 0.9 0.7 0.3 0.4 0.2 0.5 1.0
    0.3 0.8 0.4 0.3 0.8 0.6 0.5 0.3 0.7 0.2 0.9 0.6 0.4 0.7 0.5 0.5 0.2 1.0 0.3 0.3
```

Entre 370 y 1000 ticks (de 18,5 a 50 s). El número de fumadores está al lado, en `+0x2f7c`. Como el contador es común, la espera de cada soldado depende del orden en que lo piden todos: no es aleatoria, pero tampoco es de cada uno.

**La animación.** `FUN_004dc8e0(modo)` rellena una petición de animación que la acción tiene en `+0x238`: modo 0 ninguna, 1 `CORRE`, 2 `FUMAR` (nombre en `+0x254`, `+0x250 = 2`, activa en `+0x244`, cambiada en `+0x240`). La petición está en una lista del bicho (`bicho+0x190`) ordenada por prioridad (`FUN_004da0a0`, `FUN_004da190`). Que el gráfico pinte la petición activa de más prioridad y, sin ninguna, su secuencia normal es inferido: no se ha leído quién recorre esa lista. `FUMAR` (`ALEMAN2.ANM`) es en bucle, 20 frames en 80 ticks: en 500 ticks da 6,25 vueltas y se corta a mitad.

## En alerta (observado)

Los nombres de los estados y los eventos salen de la depuración (`FUN_004db7e0`).

**Estado** (`+0x24`): 3 Inicializando, 4 PATRULLANDO (la calma), 5 Mirando Companero, 6 Girando, 7 Con Objetivos, 8 Escaneando, 9 Escaneando media vuelta, 0xa Escaneando Andando, 0xb Escaneando fijando vista, 0xc Escaneando cuatro lados, 0xd Andando hacia casa aliada, 0xe Dentro de una casa aliada, 0xf Disparando, 0x10 Disparando al suelo, 0x11 Buscando Pisadas, 0x12 Volviendo a la patrulla, 0x13 Muerto, 0x14 No funciona.

**Evento** (`+0xd4`), lo que lo ha sacado de la calma, por prioridad: 0 ninguno, 1 charlatán, 2 pisada, 3 cadáver, 4 sonido, 5 alemán atacando, 6 casa con aliado, 7 aliado (el enemigo). Solo se atiende uno mayor que el que hay.

**El evaluador** (`FUN_004dc660`) prueba en orden y se queda con el primero que actúa: m17 (enemigo), m19 (casa), `FUN_004dae50` (alemán atacando), `FUN_004dafe0` (sonido), m16 (cadáver), m20 (pisada), m22 (charlatán). **Solo lo llaman los estados 4 (al final del tick de la calma, `0x4df24d`), 8, 9, 0xa, 0xb, 0xc, 0x10, 0x11 y 0x12.** En 0xa, 0x10 y 0x12, antes de nada (si actúa, el estado no hace más ese tick); en 8 y 0xb, antes de bajar el contador, que baja aunque haya actuado; en 9 y 0x11, después del contador. En 6, 7 y 0xf no se evalúa: con el objetivo fijado, m17 no se repite. m17 no mira el evento.

**Lo que se olvida cada tick** (método 10, `FUN_004d9b90`, al final del tick; el de `AcBap2`, `0x4df6e0`, pone antes `+0x2c0 = 0`): el objetivo (`+0x120`, `+0x124`), el cadáver (`+0x110`), la pisada (`+0x138`), «se mueve» (`+0x150`), «ha visto a un enemigo muerto» (`+0x154`), los enemigos vistos (`+0xcc`) y otros (`+0x8c`, `+0x158`, `+0x15c`, `+0x16c`, `+0x170`, `+0x174`, `+0x18c`, `+0x1fc`).

| Método | AcBap `0x6eac0c` | AcBap2 `0x6eb51c` | Qué |
| --- | --- | --- | --- |
| 4 | `0x4dd910` | `0x4dfd00` (delega) | mensajes |
| 11 | `0x4dea90` | `0x4e10a0` | máquina de estados |
| 12 / 13 | `0x4dcdc0` / `0x4dcab0` | `0x4e07f0` / `0x4e0590` | entrar / salir de un estado |
| 16 | `0x4dc6e0` | `0x4e0fc0` | cadáver |
| 17 | `0x4d9ea0` | `0x4d9ea0` | enemigo |
| 18 | `0x4d9f10` | `0x4e0cd0` | ir a investigar un punto |
| 20 | `0x4d9f60` | `0x4e1020` | pisada |
| 21 | `0x4db180` | `0x4e0f60` | sonido |

### Lo que apunta (`FUN_004dd910`)

En 0x13 y 0x14 no atiende nada.

- **Un alemán muerto visto** (`ELEMENTOVISIBLE`, bando 1 con `FL_MUERTO`), si es el primero (`+0xdc`): lo apunta (`+0x110`, posición `+0x114..`, sector `+0xe4`), `MSGO_VISTA_ZOOMIN(distancia + 30)`, dice **`VMUE`** («¡un muerto!», `FUN_004d9e70`) si no está en 0xf ni 0x10 y su bicho tiene `flags & 0x60` (`FUN_004da260`), y `+0xe0` = 1: tendrá que dar la alarma al acabar de escanear.
- **`ENEMIGO_VISTO`** → `FUN_004dc370` (abajo).
- **`PISADA_VISTA`**: con evento < 3, la apunta (`+0x138`, posición, sector, ángulo de su dueño al dejarla); si no, como pendiente (`+0x214`) con su **propietario** (`+0x230`). Solo llegan las que deja pasar la tabla del vigía (`FUN_0050e230`, [vision.md](vision.md#la-detección-observado)): las que son nuevas para ella.
- **`MSGA_IMPACTO`**: alerta = NERV·20 y `+0xd8` = 1 (le han dado). `MSGA_ARGG`: estado 0x13.
- **`MSGA_SONIDO_PELIGRO`** (y `_PANICO`) y **`MSGA_SONIDO_ATENCION`**: abajo, §[Los ruidos](#los-ruidos). `MSGA_SONIDO_AMBIENTE` no lo atiende.

### La alerta

**`NERVIOSISMO`** (`+0x7c`, `FUN_004da390`): el `.NERVIOSISMO` del MAC, **como mínimo 1** (abajo, NERV). Los `BAP2` y `BANPE2` de las dos misiones dejan `$UmbralNerviosismo` vacío: tienen 1. El `BANPE1_BARRERISTA` de `MAPA0001`, 20.

**La alerta** es `bicho+0x11c`; el tick del bicho (`FUN_0055c0a0`, `0x55c1d9`) la baja 1 por tick, sin pasar de 0.

**Al ver a un enemigo** (`FUN_004dc370`): `+0xcc`++, a la lista de enemigos (`+0x234`) y es el último visto (`+0x1e4`, que nadie borra). **Un enemigo muerto** (un comando muerto: el vigía manda cualquier elemento del bando 2, vivo o muerto, como `ENEMIGO_VISTO`) no pasa de ahí: no es objetivo ni sube la alerta; `FUN_004dad00` devuelve 0 (también con el detenido en modo 1 o 2; en modo 3, alerta = NERV·20 y 1) y queda `+0x154` = 1. Si está vivo, **alerta += trunc(2·d²)**, con d lo que se ha movido en este tick (`FUN_0055afd0`), y si sube, «se mueve» (`+0x150`); **si no es un comando**, alerta = NERV·20. Si es el más cercano (o el primero), es el objetivo (`+0x8c`; su punto y su nombre, `+0x94..+0xac`, se quedan después del tick: son los que usa `FIJAR_VISTA`); **a menos de 50**, alerta = NERV·20. Si ya ha visto un muerto, alerta += `max(1, NERV/25)`.

**El tick** (`FUN_004dc990`), fuera de 0x13 y 0x14: primero la máquina (método 11); luego, con alerta > NERV, `MSGA_PATRULLA_SETVEL(2,5)` (`FUN_004da970`), y al bajar, `VELNORMAL`; con `+0xcc` > 2 y el enemigo moviéndose, alerta = NERV·20; luego los temporizadores, `FUN_004dc210` (alertado, hace hostil a su objetivo, y lo suelta al perderlo o cambiarlo: [detencion.md §1.2](detencion.md#12-los-soldados-sueltos-y-los-demás-nunca-detienen-pero-lo-hacen-hostil); `markHostile`) y el método 10.

Inf.: con NERV = 1, cualquier paso en el cono basta para disparar; un comando quieto a más de 50 no sube la alerta.

### Girarse, `ALTO` y disparar

- **m17**, con objetivo: **`ALTO`** (`FUN_004d9ca0`: `FUN_005da680(2, 'ALTO', bicho, 0,75)`, y `MSGA_HAS_SIDO_DESCUBIERTO` / `MSGA_ALTO` a los enemigos: el segundo solo avisa en el retrato, **no para al comando**, [detencion.md §3.3](detencion.md#33-msga_alto-no-para-a-nadie-salvo-con-una-opción)), evento 7, **estado 6**.
- **6**: se gira hacia el objetivo (inf., `FUN_004dc800`), 5 ticks; luego 7.
- **Entrar en 7**: deja de ver alemanes atacando y perros (`CLEARVIS(0x480)`), **`FL_VIS_ALEMAN_ATACANDO`**, apunta (`FUN_004dc870`), **`CAFU`** (carga el fusil) si la alerta < NERV, `+0x1d8` = 40.
- **En 7**: sin objetivo, lo pierde (`FUN_004dc030`). Con objetivo y **alerta ≥ NERV, pasa a 0xf** y, sin volver, sigue con lo de 7: el contador baja si es mayor que 0 y, con el enemigo moviéndose y el contador por debajo de 1, **`ALTO`** y 40 otra vez. En 7 no se apunta cada cierto tiempo. Salir: `MSGA_DISPARAR_OFF`.
- **`FUN_004dc870`** (al entrar en 7 y cada 10 ticks en 0xf): guarda la posición y el ángulo del objetivo (`+0xfc..+0x10c`), gira el motor, fija la vista (`MSGA_FIJAR_VISTA`) y `MSGA_APUNTAR_AT(ángulo)` al arma.
- **0xf** (`0x4defc5`): sin objetivo, lo pierde (`FUN_004dc030`); al entrar, `MSGA_DISPARAR_ON(objetivo)`, `+0x1d8` = 10; otro objetivo (`+0x1e0`), otra vez; cada 10 ticks, `FUN_004dc870`. Al salir (`0x4e0590`), `APUNTAR_OFF` y `DISPARAR_OFF`. El arma: [disparo.md §1.8](disparo.md#18-los-soldados-classacdisparar-obs).
- **`FUN_004dc030`** (pierde el objetivo, en 7 y 0xf): `bicho+0x224` = 100, `FUN_004db360(0)`, sale de la lista con el bit `0x10`, quita `FL_VIS_ALEMAN_ATACANDO` (`0x400`), `SETVIS(+0xd0)` y llama a su **método 14** (`+0x38`). **No toca el evento** (sigue en 7).
- **Método 14 de AcBap2** (`0x4e0d40`): `MSGA_APUNTAR_OFF` a su propio bicho (guarda el arma: solo actúa si está apuntando), **investiga** la última posición a la que apuntó (`+0xfc`, sector `+0x108`; `FUN_004e0cd0`, abajo: 0xa o, sin ruta, 8 con 100 ticks) y dice **`QIEN`** («¿quién va?», `FUN_004d9e40`). El de AcBap (`0x4daac0`), el de los `BAP1`: con `+0x154`, `DISPARAR_OFF`, `APUNTAR_OFF` y 8; si no, **0x10** (disparar al suelo, `MSGA_DISPARAR_SIN_OBJETIVO`, 10 ticks y 8 con `QIEN`). **AcBap2 no pasa nunca por 0x10.**
- **0x10, disparar al suelo** (solo `AcBap`): al entrar, `FUN_004db6c0(+0xfc)` (se gira hacia el último punto al que apuntó, fija la vista, `APUNTAR_AT`), 10 ticks, `MSGA_DISPARAR_SIN_OBJETIVO(+0xfc)` y `VIGILAR_ON`. Cada tick, el evaluador; si no actúa y el contador llega a menos de 1, **8** (sin punto, 100 ticks) y **`QIEN`**. Salir: `DISPARAR_OFF`.

### Entrar y salir de un estado

`AcBap` (`FUN_004dcdc0` / `FUN_004dcab0`); `AcBap2` (`0x4e07f0` / `0x4e0590`) trata los suyos y delega el resto en `AcBap`.

| Estado | Entrar | Salir |
| --- | --- | --- |
| 4 | evento 0, quita «atacando» (`0x400`), `VIGILAR_ON`, `ZOOMOUT`, `REACTIVAR_ACCION_SECUNDARIA`, `PATRULLA_UNPAUSE`, `MOTOR_SETANG(+0x6c)` | `DESACTIVAR_ACCION_SECUNDARIA`, `PATRULLA_PAUSE`, `+0x34` = 0, deja de fumar |
| 5, 0xb | 0xb: se para, contador = el argumento, `FIJAR_VISTA`, se gira, `SETANGCABEZA(0)` | `VIGILAR_ON` |
| 6 | se para, se gira hacia el objetivo (`FUN_004dc800`), 5 ticks | |
| 7 | `CLEARVIS`, «atacando», apunta (`FUN_004dc870`), `CAFU` si alerta < NERV, 40 ticks | `DISPARAR_OFF` |
| 8, 9 | se para; contador = el argumento o `+0x88` (**100**, del constructor `FUN_004dbc20`); `VIGILAR_ON`; con un punto, `MOTOR_SETANG` hacia él; `+0xd8` = 1 | 8: **`RESTAURAR_ANGULO_BARRIDO`** y `ALRM` si había visto un muerto (`+0xe0`). 9: con evento 3, evento 0 |
| 0xf | apunta (`FUN_004dc870`), 10 ticks, `DISPARAR_ON` | AcBap2: `APUNTAR_OFF` y `DISPARAR_OFF` |
| 0x10 | arriba | `DISPARAR_OFF` |
| 0x11 | `MOTOR_SETANG` hacia la pisada (`+0x13c`), `FUN_004db360(0)` | |
| 0xa, 0xd (AcBap2) | `+0x2b0` = 1, `VIGILAR_ON`, `SET_ANGULO_BARRIDO(30)` | `FUN_004e02d0`, `RESTAURAR_ANGULO_BARRIDO` |
| 0xc (AcBap2) | `+0x2c4` = 0, 30 ticks, se para, `VIGILAR_ON`, `+0xd8` = 1; con evento 7, `MOTOR_SETANG(+0x10c)` | `ALRM` si `+0xe0` |
| 0x12 (AcBap2) | método 25, evento 0, `VIGILAR_ON`, el buscador, `FUN_004db360(0)`, `FUN_004db4c0(0)` | `FUN_004e02d0`, `+0x2b0` = 0 |

Salir de cualquier estado pone antes `+0xd8` = 0.

### Escanear (`AcBap`)

- **8, escaneando** (y 0xb): el evaluador y el contador baja; si no ha actuado y el contador está por debajo de 1, con evento 3 (cadáver) **9**, y si no **4**.
- **9, media vuelta**: el contador baja y el evaluador; si no actúa y llega a 0, `MOTOR_SETANG(ángulo + 180)` y **4**.
- **6**: además, `SETANGCABEZA(0)` cada tick, con su carisma (600; 400 el `BANPE1`).

### Los ruidos

**Al oírlo** (`FUN_004dd910`). El oído manda un mensaje por cada ruido y tick ([ruidos-eventos.md §1.1](ruidos-eventos.md#11-los-ruidos-obs)); si llegan varios, se queda el último.

- **Peligro** (`0x4ddfe1`), con su espera `+0x5c` ≤ 0: `+0x120` = 1; el punto donde se oye (`+0x128..+0x130`) y su sector (`+0x134`); `+0x1d4` = 0; quién lo ha hecho (`+0x1f4`), si su código es de los que recuerda, o 0; y el punto y su sector quedan además **pendientes** (`+0x204` = 1, `+0x208..+0x210`, sector `+0x228`).
- **Peligro en el estado 7** (`0x4de082`), también durante la espera: **alerta = NERV·20**. El que apuntaba a un comando quieto empieza a disparar. En los demás estados (tampoco en calma) un ruido no toca la alerta.
- **Atención** (`0x4de0f0`), con su espera `+0x60` ≤ 0, si no es suyo y su punto no es `+0x160`: `+0x124` = 1 y los mismos campos, sin dejar nada pendiente. `+0x160` es **el sitio del señuelo que ya ha visto**: se escribe en `0x4ddb65`, cuando con el evento 4 ve un elemento con el bit `0x100` justo en el punto del ruido; con `+0x15c`, en 0xa pasa a 8 con 400 ticks mirándolo (`0x4e11be`).
- **De quién se acuerda** (`FUN_004d9c10`): `PIPA`, `FUSL`, `MET0`, `MET1`, `METL`, `METT`, `ALRM`, `VMUE`, `ALTO`, `ATAK`, `LADR` y `QUIE`. Este último es una errata del original: el código de la voz es `QIEN`, así que no pregunta por un «¿quién va?».

**Al atenderlo** (`FUN_004dafe0`, el evaluador):

1. Actúa si ha oído una atención y el evento es **< 4**, o un peligro y el evento es **≤ 4**, o un peligro con el evento **7 y `+0xd8`** (le han dado, o está escaneando: 8, 9 y 0xc lo ponen al entrar).
2. **La espera**: `+0x60` = 15 si ha oído una atención, `+0x5c` = 15 si un peligro. `FUN_004dc990` las baja 1 por tick, después de la máquina: un ruido que dura se atiende como mucho cada 15 ticks, y cada tipo tiene la suya.
3. Si se acuerda de quién lo ha hecho y el evento es ≤ 4, **le pregunta dónde está su objetivo** (`MSGA_DONDE_ESTA_TU_OBJETIVO`). Si contesta, ese es el punto; si es otro, `+0x1d4` = 1.
4. **m21**, con evento 4 y `+0x204` = 0:
   - `AcBap` (`FUN_004db180`): **8, 100 ticks, girado hacia él**. No va. Al acabar, calma (4), que lo gira a su ángulo.
   - `AcBap2` (`FUN_004e0f60`): **investigar** (0xa o, sin ruta, 8 con 100 ticks). Al llegar, los cuatro lados y 0x12.

**Quién contesta** a `MSGA_DONDE_ESTA_TU_OBJETIVO`:

| Quién | Qué |
| --- | --- |
| `AcBap`, `AcBap2` (`0x4de225`, tabla en `0x4de43c`) | en 6, 7 y 0xf, donde vio por última vez al enemigo más cercano (`+0x94`); en 8 y 0xa, el cadáver que ha visto (`+0x114`, con `+0xdc`); en 0x10, a donde apuntó (`+0xfc`). En los demás, nada |
| el artillero (`FUN_00511550`) | `+0xd4`: el último objetivo o el último cadáver que vio (`0x5116c2`). El nido (`FUN_00514320`) se lo pasa a quien lo usa |
| la lancha (`FUN_004f81c0`) | el último enemigo que vio |
| otros | el tanque, el búnker, el cañonero, el perro, `AcPilotaje` (se lo pasa a otro), la patrulla (`FUN_005445c0`) y el sargento (`FUN_005511a0`) |

Los comandos no contestan: a su disparo se va a donde se oyó.

**Lo que resulta en cada estado:**

| Estado | Con un ruido |
| --- | --- |
| 4 (calma, fumando o en ruta) y 0x12 | lo atiende. Salir de 4 deja de fumar y para la patrulla |
| 6, 7, 0xf (con enemigo) | no hay evaluador. El peligro queda pendiente y, en 7, sube la alerta |
| 8, 9, 0xa, 0xc, 0x10, 0x11 por un cadáver o una pisada (eventos 3 y 2) | lo atiende |
| los mismos, por otro ruido (evento 4) | solo un peligro, pasada la espera: empieza otra vez hacia el nuevo |
| 8 y 0xc por un enemigo perdido (evento 7) | solo un peligro (`+0xd8` = 1) |
| 0xa y 0x10 por un enemigo perdido (evento 7) | nada, salvo que le den: el peligro queda pendiente |

**El pendiente** se recoge **al acabar los cuatro lados** (`0x4e13e7`): evento 0, la pisada pendiente y después `+0x208` como si lo acabara de oír (`+0x128`, `+0x120` = 1, `FUN_004dafe0`); a quién pregunta (`+0x1f4`) no se guarda con él: es el del último ruido que apuntó. Si actúa, no pasa a 0x12. `+0x204` = 0 de todas formas. `AcBap` no pasa por 0xc: lo guarda y nunca lo usa.

**Tocar a quien lo ha hecho es llegar** (`FUN_004dfd00`, `0x4dfef3`): `MSGA_COLISION_DINAMICA` con él, en 0xa, con evento 4 y `+0x1d4` = 0.

`.DELANTEMURO` (`+0x84`; con él, `AcBap` solo atiende los ruidos a 90° o menos de su ángulo) y `.PERSIGUESONIDO` (`+0x298`; a 0, `AcBap2` se queda en 8) no están en ningún dato del juego: valen siempre 0 y 1.

### Cadáveres y pisadas

- **m16 de AcBap2** (`FUN_004e0fc0`): con un cadáver apuntado y evento < 3 → **evento 3** e investigar su punto (`FUN_004e0cd0`).
- **m20 de AcBap2** (`FUN_004e1020`): con una pisada apuntada y (evento < 3, o evento 7 y le han dado) → **evento 2**, investigar, `+0x214` = 0 (olvida la pendiente) y `+0x2bc` = 0 (podrá seguir el rastro).
- **La pendiente** (`FUN_004df660`): copia la pisada pendiente en la apuntada (`+0x214..` → `+0x138..`), llama a m20 y `+0x214` = 0.
- **Investigar** (`FUN_004e0cd0`): **estado 0xa**, ruta con `AcBuscador` (`FUN_004e00b0`); sin ruta, **8 con 100 ticks mirando al punto**. Entrar en 0xa: `VIGILAR_ON` y **`MSGA_SET_ANGULO_BARRIDO(30)`**; salir, `RESTAURAR_ANGULO_BARRIDO`.
- **m16 de AcBap** (`0x4dc6e0`), el de `BAP1` y `BANPE1`: con un cadáver apuntado y evento < 3 → evento 3, **8 con 100 ticks girado hacia él**, `SET_ANGULO_BARRIDO(1)` y `FUN_004db360(1)`. No va: lo mira desde donde está; al acabar, `ALRM` (salir de 8), media vuelta (9) y calma.
- **m20 de AcBap** (`0x4d9f60`): con una pisada apuntada (si no está ya en 0x11, solo con evento < 2) → evento 2, sale del estado, 25 ticks, `+0xe8` = 1, **0x11** y `+0x214` = 0.
- **0x11, buscando pisadas** (`AcBap`): el contador baja. Con `+0xe8`, la cabeza mira a la pisada (`SETANGCABEZA`); al llegar a 0, `VIGILAR_ON`, se para, **el cuerpo se gira hacia ella**, `+0xe8` = 0 y `+0x88` (100) ticks más. Sin `+0xe8` y por debajo de 1, **4**. Después, el evaluador: una pisada nueva vuelve a empezar.
- **m18 de AcBap** (`0x4d9f10`) es 8 con `+0x88`; m19 devuelve 0.
- **El buscador** (`AcBuscador`, `FUN_004e00b0`): `MSGA_BUSCADOR_IRA` al punto; si no hay ruta, o **su longitud pasa de 20 veces la línea recta** (inf.: lo que compara es el `+0x5c` del seguidor), `MSGA_BUSCADOR_STOP` y no queda nada en marcha. **Va a mirar a 3** (`.VELDEJARPATRULLA`, `+0x2b4`) y **vuelve a 1,5** (`.VELVOLVERPATRULLA`, `+0x2b8`): los valores del constructor (`FUN_004e0430`), porque ningún dato del juego trae esas claves. Desde 3, pide la animación `CORRE`: el soldado va corriendo y vuelve andando. La máquina (`FUN_004e10a0`) mira al empezar cada tick sus banderas: «ha llegado» (`[0]`) solo con algo en marcha que avisa de que ha llegado.
- **En 0xa** (el evaluador primero), **al llegar**: con evento 2 y `+0x2bc` = 0, **sigue el rastro** (`FUN_004e0e00`): `+0x2bc` = 1, el punto a 50 de donde está en la dirección de la pisada (`+0x14c`, el ángulo de su dueño; `cos`/`sin` en grados) y **0xa** hacia él; sin ruta, 8 con 100 ticks mirando a ese punto y, como sigue sin nada en marcha, **0xc**. Si no, **0xc**.
- **0xc, cuatro lados** (`0x4e1376`): al entrar, `+0x2c4` = 0, 30 ticks, `VIGILAR_ON`, `+0xd8` = 1 y, con evento 7, se gira hacia `+0x10c`. Cada tick: el evaluador y **el contador baja aunque actúe**; si no actúa: **en nieve** (el tipo del sector del bicho `& 2`), con una pisada pendiente **del último enemigo que vio** (`+0x230` == `+0x1e4`), la coge (`FUN_004df660`). Con el contador por debajo de 1, mientras `+0x2c4` < 3, **ángulo = el que tiene + T[`+0x2c4`]** (`0x4e14aa`), con la tabla de `0x769154`: **0, 180, 90, 180** (`float`), y 30 ticks más: mira delante, detrás y a un lado. Después: evento 0, la pendiente si hay (`FUN_004df660`), el ruido pendiente (`+0x204`, §[Los ruidos](#los-ruidos)) y, si este no actúa, **0x12**. Lo de la pendiente no corta el tick: si coger la pisada coincide con el final del contador, el giro o el 0x12 van detrás. Salir de 0xc: **`ALRM`** («¡alarma!», `FUN_004d9e00`, tipo 3) si había visto un muerto.
- **0x12** (al entrar): el método 25 deja el punto en `+0x28c`, evento 0, `VIGILAR_ON`, el buscador hacia él, `FUN_004db360(0)`, `FUN_004db4c0(0)` y `+0x2b0` = 1. Cada tick, el evaluador y, si no actúa y ha llegado, **4** (o 0x12 otra vez si la bandera `[1]` del buscador está puesta). Sin ruta, el buscador nunca avisa: se queda en 0x12 hasta que el evaluador actúe. Sin patrulla que conteste a `GETNEXTPOINT`, `+0x28c` sigue como estaba, (0, 0, 0) desde el constructor (`0x4e0430`): **va hacia el origen del mapa**. En las dos misiones todos los `AcBap2` llevan `acPatrulla`.
- Las pisadas lógicas que ve son las de [pisadas.md §6](pisadas.md#6-rastro-lógico-acdejarrastro-y-acpisada).

Inf.: el `ALRM` es solo la voz; no se ha visto que encienda la alarma general.

**Perder el objetivo en `AcBap`** (método 14, `0x4daac0`): si lo último que vio fue un enemigo muerto (`+0x154`), deja de disparar (`DISPARAR_OFF`, `APUNTAR_OFF`) y **8**; si no, **0x10**: dispara al sitio donde apuntó.

## `AcVigilar` (observado)

- **Lectura** (`FUN_0053ca20`): `ANGBARRIDO` (en `+0x28` y `+0x2c`), `DEMORA` (`+0x30`) y `VISTAELIPTICA` (`+0x78`), todos enteros.
- **Tick** (`FUN_0053da10`): en calma (`+0x34 == 0`) avisa a la vista y llama a `FUN_0053d8b0`, que **solo si `DEMORA > 0` y `ANGBARRIDO > 0`** calcula `sin(…)·ANGBARRIDO` y lo manda a la vista con `MSGO_VISTA_SETANGCABEZA_CHANGEMOD`: gira **la cabeza de la vista**, es decir, el cono. **El cuerpo no gira**: el sprite del soldado no cambia. Con la vista fija (`+0x34 == 1`, `FIJAR_VISTA`) gira la cabeza hacia el elemento fijado mientras lo ve, con un `ZOOMIN` cada 10 ticks; si lo deja de ver, al 4.º tick manda `MSGA_ENEMIGO_PERDIDODEVISTA` y `MSGA_VIGILAR_ON` ([vision.md](vision.md#el-barrido-de-la-cabeza-acvigilar-observado)). Su `.CARISMA` es 400: el cerebro (600) le gana la cabeza.
- En MAPA0000, `BAP2` y `BANPE2` dejan `$AngBarrido` sin rellenar: el lector lo vacía y lo lee como 0, así que su cono no barre (observado). Barren los miembros de las patrullas (`.VIGILARDEF`). La fórmula, la fase de cada soldado y el rango elíptico están en [vision.md](vision.md#el-barrido-de-la-cabeza-acvigilar-observado).

## En el port

[soldiers.ts](../../src/sim/soldiers.ts):

- `SoldierBrains` es el objeto compartido: el contador de esperas y el de fumadores. La sesión crea uno por mundo.
- `SmokeClock` es el reloj de fumar del estado 4 (`start` en el estado 3, `tick` en el 4, `stop` al salir); `banpe2Calm` lo envuelve como comportamiento para los tests. En MAPA0000 fuman `VIGI_COM1`, `VIGI_LANCH3` y `CUARTEL0`; por el orden de las unidades, sus primeras esperas son 510, 789 y 580 ticks.
- La petición de animación es `Unit.ambient`. Parado, `idle` pinta esa secuencia en lugar de `REPOSO`, y al quitarla `REPOSO` vuelve a empezar desde su primer frame.

[brain.ts](../../src/sim/brain.ts), el cerebro de `AcBap1`, `AcBanpe1`, `AcBap2` y `AcBanpe2` (`entityBrain` en [entities.ts](../../src/formats/entities.ts): el tipo, `bap1`, `banpe1`, `bap2` o `banpe2`, y NERV, mínimo 1; los soldados de las patrullas no tienen cerebro). `isBap2` separa lo de `AcBap2`; `BANPE1` y `BANPE2` fuman:

- `BRAIN_STATE` y `BRAIN_EVENT` con los números del original; `BrainState` con los campos que se usan; la alerta en la unidad (`Unit.alert`), que `World.step` baja 1 por tick y que `World.impact` sube con `brainHit`.
- `perceive` es lo que apunta (lo visto del tick, ya clasificado por `classify`); `stepBrain`, el tick (la máquina, con el evaluador dentro de los estados que lo llaman, y después la velocidad de la patrulla y la alerta por `+0xcc`). El mundo le da lo que necesita con un `BrainHost` (girarse, pararse, andar con el A* de las órdenes, ir recto con `goTo`, el punto de su patrulla con `patrolPoint`, que contesta `Behaviour.nextPoint`, si pisa nieve con `onSnow`, decir un sonido). Se modelan los estados 3, 4, 6, 7, 8, 9, 0xa, 0xc, 0xf, 0x10, 0x11, 0x12 y 0x13, y los eventos 2, 3, 4 y 7. Entrar y salir de un estado son `enter` y `exit` (lo de `AcBap2` y después lo común, como el original). Perder el objetivo es `loseTarget` (`FUN_004dc030` y el método 14 de cada uno). `perceive` olvida cada tick lo que olvida el método 10. Seguir el rastro es `followFootprint` (`FUN_004e0e00`); coger la pendiente, `takePending` (`FUN_004df660`); el centinela, `keepPost` (`FUN_004de720`). El punto de vuelta (`returnPoint`, `+0x28c`) lo da el método 25 al entrar en 0x12; `away` es `+0x2b0`. `entityBrain` lee también `.CARISMA` (600 si falta).
- **Los ruidos**: `perceive` recibe también lo oído (`Unit.heard`) y `hearNoise` lo apunta; `attendNoise` es `FUN_004dafe0` con los dos m21; `takePendingNoise`, el pendiente al final de 0xc; `reachedMaker`, tocar a quien lo hizo; `whereIsTarget`, lo que contesta a `MSGA_DONDE_ESTA_TU_OBJETIVO`. En [world/soldiers/soldiers.ts](../../src/sim/world/soldiers/soldiers.ts), `targetOf` pregunta a un soldado, al artillero (también por su nido) o a la lancha. El estado nuevo (`dangerHeard`, `dangerWait`, `noise`, `noiseBy`, `pendingNoise`…) se guarda ([guardado.md](guardado.md), formato 4).
- El oído es lo último del tick: el cerebro atiende un ruido en el tick siguiente al que se hace.
- Ir a mirar es la ruta de una orden de andar, a `LEAVE_SPEED` (3, corriendo) o `RETURN_SPEED` (1,5); una ruta de más de 20 veces la recta (`MAX_DETOUR`) no es ruta.
- En `see` ([vision.md](vision.md)), para cada soldado vivo: la vista, `perceive` y `stepBrain`; después, las armas ([disparo.md §2](disparo.md#2-lo-que-hace-el-port)). Fuera del estado 4, el comportamiento (patrulla, ruta) no corre: está en pausa; con alerta > NERV, la patrulla va a 2,5 (`Unit.patrolSpeed`).
- `AcVigilar`: `fixWatch` (`MSGA_FIJAR_VISTA`, con el nombre y el punto del último enemigo más cercano, `lastSeen`), `sweepOverride` (`SET_ANGULO_BARRIDO`, que `RESTAURAR_ANGULO_BARRIDO` quita) y `watchOn` (`VIGILAR_ON`), en [watch.ts](../../src/sim/watch.ts) ([vision.md](vision.md#el-barrido-de-la-cabeza-acvigilar-observado)).
- Las voces (`ALTO`, `CAFU`, `QIEN`, `VMUE`, `ALRM`) y los tiros (`FUSL`, `MET0`) salen con `takeSounds`, a 0,75 en el sitio del soldado, como efectos ([effects.ts](../../src/audio/effects.ts)).
- **El panel**: con un soldado tocado, su estado, su evento, la alerta frente a NERV, qué ve y su arma, en su propio evento (`engine:watched`), sea cual sea el comando seleccionado ([vision.md](vision.md#en-el-port)).

Supuestos:

- El estado 3 corre en el primer tick, en el orden de las unidades, y `+0x6c` es el ángulo que tiene entonces.
- El estado 4 solo avanza con el soldado parado (`+0x34 == 0`).
- Cómo pinta el gráfico la petición (bucle de la secuencia y vuelta a `REPOSO` desde el principio).
- **Nuestro:** sin mensajes. La vista, el vigía, el cerebro y el arma van uno detrás de otro, en el tick del mundo, después de que se muevan todos.
- **Nuestro:** sin objetivo apuntado, la última posición a la que apuntó es la suya.
- **Nuestro:** el `VMUE` sin mirar `flags & 0x60` del propio bicho; la longitud de la ruta se mide por los puntos del embudo; el buscador «ha llegado» cuando, con una ruta, el camino se acaba.
- **Nuestro:** `ENEMIGO_PERDIDODEVISTA` no se manda: el cerebro no lo atiende (ni `FUN_004dd910` ni el método 4 de `AcBap2`, `FUN_004dfd00`). `FUN_004db360(0)` y `FUN_004db4c0(0)` al entrar en 0x12 no se hacen.
- **Nuestro:** la lancha contesta con el objetivo que tiene, no con el último que vio. Tocar un nido no cuenta como tocar a quien ha hecho el ruido: solo un personaje.
- Se copian tres rarezas del original: la vista fija mira a (0, 0, 0) los tres ticks en que no ve al fijado (`FUN_0053c1d0` recibe el punto vacío); la tabla de pisadas del vigía compara y escribe la entrada siguiente a la del dueño; y un `AcBap2` sin patrulla vuelve hacia (0, 0, 0).
- Sin los compañeros (`FUN_004dc140`), el detenido, el controlador de la barrera del `BANPE1_BARRERISTA` ni el señuelo visto (`+0x160` y `+0x15c`, `VER-09`): mientras está encendido, un `AcBap2` que lo oye va, escanea, se vuelve y va otra vez. Las patrullas reaccionan con otra máquina, sin este cerebro ([patrullas-reaccion.md](patrullas-reaccion.md#4-en-el-port)).

## Abierto

- Quién recorre la lista de peticiones de animación del bicho (`+0x190`) y qué significa `+0x250 = 2`.
- El valor inicial del contador compartido (se supone 0) y si algo más lo usa.
- `FUN_004dad90`, `FUN_004dc800` y `FUN_004db360`.
- `.SIGUEHUELLAS` y `FUN_004db4c0`.
- Los compañeros (`FUN_004dc140`: cada 250 ticks, 62 con alerta, se gira hacia un `COMPANERO` y escanea 50).
- La alarma general (`ClassIntendencia`, `MSG_ALARMA`).

## Direcciones

| Qué | Dirección |
| --- | --- |
| Constructor `AcBanpe2` / `AcBap2` / inicio común | `FUN_004d9760` / `FUN_004e0430` / `FUN_004dbc20` |
| Lectura del MIS | `FUN_004dfb40` → `FUN_004da390` |
| Tick / método 11 (estados de alerta) / estados de calma | `FUN_004dc990` / `FUN_004e10a0` / `FUN_004dea90` |
| Reloj de fumar / dejar de fumar / espera | `FUN_004de950` / `FUN_004dca30` / `FUN_004da900` |
| Petición de animación (`CORRE`, `FUMAR`) / lista del bicho | `FUN_004dc8e0` / `FUN_004da0a0`, `FUN_004da190` |
| Tabla de esperas | `0x769070` (40 `float`) |
| `AcVigilar`: lectura / tick / barrido de la cabeza | `FUN_0053ca20` / `FUN_0053da10` / `FUN_0053d8b0` |
| Mensajes del cerebro / evaluador / nombres de estados y eventos | `FUN_004dd910` / `FUN_004dc660` / `FUN_004db7e0` |
| Ver a un enemigo / velocidad de la patrulla | `FUN_004dc370` / `FUN_004da970` |
| `ALTO` / `QIEN` / `VMUE` / `ALRM` | `FUN_004d9ca0` / `FUN_004d9e40` / `FUN_004d9e70` / `FUN_004d9e00` |
| m17 / perder el objetivo / apuntar / girar y fijar la vista | `FUN_004d9ea0` / `FUN_004dc030` / `FUN_004dc870` / `FUN_004db6c0` (`FUN_004db530`) |
| Método 14 (al perder el objetivo): AcBap2 / AcBap | `0x4e0d40` / `0x4daac0` |
| Constructores `AcBap1` / `AcBanpe1`; vtables | `FUN_004df4e0` / `FUN_004d8f20`; `0x6eb49c` / `0x6eaad4` |
| AcBap: entrar / salir / máquina / m16 / m18 / m20 | `FUN_004dcdc0` / `FUN_004dcab0` / `FUN_004dea90` / `0x4dc6e0` / `0x4d9f10` / `0x4d9f60` |
| AcBap2: entrar / salir / método 10 | `0x4e07f0` / `0x4e0590` / `0x4df6e0` |
| Método 10 (olvidar lo del tick) / enemigo muerto o detenido / centinela | `FUN_004d9b90` / `FUN_004dad00` / `FUN_004de720` |
| AcBap2: m16 / m20 / investigar | `FUN_004e0fc0` / `FUN_004e1020` / `FUN_004e0cd0` (`FUN_004e00b0`) |
| Ruidos: peligro / alerta en 7 / atención / de quién se acuerda | `0x4ddfe1` / `0x4de082` / `0x4de0f0` / `FUN_004d9c10` |
| Ruidos: atenderlos / m21 de AcBap / de AcBap2 / el pendiente / tocar a quien lo hizo | `FUN_004dafe0` / `FUN_004db180` / `FUN_004e0f60` / `0x4e13e7` / `0x4dfef3` |
| `MSGA_DONDE_ESTA_TU_OBJETIVO` en el cerebro | `0x4de225` (tabla `0x4de43c`) |
| Cuatro lados: la máquina / el giro / la tabla | `0x4e1376` / `0x4e14aa` / `0x769154` (0, 180, 90, 180) |
| AcBap2: seguir el rastro / coger la pendiente / el buscador | `FUN_004e0e00` / `FUN_004df660` / `FUN_004e00b0` |
| Método 25: AcBap2 / AcBanpe2; `GETNEXTPOINT` de `acPatrulla` | `0x4df700` / `0x4d9710`; `FUN_00517cd0` |
| Bajar la alerta 1 por tick | `FUN_0055c0a0` (`0x55c1d9`) |
