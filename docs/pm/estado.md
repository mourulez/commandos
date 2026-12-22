# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** A, en marcha
- **Siguiente paso:** esperar a BASE-02 y BASE-05, revisarlas e integrarlas, primero BASE-02. Con ellas acaba la fase A: contar al usuario qué hay y **seguir con la fase B sin esperar su visto bueno** (lo dio el 2026-12-22). Al terminar la B, parar. Lo que en la B sea decisión suya se sigue preguntando.

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| BASE-02 | implementador, Opus | `tarea/BASE-02` | `3f595b0` | 0 | Lanzado el 2026-12-22. Suyos: módulos nuevos de ruidos y eventos, `src/sim/world/impacts/`, `shot.ts`, `destructible.ts`, `missionRuins.ts` y sus campos en `internals.ts` y `world.ts`. Se integra antes que BASE-05 |
| BASE-05 | implementador, Opus | `tarea/BASE-05` | `3f595b0` | 0 | Lanzado el 2026-12-22. Suyos: módulo nuevo del volcado, `patrol.ts`, `squad.ts`, `brain.ts` y su método en `world.ts`. Al integrar BASE-02, rebasarla y añadir los campos nuevos al volcado |
| UI-08 | implementador, Sonnet | `tarea/UI-08` | el commit que apunta este encargo | 0 | Lanzado el 2026-12-22, pedido por el usuario. El PNG original ya está en `source-data/menus/background-wide.png`. Tras la revisión, enseñar la comparación al usuario: **no integrar sin su visto bueno** |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| BASE-01 | `75c3de7` | `world.ts` partido en 52 módulos. Revisión: INTEGRAR a la primera, con 110 trazas idénticas |
| BASE-04 | `f164217` | Lista de acciones, test común y conversión segura. Una revisión fallida (acciones parciales marcadas como completas); la corrección la revisó el PM. De aquí salió MEC-31 |
| BASE-03 | `37da08e` | Atlas de hasta 4096 px de alto. Revisión: INTEGRAR a la primera. Los tests de `missionWorld.spec.ts` van justos con el límite de 5 s si hay varios agentes a la vez |
