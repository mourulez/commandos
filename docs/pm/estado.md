# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** A, en marcha
- **Siguiente paso:** esperar a BASE-01, revisarla e integrarla. **En cuanto BASE-01 esté integrada, lanzar BASE-02 y BASE-05** (las dos con Opus), pedidas por el usuario el 2026-12-22. Antes, repartir los ficheros entre las dos según el mapa de módulos que dé BASE-01: BASE-05 vuelca todo el estado y BASE-02 añade estado nuevo. Después de BASE-01 a 05 acaba la fase A: parar y pedir el visto bueno.

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| BASE-01 | revisor, Opus | `tarea/BASE-01` | `d0e3fc1` | 0 | Programada (`a08ae71`, copia `agent-a0af748bbb267ae97`): `world.ts` en 488 líneas y 52 módulos en `src/sim/world/`. En revisión. Al integrar: rebasar, actualizar `CLAUDE.md` (Estructura) y `to-do.md` (regla 4, tabla de choques), dar 20 s al test de `missionWorld.spec.ts:597` y corregir las menciones a `World.burnOnContact` (`missionRuins.ts:413`) y `startVerb` (`plan-verbos.md:38`) |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| BASE-04 | `f164217` | Lista de acciones, test común y conversión segura. Una revisión fallida (acciones parciales marcadas como completas); la corrección la revisó el PM. De aquí salió MEC-31 |
| BASE-03 | `37da08e` | Atlas de hasta 4096 px de alto. Revisión: INTEGRAR a la primera. Los tests de `missionWorld.spec.ts` van justos con el límite de 5 s si hay varios agentes a la vez |
