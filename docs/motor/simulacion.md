# Simulación: bucle, tick e interpolación

Código: [src/sim/](../../src/sim/), TypeScript puro. ESLint le prohíbe importar `pixi.js`, Vue, Pinia, `@/engine`, `@/bridge`, los componentes y los stores. Las constantes del original y de dónde salen están en [ejecutable-gameplay.md](ejecutable-gameplay.md).

## Tick

**20 ticks por segundo** (`TICKS_PER_SECOND`, [constants.ts](../../src/sim/constants.ts)): es el ritmo nominal del original, que hace un tick por frame y limita cada frame a 50 ms como mínimo.

El original no tiene acumulador: si un frame tarda más de 50 ms, todo el juego va más lento. Aquí el tick es fijo y el render va a la frecuencia de la pantalla, así que el juego va siempre a la velocidad nominal. Si la medición del original da menos de 20 ticks/s reales, se decidirá si imitarlo.

## Bucle de paso fijo

[loop.ts](../../src/sim/loop.ts), `FixedStepLoop`:

- `advance(deltaMs)` suma el tiempo real (por el multiplicador de depuración) a un acumulador y ejecuta los ticks enteros que caben. Como mucho 8 por llamada: lo que sobra tras un parón (pestaña en segundo plano) se descarta, para no encadenar ticks atrasados.
- `alpha` = fracción del siguiente tick, entre 0 y 1. El render interpola con ella.
- `paused`: `advance` no hace nada. `stepOnce()` ejecuta un tick también en pausa (depuración).
- `speed`: ×1, ×2 o ×4 (depuración).

El motor llama a `advance(ticker.deltaMS)` en cada frame de Pixi ([gameSession.ts](../../src/engine/game/gameSession.ts)). La simulación no lee ningún reloj.

## Estado y órdenes

[world.ts](../../src/sim/world.ts), `World`:

- **Unidad:** posición de mundo (x, y, z), ángulo (grados, 0 = este, en sentido horario, como `.ANGULO`), sector bajo ella, agachada o no, si la orden es de correr, ruta y lo que queda de ella, secuencia, frame y los dos relojes de la animación (distancia y ticks).
- **Órdenes** (`command`): `moveTo` (con `run`; opcionalmente con la velocidad del tramo, `speed`, y en línea recta sin A*, `direct`), `crouch`, `stop` y `face` (girar parado hacia un ángulo). Las del jugador se encolan y se aplican al principio del siguiente tick: el resultado no depende de en qué momento del frame lleguen. Las de los comportamientos (`World.order`) actúan en el mismo tick.
- **Por unidad, además:** su comportamiento, la prioridad del simulador, si lleva `AcPisar` (`leavesFootprints`) y su nombre del juego (`name`), que siembra las pisadas ([pisadas.md](pisadas.md)).
- **Determinista:** mismas órdenes en los mismos ticks → mismo estado (hay un test).

### Dónde está cada cosa

`world.ts` tiene el estado, la API pública de `World` y el orden del tick (`step`). Las reglas están en [src/sim/world/](../../src/sim/world/), en funciones cuyo primer parámetro es el mundo (`w`):

| Asunto | Ficheros |
| --- | --- |
| Verbos | `verbs/`: uno por mecánica; `running.ts` los lleva (empezar, tick, cancelar) con la tabla `MECHANICS` |
| Tiros, impactos, muerte, explosiones, ruinas, escombros | `impacts/` |
| Vista, soldados, nidos, lancha | `soldiers/` |
| Vehículos y balsa: subir, conducir, bajar, enlaces de las patrullas | `vehicles/` |
| Ruidos y eventos de la misión ([ruidos-eventos.md](ruidos-eventos.md)) | `events.ts`, y fuera de la carpeta `noise.ts` y `missionEvents.ts` |
| Casas | `houses.ts` |
| Andar: motor, ruta, física, contactos | `walking/` |
| Órdenes | `orders.ts` |
| Personajes: sus campos y su creación | `unit.ts`, `createUnit.ts` |
| Guardar y restaurar ([guardado.md](guardado.md)) | `save/` |
| Lo común | `actions.ts`, `angles.ts`, `bodies.ts`, `ground.ts`, `marks.ts`, `placing.ts`, `poses.ts` |

- **Un verbo nuevo:** su fichero en `verbs/`, que exporta un `VerbMechanic` ([mechanic.ts](../../src/sim/world/verbs/mechanic.ts)), y su línea en `MECHANICS`. Si guarda algo entre órdenes, su campo en `Unit` y su `bind…` en `createUnit.ts`.
- **Una orden nueva:** su tipo en `Command` y su rama en `apply` (`orders.ts`).
- **Un paso nuevo del tick:** su función en el módulo de su asunto y su llamada en `World.step`.
- **El estado interno** está en `WorldState` ([internals.ts](../../src/sim/world/internals.ts)). La clase lo tiene, pero el tipo `World` que ve el resto del código no lo incluye: solo lo usan los módulos de `src/sim/world/`, que reciben un `Sim`. Los módulos no guardan estado, ni los comportamientos en sus clausuras: lo que recuerdan va en `Behaviour.memory`.
- **Un campo nuevo**, en `World`, en `Unit` o en un objeto, no compila hasta que se dice en `save/` si se guarda ([guardado.md](guardado.md#al-añadir-estado)).

### Un tick

Los comportamientos (`Behaviour`, las acciones del juego que mueven a un personaje por su cuenta) se ejecutan después de las órdenes encoladas y antes de que nadie se mueva. Dan sus órdenes con `World.order`, que actúa en el mismo tick. Los personajes sin comportamiento se quedan quietos en `REPOSO`. Un comportamiento puede pedir otra secuencia para cuando el personaje está parado (`Unit.ambient`, p. ej. `FUMAR`, ver [soldados.md](soldados.md)); al quitarla, `REPOSO` vuelve a empezar.

1. Se guarda la posición anterior (`prevX`, `prevY`, `prevZ`) para interpolar, y se vacían los eventos del tick anterior.
2. Se aplican las órdenes.
3. Cada unidad:
   - **Agacharse / levantarse:** `AGACHARSE` hacia delante o hacia atrás, un tick por unidad de tiempo (`b` = 6 → 2 ticks por frame). No se mueve mientras tanto.
   - **Retenida** (`Unit.held`, el `MSGO_MOTOR_PARAR` de un tick con que el cabo espera a sus soldados): no se mueve y conserva su orden.
   - **Andando:** `v` = la velocidad de la orden si la trae (el tramo de una ruta, el soldado que sigue su sitio), o 2,5 andando o arrastrándose y la velocidad de correr del personaje corriendo (6 el comando); × 0,5 en agua; en los últimos 4 ticks, la distancia que queda en pasos iguales. El motor pide `v` hacia su punto y el simulador del peatón lo convierte en su velocidad: arranca a 0,8, 0,96… de `v` y, cuando el motor deja de pedir, se desliza ([navegacion.md](navegacion.md#el-paso-del-simulador-observado)). Esa velocidad pasa por la física (primera pasada); después actualiza sector y Z (plano del sector) y suma lo andado al reloj de distancia.
   - **Parado:** `REPOSO` por tiempo. Agachado y parado conserva el último frame de `ARRASTRARSE` (suposición).
4. **Contactos** (segunda pasada de la física, `touchOthers`, fase `0x10`, ver [obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)): con todos ya movidos, cada personaje de la lista de la física mira si toca a otro, a un barril o a un cepo. Se lo dice a su seguidor de ruta, que solo rodea al otro (con una búsqueda local, como un tronco) si la prioridad de su simulador es mayor que 1. La de un peatón es 1, así que **los personajes se atraviesan por el camino**, como en el juego. Además, su parachoques corrige la velocidad para sacarlo del otro, salvo si él anda y el otro es un peatón: los que acaban en el mismo punto se separan y el que anda aparta al que está quieto. Un soldado con orden directa que toca un barril o un cepo avisa a su motor, que lo rodea (como un tronco del CHOQ, [obstaculos-choq.md](obstaculos-choq.md#el-motor-de-los-soldados-rodea-lo-que-toca-motorandante-observado)). Después salta el cepo que haya pisado un soldado.
5. **Cierre** (tercera pasada, `closePhysics`): cada simulador guarda su velocidad como la última y cuenta sus ticks atascados.
6. El frame es `trunc(pos / longitud · nFrames)`, con la longitud `a` (distancia) o `b` (ticks) de la secuencia, como el original ([animation.ts](../../src/sim/animation.ts)).
7. **Pisadas:** cada unidad con `AcPisar` deja, como mucho, una marca, y después envejecen las de todos los pools ([pisadas.md](pisadas.md)).
8. **Agua:** avanza un paso la ondulación del mar ([agua.md](agua.md)). Como va en el tick, se para en pausa y va a la velocidad de depuración.
9. **Ruidos:** después de la vista y de las acciones, los oyen los soldados y los sensores de la alarma ([alarma.md](alarma.md#2-en-el-port)) y envejecen: los de este tick aún se oyen en el siguiente ([ruidos-eventos.md](ruidos-eventos.md)).

Como en el original, una orden de correr se ignora mientras está agachado, y una orden a menos de 2 unidades no hace nada.

## Interpolación

El render dibuja `prev + (actual − prev) · alpha`. Va un tick por detrás de la simulación (50 ms) a cambio de un movimiento suave a 60 fps. La dirección, la secuencia y el frame no se interpolan: son los del último tick. En pausa, `alpha` = 1 y se ve el estado actual.

## Pausa, velocidad y depuración

- `ui:pause` / `ui:resume` paran y reanudan la simulación. El ticker de Pixi sigue en marcha: la cámara se puede mover y "+1 tick" se ve.
- `ui:sim-step` ejecuta un tick; `ui:sim-speed` cambia el multiplicador.
- El motor informa con `engine:unit-status` (unas 10 veces por segundo, y al momento si cambia el modo, la pausa o el sector): tick, modo, velocidad del último tick en u/s, sector y su tipo, posición y sectores de la ruta. El panel de depuración lo muestra.

## Suposiciones

- Arrastrarse va a la velocidad de andar (inferido, pendiente de medir).
- Levantarse reproduce `AGACHARSE` al revés; el original no tiene secuencia propia para ello.
- Agachado y parado conserva el último frame de `ARRASTRARSE`.
- (Ya no es un supuesto) El giro está limitado a **45° por tick** por el simulador (`SimPeaton` método 16, `sim+0xc4`): el motor pide el giro entero hacia el rumbo y el simulador lo recorta. Parado, la orden `face` gira lo mismo. Ver [patrullas.md](patrullas.md#el-motor-de-los-alemanes-motorandante-observado).
