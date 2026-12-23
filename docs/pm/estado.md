# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** llevar SOL-01 y FLU-01 (programación) hasta integrarlas. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04 y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| SOL-01 | implementador, Sonnet | `tarea/SOL-01` | `18dbd12` | 0 | Terminada, con los dos ruidos como en el original, y rebasada (copia `agent-a7ee82063e813c0b0`). En revisión desde el 2026-12-23. Al integrar: corregir en `to-do.md` el `DCOY` y el `TKTK` (VER-09, la bomba y SOL-01) y la frase del oído en `CLAUDE.md`; avisar a FLU-01 para su punto 6. Sube `SAVE_VERSION` a 2: FLU-01 pasa a 3 |
| FLU-01 | implementador, Opus | `tarea/FLU-01` | `f2067e6` | 0 | Puntos 1 a 5 y el conversor, hechos (`a246a65`, copia `agent-ae15df347bdef57a3`); esa parte, en revisión desde el 2026-12-23. **Falta el punto 6** (finales por el bus: `mapViewer.ts` pasa `goals` y `gameSession.ts` emite `takeNotices()`), cuando SOL-01 esté integrada: rebasar, `SAVE_VERSION` a 3 y avisarle. Después, el mismo revisor mira solo eso. Al integrar: FLU-05 (los ganchos de veto y de tick ya existen) y `CLAUDE.md` |
| SOL-04.1 | implementador, Opus | `tarea/SOL-04.1` | el commit que apunta este encargo | 0 | Investigación de SOL-04 integrada (`docs/motor/patrullas-reaccion.md`; faltan las entregas 4 a 6). Programación lanzada el 2026-12-23. Suyos: `squad.ts`, un módulo nuevo del sargento, `src/formats/entities.ts` y los `entities.json`. SOL-02, cuando empiece, tiene `brain.ts` |
| UI-08 | ninguno | `tarea/UI-08` | `2e3d869` | 0 | Terminada (`491c165`, copia `agent-a2584579736eb2a4f`) y revisada por el PM. Espera el visto bueno del usuario; si lo da, integrar |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

- **UI-08:** el fondo del menú en WebP con calidad 100 (984 kB; el PNG, 5155 kB). Se le ha enseñado la comparación el 2026-12-22. La alternativa es calidad 95 (702 kB): otra vez el mismo comando con `-quality 95`.
- **FLU-03:** el visto bueno a las frases de los objetivos: «Destruye el repetidor» (0000), «Vuela el depósito de combustible» y «Escapa en el camión» (0001). No bloquea: se cambian en una línea.
- **FLU-02 (textos de los finales):** tres decisiones, con propuesta: el aviso del primer comando muerto usa `IAMU`, porque el texto del original no existe; la 1 usa sus propios `FAIL` y `MIOK`, que el original trae y no enseña; y los avisos no llevan el título «JUEGO TERMINADO». No bloquea hasta FLU-02.
- **SOL-04.2:** qué hacen las cuatro patrullas de la misión 2, que en el original detienen, hasta que exista la detención (SOL-07). Propuesta: disparar, como las de la 1. La alternativa: rodear y apuntar sin detener. No bloquea la 4.1. Decidido por fidelidad al original: el cabo que se queda solo sale del mapa (SOL-04.3).

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| FLU-03 | `f6342a8` | Textos de cada misión y frases de los objetivos. Revisión: INTEGRAR a la primera. Las frases esperan el visto bueno del usuario |
| BASE-05 | `7ee4116` | Guardar y restaurar el estado de la simulación. Revisión: INTEGRAR a la primera. **Fin de la fase A** |
| BASE-02 | `da0510a` | Canales de ruidos y de eventos. Una revisión fallida (el emisor de la sirena, el aviso de la casa del MIS y un test). De aquí salió MEC-32 |
| BASE-01 | `75c3de7` | `world.ts` partido en 52 módulos. Revisión: INTEGRAR a la primera, con 110 trazas idénticas |
| BASE-04 | `f164217` | Lista de acciones, test común y conversión segura. Una revisión fallida (acciones parciales marcadas como completas); la corrección la revisó el PM. De aquí salió MEC-31 |
| BASE-03 | `37da08e` | Atlas de hasta 4096 px de alto. Revisión: INTEGRAR a la primera. Los tests de `missionWorld.spec.ts` van justos con el límite de 5 s si hay varios agentes a la vez |
