# Plan: implementar los verbos uno a uno

Para retomarlo en otra sesión. Lo que ya está hecho y lo observado en el original: [docs/motor/verbos.md](docs/motor/verbos.md).

## Dónde estamos

- La pila de verbos funciona: catálogo, estado de cada comando (munición, dosis, objetos), contadores, árbitro de acciones por `CARISMA`, verbo armado y toque en el mapa como orden.
- **Hacen algo la postura, camuflarse y el traje de buzo** (grupo 1, hecho: [verbos.md §1.8 y §2.1](docs/motor/verbos.md)). Los demás verbos son *stubs* (`VerbAction` con `stub: true`): terminan en el mismo tick sin efecto y el panel de depuración los apunta como «pendiente».
- Las acciones que duran (camuflado, buceando) tienen la fase `hold`; una orden nueva las cancela antes, como el cambio de acción del original (`FUN_00560100`). La simulación apunta las frases que piden las acciones (`World.takeSaid`).
- Ya existen y tienen tests, pero nadie los llama todavía: `spend`, `refill`, `pickWeapon` y `applyDose` ([src/sim/verbs.ts](src/sim/verbs.ts)).
- **Hay muerte** ([docs/motor/muerte.md](docs/motor/muerte.md)): energía para todos los que tienen `acMuerte`, `MSGA_IMPACTO` con sus tipos, la caída, el cuerpo y el charco. **El cuchillo** apuñala a un soldado (es el primero del grupo 3: va a por él, persiguiéndolo, y actúa al alcance; [verbos.md §2.7](docs/motor/verbos.md#27-el-cuchillo)); **la explosión** mata en su radio, comandos incluidos, y hace explotar las otras bombas; **el cepo** mata al soldado que lo pisa. **Los cuerpos** se cogen con la mano, se llevan a cuestas y se sueltan ([verbos.md §2.8](docs/motor/verbos.md#28-los-cuerpos)).
- Aún no hay detección, alarma, disparos ni vehículos que se conduzcan. Se cogen el señuelo, la balsa, los barriles, las bombas de tiempo, el cepo y los cuerpos. Los barriles no estallan con la explosión: quedan apuntados en el panel de depuración (`World.stubbed`).

## Verbos por lo que necesitan

| Grupo | Verbos | Qué necesita antes |
| --- | --- | --- |
| **1. Solo del comando** | traje de buzo, camuflarse | Casi nada. El buceo cambia por dónde se puede andar (solo sectores de agua 1 y 3, ya en la navegación; `AuBucear` → `MSGO_MOTOR_SETBUCEAR`). Camuflarse tiene su animación en el ANM y deja un estado para cuando haya detección |
| **2. Objetos en el mundo** | señuelo (dejarlo, encenderlo y apagarlo), mano (coger) | Objetos que se dejan y se recogen, y el inventario. La lista completa (señuelo, bombas, cargas, cepo, caja de bombas, balsa, barriles, cuerpos, uniforme, cajas de munición) y cómo reparte la mano: [docs/motor/objetos.md](docs/motor/objetos.md). El señuelo es la primera vez que un par de verbos (encender / apagar) cambia de hueco en el juego real. La mano sirve para coger la balsa, y entonces el marine gana su verbo `BALSA` |
| **3. Ir hasta el objetivo y actuar** | todos los de objetivo | La máquina común de `ClassAUDisparar` (`+0x28`): andar hasta el sitio, desenfundar, apuntar, actuar. Se hace una vez y la usan todos. Aquí entran los fallos `NM` / `IM` y sus voces (ya en `voices.ts`) |
| **4. Combate** | ~~cuchillo~~ y ~~pistola~~ (hechos; la maquinaria del tiro, común: [disparo.md](docs/motor/disparo.md)), metralleta, arpón, granada, mirilla | ~~Daño y muerte~~ (hechos); la reacción de los soldados (alarma, detección). Es un bloque grande |
| **5. Curar** | botiquín | Que haya heridas: va después del combate. Las reglas de la dosis ya están (`applyDose`) |
| **6. Vehículos y otras misiones** | balsa desplegada, bombas (las de tiempo, hechas), detonador, cepo (hecho), alicates, piolet, espía (jeringuilla, insignia, uniforme) | El sistema de vehículos, y misiones distintas de la 1 |

## Orden propuesto

1. ~~**Grupo 1:** traje de buzo y camuflarse.~~ Hecho.
2. ~~**Señuelo** (grupo 2): dejarlo a los pies, encenderlo y apagarlo, con el cambio de hueco.~~ Hecho, también recogerlo con la mano ([verbos.md §1.10 y §2.2](docs/motor/verbos.md#110-el-señuelo-obs)).
3. ~~**Grupo 3:** la máquina de ir hasta el objetivo y actuar.~~ Hecha con el cuchillo: el "ir a un elemento" que lo persigue (`chase`) y la mano, que anda hasta un objeto o un cuerpo (`stepReach`). Desenfundar y apuntar llegarán con las armas de fuego.
4. **Mano** (grupo 2, sobre el grupo 3): coger objetos y la balsa de MAPA0000. Hecho para los objetos que se manejan con una acción (señuelo y balsa: [verbos.md §2.3](docs/motor/verbos.md#23-la-balsa)) y para los barriles, que se cogen también con un toque sin verbo y reparten con las máscaras del original ([verbos.md §2.4](docs/motor/verbos.md#24-el-barril)); y para la bomba de tiempo y el cepo del zapador, validados en el nivel 2 ([verbos.md §2.5 y §2.6](docs/motor/verbos.md#25-la-bomba-de-tiempo)); y para los cuerpos, que el boina verde lleva a cuestas ([verbos.md §2.8](docs/motor/verbos.md#28-los-cuerpos)); faltan las cargas con su detonador (`CARTUCHO`, `ACTIVADOR`), la caja de bombas y las cajas.
5. **Grupo 4**: el daño y la muerte, hechos; falta la detección y la reacción de los soldados (ver morir, ver un cuerpo, oír), y luego las armas de fuego. Después, el **grupo 5**.
6. **Grupo 6**, cuando haya vehículos o se carguen otras misiones.

## Método para cada grupo

1. Mirar en `Commandos.exe` cómo lo hace el original (REA + Ghidra; método en [docs/formatos/ejecutable.md](docs/formatos/ejecutable.md)), separando lo observado de lo deducido.
2. Escribirlo en una spec (`prompt-*.md`) y revisarla antes de programar.
3. Implementar sustituyendo el *stub* de ese verbo en la tabla `MECHANICS` / `VerbAction` ([src/sim/world/verbs/running.ts](src/sim/world/verbs/running.ts), [src/sim/verbAction.ts](src/sim/verbAction.ts)), con tests de simulación deterministas.
4. Documentar en [docs/motor/verbos.md](docs/motor/verbos.md) y las direcciones en `ejecutable.md`.

## Pendientes pequeños

- Un test que obligue a que el marco del retrato y el del verbo midan lo mismo de alto (`ui.frame.height` y `ui.verbs.frame.height`, hoy 48 los dos), para que las dos pilas no dejen de coincidir sin que nada avise.
- Los puntos abiertos de [docs/motor/verbos.md](docs/motor/verbos.md#3-abierto): el campo `+0x74` (¿inmediato?) y los cursores, el contador en pantalla del original (`ClassVentanaBalas`), la condición del traje de buzo, el grupo de hueco `+0x70`, los campos de la tabla de armas, de qué arma es `PETARDOS`, qué hace la mano con un toque mientras anda y quién oye el señuelo.
