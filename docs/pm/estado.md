# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** A, en marcha
- **Siguiente paso:** esperar a BASE-02 y BASE-05, revisarlas e integrarlas, primero BASE-02. Con ellas acaba la fase A: contar al usuario qué hay y **seguir con la fase B sin esperar su visto bueno** (lo dio el 2026-12-22). Al terminar la B, parar. Lo que en la B sea decisión suya se sigue preguntando.

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| BASE-02 | revisor, Opus | `tarea/BASE-02` | `3f595b0` | 1 | Corregida (`b5c5768`, copia `agent-ad5a63d0af029fbc9`). En segunda revisión, solo del cambio. Al integrar: rebasar; en `to-do.md`, lo que falta emitir en SOL-01, el reparto de códigos y los sensores en SOL-03 (los sueltos, como `acSensorSonido`, mandan el tipo 0, sin sirena; la sirena, solo los de zona, tipos 5 y 6), el tipo 8 de `ClassAUAlicate` en VER-08, la entrega de mensajes al final del tick, que pasa a obs. en `ejecutable-gameplay.md:36`; el `.EVENTO` de los puntos de ruta (tarea por asignar), `.EVENTOCTILES` en MEC-20 y la energía perdida en FLU-01; en `CLAUDE.md`, los dos canales; y 20 s para el test «walks every route…» de `missionWorld.spec.ts`. BASE-05 tiene que guardar `World.noises` y `World.lastingNoises` |
| BASE-05 | revisor, Opus | `tarea/BASE-05` | `3f595b0` | 0 | Programada (`5365c2b`, copia `agent-ad8b2c3a0054607d8`). En revisión. Integrar después de BASE-02: al rebasar no compilará hasta clasificar en `src/sim/world/save/` sus campos (`noises` y `lastingNoises` se guardan; `events` y `eventConsumers`, no); eso lo hace su implementador. Al integrar: en `CLAUDE.md`, que el estado son datos y se clasifica al añadirlo; en FLU-06, lo que necesita del motor (tick del bucle, nivel, cámara, `selected`, `armed`, `watched`) |
| UI-08 | ninguno | `tarea/UI-08` | `2e3d869` | 0 | Terminada (`491c165`, copia `agent-a2584579736eb2a4f`) y revisada por el PM. Espera el visto bueno del usuario; si lo da, integrar |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

- **UI-08:** el fondo del menú en WebP con calidad 100 (984 kB; el PNG, 5155 kB). Se le ha enseñado la comparación el 2026-12-22. La alternativa es calidad 95 (702 kB): otra vez el mismo comando con `-quality 95`.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| BASE-01 | `75c3de7` | `world.ts` partido en 52 módulos. Revisión: INTEGRAR a la primera, con 110 trazas idénticas |
| BASE-04 | `f164217` | Lista de acciones, test común y conversión segura. Una revisión fallida (acciones parciales marcadas como completas); la corrección la revisó el PM. De aquí salió MEC-31 |
| BASE-03 | `37da08e` | Atlas de hasta 4096 px de alto. Revisión: INTEGRAR a la primera. Los tests de `missionWorld.spec.ts` van justos con el límite de 5 s si hay varios agentes a la vez |
