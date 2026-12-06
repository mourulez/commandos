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
- **Órdenes** (`command`): `moveTo` (con `run`), `crouch` y `stop`. Se encolan y se aplican al principio del siguiente tick: el resultado no depende de en qué momento del frame lleguen.
- **Determinista:** mismas órdenes en los mismos ticks → mismo estado (hay un test).

### Un tick

Los comportamientos (`Behaviour`, las acciones del juego que mueven a un personaje por su cuenta) se ejecutan después de las órdenes encoladas y antes de que nadie se mueva. Dan sus órdenes con `World.order`, que actúa en el mismo tick. Los personajes sin comportamiento se quedan quietos en `REPOSO`. Un comportamiento puede pedir otra secuencia para cuando el personaje está parado (`Unit.ambient`, p. ej. `FUMAR`, ver [soldados.md](soldados.md)); al quitarla, `REPOSO` vuelve a empezar.

1. Se guarda la posición anterior (`prevX`, `prevY`, `prevZ`) para interpolar.
2. Se aplican las órdenes.
3. Cada unidad:
   - **Agacharse / levantarse:** `AGACHARSE` hacia delante o hacia atrás, un tick por unidad de tiempo (`b` = 6 → 2 ticks por frame). No se mueve mientras tanto.
   - **Andando:** `v` = 2,5 andando o arrastrándose, la velocidad de correr del personaje corriendo (6 el comando); × 0,5 en agua; en los últimos 4 ticks, la distancia que queda en pasos iguales. Avanza `v` por la ruta, mira hacia donde ha andado, actualiza sector y Z (plano del sector) y suma lo andado al reloj de distancia.
   - **Parado:** `REPOSO` por tiempo. Agachado y parado conserva el último frame de `ARRASTRARSE` (suposición).
4. **Contactos entre personajes:** con todos ya movidos, cada uno que sigue una ruta mira si toca a otro que tenga delante (fase `0x10`, ver [obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)). Solo lo rodea, con una búsqueda local como un tronco, si la prioridad del simulador del otro es mayor que 1. La de un peatón es 1, así que **los personajes se atraviesan**, como en el juego.
5. El frame es `trunc(pos / longitud · nFrames)`, con la longitud `a` (distancia) o `b` (ticks) de la secuencia, como el original ([animation.ts](../../src/sim/animation.ts)).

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
