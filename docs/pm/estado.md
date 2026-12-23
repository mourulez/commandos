# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** llevar SOL-04.3, VEH-08.1 y SOL-03 hasta integrarlas; después, VEH-08.2 y SOL-07.1, en serie. En los huecos que no choquen, UI-02, FLU-04 y UI-04. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04, SOL-07 (la investigación, en cuanto haya hueco) y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| SOL-04.3 | implementador, Opus | `tarea/SOL-04.3` | `22a0783` | 0 | Terminada y rebasada (copia `agent-aed789e784865ce9e`, `SAVE_VERSION` 6). En revisión desde el 2026-12-23. Al integrar: `CLAUDE.md` (cuerpos, bajas y relevo del cabo) y SOL-08 (`calmDown` no pide refuerzos: un cabo solo de `PATR_BUNKER` se iría del mapa si SOL-07.2 llega antes). Después, en serie: VEH-08.2, SOL-07.1, SOL-04.2 y SOL-07.2 |
| SOL-03 | implementador, Opus | `tarea/SOL-03` | `88fb14f` | 0 | Encargada el 2026-12-23: sensores, sirena, indicador y reparto. Tiene `gameSession.ts`. `SAVE_VERSION`, 7 (la 6 es de SOL-04.3). La reacción de las patrullas (`REACT_EVENTS`) es de SOL-04.6, y salir de casa, de SOL-08 |
| VEH-08.1 | implementador, Opus | `tarea/VEH-08.1` | `4769b97` | 0 | Terminada y rebasada (`cf07f85`, copia `agent-a068c0c87a74a5290`; no cambia el formato guardado). En revisión desde el 2026-12-23. Al integrar: `CLAUDE.md` (los soldados rodean los vehículos parados; vehículos, barriles y cepos empujan) y VEH-08.2 (la semilla 143). **VEH-01, adelantada**: sin atropellos, el camión y la lancha arrastran a quien pillan, incluso fuera del mapa. Luego, la VEH-08.2, que va antes que SOL-07.1 |
| VEH-01 | investigador, Opus | `tarea/VEH-01` | `e79eac4` | 0 | Encargada la investigación el 2026-12-23, adelantada: atropellos y choques, en `docs/motor/atropellos.md`. Después, programarla (Opus) sobre la VEH-08.1 |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada. El 2026-12-23 el usuario decidió, como regla general, que ante la duda el juego es idéntico al original, salvo la experiencia de uso y lo que haya decidido expresamente (`CLAUDE.md`, «Fidelidad al original»). Por eso SOL-07.1 (la detención) entra en la fase B, antes de SOL-04.2.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| FLU-02.2 | `88fb14f` | Pantalla de logros, con los méritos guardados. Vuelta del PM por el aspecto; revisión: INTEGRAR a la primera. Aprobada por el usuario |
| SOL-04.1 | `fea211a` | Las patrullas de la 1 atacan. Vuelta del PM para seguir al original en la salida; revisión: INTEGRAR a la primera. `SAVE_VERSION` 5 |
| FLU-02.1 | `4d37a3b` | Avisos y derrota, con la música de fracaso. Revisión: INTEGRAR a la primera. Visto bueno del usuario |
| SOL-02 | `04739d5` | Los soldados sueltos reaccionan a lo que oyen. Revisión: INTEGRAR a la primera. `SAVE_VERSION` 4. |
| FLU-01 | `fa42d2c` | Objetivos, finales y puntuación. Una revisión fallida: `vivos` se descontaba un tick antes que en el original |
| SOL-01 | `d370ea4` | Ruidos y oído. Devuelta una vez por el PM, sin contar como fallo, para seguir al original en el señuelo y el tic-tac. Revisión: INTEGRAR a la primera |
| UI-08 | `b8f0c39` | Fondo del menú en WebP, de 5155 a 984 kB. Visto bueno del usuario |
| FLU-03 | `f6342a8` | Textos de cada misión y frases de los objetivos. Revisión: INTEGRAR a la primera. El usuario aprobó las frases el 2026-12-23 |
| BASE-05 | `7ee4116` | Guardar y restaurar el estado de la simulación. Revisión: INTEGRAR a la primera. **Fin de la fase A** |
