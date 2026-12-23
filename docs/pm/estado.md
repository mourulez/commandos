# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** llevar VEH-08.1, SOL-03 y FLU-04 hasta integrarlas; después, en serie, VEH-08.2, SOL-07.1, SOL-04.2, SOL-08 y SOL-07.2 (todas tocan las patrullas), y en paralelo VEH-01.2 y 01.3. En los huecos que no choquen, UI-02 y UI-04. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04, SOL-07 (la investigación, en cuanto haya hueco) y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| SOL-03 | implementador, Opus | `tarea/SOL-03` | `88fb14f` | 0 | Terminada (`f351a39`, copia `agent-ac88b0acb3c2ef3df`, `SAVE_VERSION` 7). En revisión desde el 2026-12-23. **La 1 no tiene sirena en el original**: su zona `CAMP` está vacía en el SEC. El usuario (2026-12-23): como el original. El revisor lo comprueba por su cuenta. Al integrar: `CLAUDE.md` (alarma, sirena, `engine:alarm`), UI-01 (el indicador es `ALMR0000` a `0003` de `GLOBAL.WAD`; también las líneas de `ALARMA00` a `03`), `.UMBRAL` y `.RANGO` (no los usa el juego) |
| VEH-08.1 | implementador, Opus | `tarea/VEH-08.1` | `4769b97` | 1 | Corregida y ampliada con VEH-01.1 (`373b4a7`, copia `agent-a068c0c87a74a5290`, `SAVE_VERSION` 8). En segunda revisión desde el 2026-12-23 (`a7202441b22054219`). Si entra antes que SOL-03, ajustar los números de versión. Al integrar: `CLAUDE.md` (los soldados rodean los vehículos parados; vehículos, barriles y cepos empujan) y VEH-08.2 (las semillas 143 y 145), y que se sube a un vehículo al tocarlo. Luego, VEH-01.2, y la VEH-08.2, que va antes que SOL-07.1 |
| FLU-04 | implementador, Sonnet | `tarea/FLU-04` | `c6875f2` | 0 | Terminada (`ab2a6e2`, copia `agent-a1f24c3b0ff8b94e5`), con dos retoques de aspecto del PM en marcha. Capturas enviadas al usuario el 2026-12-23: **falta su visto bueno**. Después, revisor. Al integrar: `CLAUDE.md` («Menús»: opciones del inicio y partida suelta; «Estructura»: `MissionCarousel.vue`, `missionList.ts`). Luego, UI-02, que toca los mismos menús |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada. El 2026-12-23 el usuario decidió, como regla general, que ante la duda el juego es idéntico al original, salvo la experiencia de uso y lo que haya decidido expresamente (`CLAUDE.md`, «Fidelidad al original»). Por eso SOL-07.1 (la detención) entra en la fase B, antes de SOL-04.2.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| SOL-04.3 | `94df9c3` | Cuerpos, bajas y relevo del cabo. Revisión: INTEGRAR a la primera. `SAVE_VERSION` 6 |
| FLU-02.2 | `88fb14f` | Pantalla de logros, con los méritos guardados. Vuelta del PM por el aspecto; revisión: INTEGRAR a la primera. Aprobada por el usuario |
| SOL-04.1 | `fea211a` | Las patrullas de la 1 atacan. Vuelta del PM para seguir al original en la salida; revisión: INTEGRAR a la primera. `SAVE_VERSION` 5 |
| FLU-02.1 | `4d37a3b` | Avisos y derrota, con la música de fracaso. Revisión: INTEGRAR a la primera. Visto bueno del usuario |
| SOL-02 | `04739d5` | Los soldados sueltos reaccionan a lo que oyen. Revisión: INTEGRAR a la primera. `SAVE_VERSION` 4. |
| FLU-01 | `fa42d2c` | Objetivos, finales y puntuación. Una revisión fallida: `vivos` se descontaba un tick antes que en el original |
| SOL-01 | `d370ea4` | Ruidos y oído. Devuelta una vez por el PM, sin contar como fallo, para seguir al original en el señuelo y el tic-tac. Revisión: INTEGRAR a la primera |
| UI-08 | `b8f0c39` | Fondo del menú en WebP, de 5155 a 984 kB. Visto bueno del usuario |
| FLU-03 | `f6342a8` | Textos de cada misión y frases de los objetivos. Revisión: INTEGRAR a la primera. El usuario aprobó las frases el 2026-12-23 |
| BASE-05 | `7ee4116` | Guardar y restaurar el estado de la simulación. Revisión: INTEGRAR a la primera. **Fin de la fase A** |
