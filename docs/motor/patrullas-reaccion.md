# La reacción de las patrullas (`AcpSargento` y `AcpPatrullero`)

Qué hace una patrulla de grupo (`.PATRULLAS`) cuando ve a un comando, un cuerpo o pierde a uno de los suyos. La marcha en formación, la reunión y la media vuelta están en [patrullas.md](patrullas.md#patrullas-de-grupo-patrullas-observado); lo que ven, en [vision.md](vision.md); el arma, en [disparo.md §1.8](disparo.md#18-los-soldados-classacdisparar-obs).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce y falta comprobarlo. Todo lo de los apartados 1 a 3 es observado salvo donde se dice otra cosa. Las direcciones son las de la función real, no las de su *thunk*. Un tick son 50 ms. Las distancias son del plano, en unidades del mundo.

**En una frase:** solo piensa el cabo. Los soldados le cuentan lo que ven, él lleva la lista de blancos y reparte órdenes; cada soldado solo sabe seguir en formación, ir hacia un blanco, apuntar y disparar.

## 1. La máquina común

### 1.1 Las acciones

| | Cabo (`FUN_004684d0`) | Soldado (`FUN_00468da0`) |
| --- | --- | --- |
| Cerebro | `AcpSargento` (carisma 550) | `AcpPatrullero` (500), apuntado al cabo con `MSGA_REGISTER_SOLDIER` |
| Arma | `AcDisparar` (500), `TIPOARMA` = `DISPARARCABO` | `AcDisparar` (450), `TIPOARMA` = `DISPARARSOLDADO` |
| Andar fuera de la ruta | `AcpAndar` y `AcBuscador` | igual |
| Ruta | `acPatrulla` | no |
| Vista, pisadas, casas, muerte | `AcVigilar`, `AcPisar`, `AcUsaHabitaculo`, `AcMuerte` (999) | igual |

El arma es la de los soldados sueltos: `METRALLETA` → 1, `PISTOLA` → 2, cualquier otra palabra (`FUSIL`, `RIFLE`) → el fusil. Su recarga es `.TIEMPORECARGA`.

### 1.2 Las claves del MIS

Lector `FUN_005bec90`; `FUN_0054c430` (`MSGA_ORDEN_INITIALIZEPATROL`) las pasa al sargento.

| Clave | Si falta | Para qué | Quién la usa |
| --- | --- | --- | --- |
| `NSOLDIERS` | 4 | soldados además del cabo | todas |
| `NCOLUMNS`, `FORMX`, `FORMY` | 2, 40, 30 | la formación | `NCOLUMNS` en 45; las otras, ninguna |
| `NSOLDIERSATTACK` | 5 | como mucho, soldados por blanco | 10 patrullas (0012, 0015, 0019) |
| `TOLERANCIA` | 100 | lo que aguanta a un comando vigilado antes de atacar (§2.3) | ninguna |
| `DISTANCIA` | 200 | a qué distancia rodean al blanco (§2.4) | ninguna |
| `TIEMPORECARGA` | 15 | la recarga del arma, de todos | ninguna |
| `DISPARARCABO`, `DISPARARSOLDADO` | `FUSIL` | el arma | |
| `ANIMCABO`, `ANIMSOLDADO` | `CABO`, `ALEGABAR` | el ANM | |
| `NONSTOP` | 0 | **1: no detiene a nadie, dispara** (§2.5) | 72 a 1 |
| `LOOKBACK` | 0, pero **se fuerza a 1** | mirar alrededor al herirlos o morir uno (§3.2) | da igual lo que diga |
| `REGENERATE` | 0, pero **se fuerza a 1** | ir a por refuerzos (§3.4) | da igual lo que diga |
| `SIGUEHUELLAS` | 0 | seguir pisadas | 66 a 1 |
| `REGENERATEPATROL` | 0 | que la intendencia rehaga la patrulla; por leer | 61 a 1 |
| `STARTATHOME` | 0 | empieza dentro de `HOME` | 73 a 1 |
| `HOME`, `JAIL` | ninguna | la casa de los refuerzos y la cárcel | |
| `ZONE` | `NOZONE` | la zona hasta donde acude a un ruido | 2 (0017) |
| `EXITHOME_EVENTS`, `REACT_EVENTS` | ninguno | los eventos que la sacan de casa y a los que acude | |

Los recuentos son de las 143 patrullas de las 20 misiones. Tres cosas que no se ven en el MIS:

- **Una patrulla sin cárcel es `NONSTOP`.** `HOME` y `JAIL` se buscan por nombre entre los elementos (`FUN_004665a0`); si no hay ninguno que se llame así, valen 0, y `FUN_0054c430` pone el bit de `NONSTOP` cuando `JAIL` vale 0. 122 patrullas no traen `JAIL`, y otras 7 nombran una que no existe.
- **`LOOKBACK` y `REGENERATE` valen siempre 1** (`flags |= 0x11`).
- Con una **clave repetida** gana la primera (`FUN_005af3e0` recorre desde el principio). `NUMCOLUMNS` y `NCOLUMS`, que escriben algunos MIS, no son ninguna clave: esas patrullas van a dos columnas.

Las de las dos primeras misiones, todas con `METRALLETA` salvo donde se dice y sin ninguna de las cuatro claves de combate:

| Patrulla | Soldados | Detiene | Notas |
| --- | --- | --- | --- |
| 0000 `PATR_NORTE` | 2 | **no** | nombra `CARCEL_EXT` y `BUNKER`, que **no existen en la 0000** |
| 0000 `pat_cond0` | 1 | no | `NONSTOP 1`, sin `HOME` ni `JAIL` |
| 0001 `PATR_NORTE` | 2 | sí | `HOME` y `JAIL` `CARCEL_EXT` |
| 0001 `PATR_ESTE` | 3 | sí | en una columna; `HOME` y `JAIL` `CARCEL_EXT` |
| 0001 `PATR_CARCEL` | 4 | sí | en casa (`CASA_CARCEL`), sale con `REXT`; cabo con `PISTOLA` |
| 0001 `PATR_BUNKER` | 4 | sí | en casa (`BUNKER`, con 6 refuerzos), sale con `RINT`; cárcel `CARCEL_INT`; cabo con `PISTOLA` |

**En la misión 1 ninguna patrulla detiene:** gritan y disparan en el acto.

### 1.3 Los estados del cabo

El número es el de `+0x28`, leído en el propio volcado de depuración (`FUN_00546270`). No es el orden en que aparecen las cadenas en el ejecutable.

| N.º | Nombre | Qué hace cada tick | Cómo acaba |
| --- | --- | --- | --- |
| 0 | Formar | parado, espera a los suyos (`FUN_00550f60`). Cada 10 ticks da cada sitio al soldado que lo tiene más cerca (`FUN_00550c80`) | todos a menos de 2, o 81 ticks → 2 |
| 1 | Back To Patrol | va al punto de la ruta que le toca, con la formación (`FUN_0054cd70`) | llega → 2 |
| 2 | Patrol | la ruta ([patrullas.md](patrullas.md)) | |
| 3 | Siguiendo Pisadas | va a la pisada, con la formación | llega → siguiente en calma |
| 4 | Killing Señuelo | 25 ticks disparando al señuelo (`FUN_0054d5d0`) | siguiente en calma |
| 5 | Seguir Ruta | una ruta que le han mandado, con la formación | la acaba → siguiente en calma |
| 6 | Ir a | va a un punto, con la formación | llega → **7** |
| 7 | Explorando Lugar | parado, gira **+4,5° por tick** (`FUN_0054d1b0`); los soldados, en su sitio | **80 ticks** (una vuelta) → siguiente en calma |
| 8 | Mirando un punto | parado, la vista fija en un elemento (`FUN_0054d370`) | 400 ticks → siguiente en calma |
| 9 | Conflicto | con blancos y con soldados (`FUN_0054d900`, §2) | sin blancos → siguiente en calma |
| 0xa | Llevar Prisioneros a Cárcel | (`FUN_0054d890`) | llega → 0xb |
| 0xb | Dejar Prisioneros en Cárcel | (`FUN_0054a2c0`) | |
| 0xc | Dentro de casa | nada | sale → 2 |
| 0xd | Saliendo de casa | (`FUN_00547230`) | fuera → 2 |
| 0xe | Volviendo a casa | (`FUN_0054e0b0`) | entra → 0xc |
| 0xf | Go Exit Point | va a un punto de salida del mapa, con la formación | llega → desaparece |
| 0x10 | Volviendo a casa por refuerzos | va a `HOME`, con la formación | llega → crea a los que faltan y siguiente en calma |
| 0x11 | Asesinando a alguien | con blancos y **sin soldados**: ataca él (`FUN_0054ba70`, §2.6) | sin blancos → siguiente en calma |

`+0x24` es aparte: 2, activo; 1, inactivo (muerto), y no hace nada.

**El tick** (`FUN_00552740`), por este orden:

```
si inactivo: nada
contador del estado (+0x18) ++
repasar los blancos (§2.2)
si estado ≠ 0xc:
  con blancos y sin soldados                     → estado 0x11
  con blancos, alguno no preso, y con soldados   → estado 9
  en 9 y ya sin blancos sin detener              → siguiente en calma
si se ha movido más de 0,2 este tick, hay soldados y no está en 9: sonido PASO (0,75)
el tick del estado que tenga ahora
si no acaba de cambiar de estado: baja las marcas de orden de los soldados
olvida quién ha visto a quién en este tick
```

**El cambio de estado** (`FUN_00547c10`) no hace nada si ya está en él. Lo que manda a sus otras acciones:

| Estado | Ruta (`acPatrulla`) | `AcpAndar` | Velocidad |
| --- | --- | --- | --- |
| 0, 0xc | en pausa | en pausa | 1,25 |
| 2, a 10 o menos de su punto | **sigue** | en pausa | la del tramo |
| 2, a más de 10 | en pausa | va al punto; **queda en el estado 1** | 1,25 |
| 3, 6, 0xa, 0xe, 0xf | en pausa | va a su destino | 1,25 |
| 4, 7, 8, 0xb, 0xd | en pausa | parado | 1,25 |
| 5 | en pausa | en pausa; anda el seguidor de rutas | 1,25 |
| 9, 0x11 | en pausa | parado | **1,5** |
| 0x10 | en pausa | va a `HOME` | 1,5 |

«Su punto» en 2 es el que devuelve `MSGA_PATRULLA_GETNEXTPOINT`: el punto al que iba cuando dejó la ruta. Así que **la ruta se retoma donde se dejó**, no desde el principio.

Después, siempre: contador a 0; rumbo de la media vuelta a cero; armas fuera (`APUNTAR_OFF`, `DISPARAR_OFF`) si las tenía; **todos los soldados con marca de orden nueva**; `VIGILAR_ON` (en 8, `FIJAR_VISTA`); y, si había dicho «¡un muerto!» y aún no «¡alarma!», lo dice ahora (§3.1).

**Siguiente estado en calma** (`FUN_0054b6e0`), lo que en la tabla se llama así. Baja el arma y, por este orden:

```
si no quiere ir a casa y (no le quedan soldados,
                          o no tiene blancos y le quedan menos soldados que bajas ha tenido):
    pedir refuerzos (§3.4); si eso cambia el estado, ese
si tiene blancos (presos) y soldados:  0xa, a la cárcel; si no hay cárcel o está destruida, a matarlos
si tiene blancos y no soldados:        0x11
si quiere ir a casa (+0xe8):           0xe
si tiene una pisada pendiente (+0xd4): 3
si no tiene soldados y llega a algún .EXITPOINTS: 0xf
si no:                                 0
```

Lo normal es **0 → 2 (o 1 → 2)**: volver a formar, volver al punto de la ruta y seguir.

### 1.4 Los modos del soldado

`AcpPatrullero` tiene **nueve** (`+0x28`, `FUN_00542630`); tick `FUN_00545450`, cambio `FUN_00542a80`, mensajes `FUN_005445c0`.

| N.º | Nombre | Qué hace | Cómo se entra |
| --- | --- | --- | --- |
| 0 | Inactivo | parado, arma fuera, vigila | tras no encontrar a su blanco |
| 1 | En Casa | nada | al entrar |
| 2 | Exiting Home | (`FUN_00541d20`) | `MSGA_ORDEN_PATROL_EXIT` |
| 3 | Going Home | | `MSGA_ORDEN_PATROL_GOHOME` |
| 4 | Target At Home | va a por uno metido en una casa (`FUN_00543520`) | `MSGA_ORDEN_ATACARALIADO_ATHOME` |
| 5 | Patrullando | su sitio en la formación (`AcpAndar` siguiendo) | `MSGA_ORDEN_MUEVETE` |
| 6 | Ir A Por Aliado | va hacia el blanco, sin arma y con la vista fija en él (§2.5) | `MSGA_ORDEN_IRAPORALIADO`, o al perderlo de vista en 7 u 8 |
| 7 | Apuntando | parado, apunta | él solo, al llegar a tiro |
| 8 | Atacando | parado, `DISPARAR_ON` al blanco | `MSGA_ORDEN_ATACARALIADO` |

Pasar a cualquier modo de 0 a 6 guarda el arma. De 6 a 8, fija la vista en el blanco. El soldado deja de verse «atacando» (`0x400`) o empieza a verse según el modo que **deja** (7 u 8), así que la marca va un cambio por detrás.

### 1.5 Los mensajes

Del soldado a su cabo:

| Mensaje | Cuándo | Lleva | Qué hace el cabo |
| --- | --- | --- | --- |
| `REPORT_ENEMIGOVISTO` | **cada tick**, por cada cosa que ve: comando, cuerpo, alemán atacando, vehículo; y al chocar con un comando vivo | elemento, punto, ¿vehículo?, quién | §2.1 y §3.1 |
| `REPORT_ENEMIGOAPUNTADO` | al pasar a 7 | blanco, punto, quién | modo 1 → 2; el soldado queda como «apuntando» y con marca de orden |
| `REPORT_ENEMIGOPERDIDO` | tras buscarlo sin éxito | igual | §2.7 |
| `REPORT_ENEMIGOATHOME` | si el blanco se ha metido en una casa | blanco | modo 5 |
| `ANDAR_FARGOTO` | el camino hasta el blanco es más de 10 veces la distancia | punto | ese blanco, a modo 3 (`FUN_0054fb60`) |
| `REPORT_PATROLHERIDO` | cada impacto (`MSGA_IMPACTO`) | él | §3.2 |
| `REPORT_PATROLMUERTO` | al morir (`MSGA_ARGG`) | él | §3.2 |
| `REPORT_PATROL_IN`, `_OUT` | entra o sale de una casa | él | lo apunta |
| `SONIDO_PELIGRO`, `SONIDO_PANICO` | los oye | el ruido | como si lo oyera él. `SONIDO_ATENCION` **no lo pasa** |

Del cabo a cada soldado: `ORDEN_MUEVETE` (el sitio), `ORDEN_IRAPORALIADO`, `ORDEN_ATACARALIADO`, `ORDEN_ATACARALIADO_ATHOME`, `ORDEN_PATROL_EXIT`, `_GOHOME` y `ORDEN_SETSARGENT` (quién es su cabo; 0 al borrarlo).

`IRAPORALIADO` lleva 12 datos (`FUN_00546600`): el blanco; su última posición; la de quien lo vio; el desplazamiento para rodearlo (§2.4); un tipo (0 comando, 1 vehículo, 2 en casa), y **«disparar ya»**, 1 si el modo del blanco no es 1.

**Las órdenes no salen cada tick:** solo al soldado que tiene la marca de orden, o cuando su blanco acaba de cambiar de modo.

### 1.6 `AcpAndar` hacia un punto

`MSGA_ANDAR_IRA(punto, directo)` (`FUN_00540ed0`, tick `FUN_005419b0`):

- va en línea recta si `directo` o si la línea está libre en el SEC (`FUN_005b3ab0`); si no, con el buscador;
- anda al **doble de su velocidad**: el cabo en conflicto (1,5), a **3** por tick; en los demás estados (1,25), a 2,5; el soldado, que tiene la de su última orden de sitio (0,5 + la del cabo; 2 con el cabo a 1,5), a **4**. Por encima de 2,8, con `CORRE`;
- llega a menos de **10** (`IRA_ALCANZADO`). Si no puede, `ANDAR_CRISIS`, y lo reintenta cada 10 ticks.
