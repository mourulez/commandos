# Soldados en calma

Qué hacen los soldados alemanes mientras nada los ha alarmado. Solo la parte visible: la detección, la alarma, los disparos y la persecución quedan para más adelante. Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce y falta comprobarlo.

## Las acciones de un soldado

`BAP2.MAC` y `BANPE2.MAC` dan a cada soldado varias acciones con su `CARISMA`. Las que cuentan en calma son estas:

| Acción | Carisma | Clase (vtable) | Qué hace en calma |
| --- | --- | --- | --- |
| `AcBap2` / `AcBanpe2` | 600 | `ClassAcBap2` `0x6eb51c` / `ClassAcBanpe2` `0x6eab5c` | el "cerebro": estados de alerta y, en calma, fumar (solo `BANPE2`) |
| `AcVigilar` | 400 | `ClassAcVigilar` `0x6efeec` | barre con la cabeza de la vista (no con el cuerpo) |
| `acPatrulla` | 200 | `ClassAcPatrulla` `0x6ee240` | la ruta (solo `BAP2`, fase 4) |
| `AcPisar` | 100 | | las pisadas ([pisadas.md](pisadas.md)) |

`AcBanpe2` hereda de `AcBap2`: su constructor (`FUN_004d9760`) llama al de `AcBap2` (`FUN_004e0430`, que con `FUN_004dbc20` deja `+0x180 = 0`), cambia la vtable y pone **`+0x180 = 1`: fumar activado**. Es la única diferencia en calma. Los dos comparten la lectura del MIS (`FUN_004dfb40` → `FUN_004da390`: `NERVIOSISMO`, `COMPANERO`, `ZONAPERMITIDA`…) y el tick (`FUN_004dc990`).

## El cerebro (`AcBap2` / `AcBanpe2`, observado)

El método 11 (`FUN_004e10a0`) es una máquina de estados sobre `+0x24`. Los estados 10, 12, 13, 14 y 18 son de alerta (mirar alrededor con `MSGO_MOTOR_SETANG` y la tabla de ángulos de `0x769154`, bajar de un puesto…). Cualquier otro va a `FUN_004dea90`, el comportamiento de los `BAP` antiguos, donde están los estados de calma:

- **Estado 3** (al empezar): guarda la posición, y si fumar está activado (`+0x180`) fija la primera espera (`FUN_004da900`). Pasa al 4 (`FUN_004d9b40`).
- **Estado 4** (en calma), solo con `+0x34 == 0`: contadores, `FUN_004dc140`, `FUN_004de720` y, con `+0x180`, el **reloj de fumar** `FUN_004de950`.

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

## `AcVigilar` (observado)

- **Lectura** (`FUN_0053ca20`): `ANGBARRIDO` (en `+0x28` y `+0x2c`), `DEMORA` (`+0x30`) y `VISTAELIPTICA` (`+0x78`), todos enteros.
- **Tick** (`FUN_0053da10`): en calma (`+0x34 == 0`) avisa a la vista y llama a `FUN_0053d8b0`, que **solo si `DEMORA > 0` y `ANGBARRIDO > 0`** calcula `sin(…)·ANGBARRIDO` y lo manda a la vista con `MSGO_VISTA_SETANGCABEZA_CHANGEMOD`: gira **la cabeza de la vista**, es decir, el cono. **El cuerpo no gira**: el sprite del soldado no cambia. Con un enemigo a la vista (`+0x34 == 1`) lo sigue y, si lo pierde 4 ticks, manda `MSGA_ENEMIGO_PERDIDODEVISTA` y `MSGA_VIGILAR_ON`.
- En MAPA0000, `BAP2` y `BANPE2` dejan `$AngBarrido` sin rellenar: el lector lo vacía y lo lee como 0, así que su cono no barre (observado). Barren los miembros de las patrullas (`.VIGILARDEF`). La fórmula, la fase de cada soldado y el rango elíptico están en [vision.md](vision.md#el-barrido-de-la-cabeza-acvigilar-observado).

## En el port

[soldiers.ts](../../src/sim/soldiers.ts):

- `SoldierBrains` es el objeto compartido: el contador de esperas y el de fumadores. La sesión crea uno por mundo.
- `banpe2Calm` es el comportamiento (`Behaviour`) de los personajes con `AcBanpe2`. En MAPA0000: `VIGI_COM1`, `VIGI_LANCH3` y `CUARTEL0`. Por el orden de las unidades, sus primeras esperas son 510, 789 y 580 ticks.
- La petición de animación es `Unit.ambient`. Parado, `World.idle` pinta esa secuencia en lugar de `REPOSO`, y al quitarla `REPOSO` vuelve a empezar desde su primer frame.

Supuestos:

- El estado 3 corre en el primer tick, en el orden de las unidades, y `+0x6c` es el ángulo que tiene entonces.
- El estado 4 solo avanza con el soldado parado (`+0x34 == 0`).
- `bicho+0x11c` vale 0: no hay alertas.
- Cómo pinta el gráfico la petición (bucle de la secuencia y vuelta a `REPOSO` desde el principio).

No se hace nada de la alerta. El cono de visión y el barrido de la cabeza de `AcVigilar`, sin detección, están en [vision.md](vision.md).

## Abierto

- Quién recorre la lista de peticiones de animación del bicho (`+0x190`) y qué significa `+0x250 = 2`.
- El valor inicial del contador compartido (se supone 0) y si algo más lo usa.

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
