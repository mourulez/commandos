# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** ninguna. Lo hecho se consolidó en `main` el 2026-12-24 (cuarta versión, con los fallos del buceo y la balsa). **Al volver, crear `integracion/fase-b-5` desde `main`** y apuntarla aquí
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** lo que diga el usuario al probar la mirilla, el buceo y la balsa, y VEH-10. Después, en serie, SOL-04.2, SOL-08.1, 08.2, 08.3 y SOL-07.2 (todas tocan las patrullas), y en paralelo VER-01.3, VER-16, VER-17, VEH-01.3 y VEH-01.5. En los huecos que no choquen, UI-01. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04, SOL-07 (la investigación, en cuanto haya hueco) y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| — | | | | | Ninguno |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada. El 2026-12-23 el usuario decidió, como regla general, que ante la duda el juego es idéntico al original, salvo la experiencia de uso y lo que haya decidido expresamente (`CLAUDE.md`, «Fidelidad al original»). Por eso SOL-07.1 (la detención) entra en la fase B, antes de SOL-04.2.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| VEH-09 | `addcc42` | Volver a subir a la balsa (fallo visto por el usuario). Revisión: INTEGRAR a la primera; sale VEH-10. Suite con VER-18: 1556 pasan, 4 omitidos |
| VER-18 | `2a4cd8d` | Dejar de bucear pegado a la orilla (fallo visto por el usuario). Revisión: INTEGRAR a la primera |
| VER-01.2 | `017831c` | La lente, con el gesto del usuario. Revisión: INTEGRAR a la primera, y tres retoques. Suite: 1539 pasan, 4 omitidos |
| VER-01.1 | `1ed70ae` | El rifle, y a qué se puede apuntar con cualquier arma. Revisión: INTEGRAR a la primera; el camión reventado como blanco, corregido después |
| VEH-01.2 | `2541401` | El atropello. Una revisión fallida: el camión parado contra un tronco mataba. Suite entera sobre SOL-07.1: 1507 pasan, 4 omitidos |
| SOL-07.1 | `cc0a957` | El comando detenido y el hostil. Revisión: INTEGRAR a la primera, con la suite entera. `SAVE_VERSION` 10 |
| UI-02 | `a9c4187` | «Mapa y objetivos», aprobada por el usuario sin caja ni barra. Una revisión fallida (tabletas, `vh`, «adelante»); la segunda, corta, la hizo el PM para cerrar la versión |
| VER-01 (documento) | `ab14600` | `mirilla.md`, revisado por el PM. Partida en tres; sale una tarea nueva, VER-16 (el camión tapa) |
| VEH-08.2 | `7538658` | Las patrullas salen de los atascos. Revisión: solo documentos por corregir (del PM). `SAVE_VERSION` 9 |
| VER-03 | `035a45c` | Botiquín. Una revisión fallida: curaba a los alemanes. Con los muertos, como el original |
