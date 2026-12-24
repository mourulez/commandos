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
| `STARTATHOME` | 0 | empieza dentro de `HOME` | 72 a 1 |
| `HOME`, `JAIL` | ninguna | la casa de los refuerzos y la cárcel | |
| `ZONE` | `NOZONE` | la zona hasta donde acude a un ruido | 2 (0017) |
| `EXITHOME_EVENTS`, `REACT_EVENTS` | ninguno | los eventos que la sacan de casa y a los que acude | |

Los recuentos son de las 143 patrullas de las 20 misiones. Tres cosas que no se ven en el MIS:

- **Una patrulla sin cárcel es `NONSTOP`.** `HOME` y `JAIL` se buscan por nombre entre los elementos (`FUN_004665a0`); si no hay ninguno que se llame así, valen 0, y `FUN_0054c430` pone el bit de `NONSTOP` cuando `JAIL` vale 0. 122 patrullas no traen `JAIL` y otras 3 nombran una que no existe. **Solo 18 de las 143 pueden detener**, en las misiones 0001, 0002, 0010, 0012, 0015 y 0018.
- **`LOOKBACK` y `REGENERATE` valen siempre 1** (`flags |= 0x11`).
- Con una **clave repetida** gana la primera (`FUN_005af3e0` recorre desde el principio). `NUMCOLUMNS` y `NCOLUMS`, que escriben algunos MIS, no son ninguna clave: esas patrullas van a dos columnas.

Las de las dos primeras misiones, todas con `METRALLETA` salvo donde se dice y sin ninguna de las cuatro claves de combate:

| Patrulla | Soldados | Detiene | Notas |
| --- | --- | --- | --- |
| 0000 `PATR_NORTE` | 2 | **no** | su `NONSTOP` es 0, pero nombra `CARCEL_EXT` y `BUNKER`, que **no existen en la 0000** |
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
| 0 | Formar | parado, espera a los suyos (`FUN_00550f60`). Cada 10 ticks de su contador (el del principio, si llega aquí por un cambio de estado, vale 0) da cada sitio al soldado que lo tiene más cerca (`FUN_00550c80`) | todos a menos de 2, o 81 ticks → 2 |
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

«Su punto» en 2 es el que devuelve `MSGA_PATRULLA_GETNEXTPOINT`: el punto al que iba cuando dejó la ruta. Así que **la ruta se retoma donde se dejó**, no desde el principio. La regla de los 10 no pregunta de dónde viene: **vale también al empezar**, con el primer punto. En 1, tanto si llega como si no encuentra camino (`ANDAR_CRISIS`), pide otra vez el 2 (`FUN_0054e650`).

«La del tramo» es `+0x60`, la última que ha dicho `MSGA_ROUTE_CHANGED`. **Hasta llegar al primer punto es 1,25**, la del constructor (`FUN_0054ac80`): `acPatrulla` anuncia ese tramo al leerse, y `AcpSargento` se crea después (`FUN_004684d0`), así que no lo oye.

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

Pasar a cualquier modo de 0 a 6 guarda el arma. De 6 a 8, fija la vista en el blanco.

**La marca de «atacando»** (`0x400`) la pone `FUN_00542a80` en cada cambio de modo, antes de apuntar el nuevo: `FUN_00541fd0(1)` si el modo que **deja** es 7 u 8, y `FUN_00541fd0(0)` si no. Va un cambio por detrás: de 6 a 7, sin marca; de 7 a 8, con ella; de 8 a 6, la conserva mientras corre; de 8 a 5, hasta la orden siguiente. Con la marca, el soldado:

- entra en la lista que miran los ojos ([vision.md](vision.md#qué-acepta-fun_005b73a0)): los miembros de una patrulla no están en ella en calma (`FUN_004672f0` los crea en las otras tres), así que **sin atacar no los ve nadie**, ni entre ellos;
- pierde el `0x400` de su máscara (`MSGO_VISTA_CLEARVIS`): el que ataca no ve a los alemanes que atacan.

La del cabo es aparte (`FUN_00547990`, `+0x44`) y **no va con retraso**: cambia a la vez que saca o guarda el arma (`+0x40`).

**Cada `MSGA_ORDEN_MUEVETE` vuelve a entrar en 5** (`FUN_00543dc0`: si ya estaba, pone antes el modo a 0): arma fuera, `VIGILAR_ON` y **`FIJAR_VISTA` en su referencia**, el cabo o el soldado de delante. Como en calma la referencia no está en la lista de los ojos, `AcVigilar` la mira ese tick, la da por perdida (tres ticks mirando al punto vacío (0, 0, 0)) y al cuarto vuelve al barrido desde donde tenga la cabeza. Si la ve, porque ataca, `FUN_005421a0` le vuelve a fijar la vista en ella en cada tick.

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

- va en línea recta si `directo` o si la línea está libre en el SEC y el CHOQ (`FUN_005b3ab0`); si no, con el buscador, y sin camino, recto también;
- anda al **doble de su velocidad**: el cabo en conflicto (1,5), a **3** por tick; en los demás estados (1,25), a 2,5; el soldado, que tiene la de su última orden de sitio (0,5 + la del cabo; 2 con el cabo a 1,5), a **4**, o a 3,5 si aún va con la primera orden de la marcha (1,75). Por encima de 2,8, con `CORRE`;
- llega a menos de **10** (`IRA_ALCANZADO`, `FUN_005409b0`). Al que repite la orden cada tick, como el soldado en 6, no se le para el motor, que acaba su último tramo (inferido: así llega a los 5 de §2.5). 
- si su motor no puede seguir (`MOTOR_CRISIS`) o el buscador deja la ruta a medias, pasa a **crisis**: busca una ruta al punto y, si no la hay y la línea está tapada, manda `ANDAR_CRISIS`. **Sigue intentándolo cada 10 ticks, sin fin**, hasta otra orden: todo, en [obstaculos-choq.md](obstaculos-choq.md#salidas-de-un-atasco-observado).

## 2. Ver y atacar

### 2.1 Quién ve y cómo se entera el resto

Cada miembro ve con su propia vista (`Vista01` por defecto: 800 de rango, 70°, barrido de `.VIGILARDEF`). **El soldado no decide nada:** manda `REPORT_ENEMIGOVISTO` a su cabo cada tick. El cabo trata igual lo que ve él y lo que le cuentan (`FUN_005509c0` → `FUN_0054f140`). El resto se entera por las órdenes. No hay distancia máxima entre ellos ni retraso.

A diferencia de los soldados sueltos, **no hay alerta que llenar ni hace falta que el comando se mueva**: basta con verlo una vez.

La patrulla lleva una lista de hasta **10 blancos** (registros de `0x34` desde `+0x380`). De cada uno guarda el elemento, su última posición, la de quien lo vio, los ticks que lleva sin verse (`+0x28`), la tolerancia gastada (`+0x2c`) y su **modo** (`+0xc`):

| Modo | Qué es | Se pasa a él |
| --- | --- | --- |
| 0 | preso de este cabo | lo ha detenido (voz `DETE`) |
| 1 | **vigilado** | al verlo por primera vez (voz `ALTO`) |
| 2 | vigilado y con alguien apuntándole | un soldado lo tiene a tiro |
| 3 | **atacar** | §2.3 (voz `ATAK`) |
| 4 | vehículo enemigo | al verlo; se ataca sin aviso |
| 5 | metido en una casa | lo dice un soldado |

**Ver a un comando** (`FUN_0054f140`):

```
apunta quién lo ve en este tick
si ya lo había contado alguien este tick: fin
si está muerto: fuera de la lista
si es nuevo:
    si ya está detenido por otro (modo de detenido 2 o 5): nada
    si no caben más: nada
    vehículo → modo 4
    si no → modo 1; MSGA_ALTO al comando; el cabo dice ALTO
            si el cabo no tiene soldados: además dice ATAK y modo 3 en el acto
    MSGA_HAS_SIDO_DESCUBIERTO al comando (no puede camuflarse)
si ya estaba:
    en modo 5 (salió de la casa): ATAK y modo 3
    pone su posición y los ticks sin ver a 0
    en modo 1 o 2, si se ha movido más de 1 este tick: tolerancia + 1
```

**Ver a un alemán atacando** (`FL_VIS_ALEMAN_ATACANDO`), sin blancos: le pregunta `DONDE_ESTA_TU_OBJETIVO` y, si contesta un punto distinto del último que le dijeron (`+0xc8`), la patrulla va allí (estado 6, y 7 al llegar).

### 2.2 El repaso de cada tick (`FUN_005506d0`)

Por cada blanco, y sumando después 1 a sus ticks sin ver:

- **Visto en este tick** (los ticks sin ver valen 0): si no está en modo 3 ni 4 y ya es hostil para otra patrulla (modo de detenido 3 o 4), `ATAK` y modo 3. El vigilado (1 o 2) más cercano al cabo queda en `+0xb0`; el hostil (3 o 4), en `+0xb4`.
- **No visto:** en modo 3 sigue contando para `+0xb4`; en 1 y 2, **tolerancia + 5**; en 4 y 5, nada más que contarlo.

Antes de contarlo, al visto lo pone de acuerdo con el modo de detenido del comando (`FUN_00550290`): en modo 5, o preso de otro cabo, **se borra**; preso de este y aún no en modo 0, `DETE` y la orden de seguirlo ([detencion.md §4.1](detencion.md#41-la-orden)); en modo 3 el blanco y el comando sin ser hostil, lo hace hostil.

### 2.3 Cuándo ataca

El blanco pasa a modo 3 y el cabo dice `ATAK` (una vez) cuando:

- **su tolerancia llega a `TOLERANCIA`** (100, `FUN_0054cae0`). Son 100 ticks moviéndose a la vista (5 s), 20 sin que nadie lo vea (1 s) o una mezcla. **Quieto y a la vista no gasta nada**: lo detienen;
- la patrulla es `NONSTOP` y alguien lo ve (`MSGA_ORDEN_KILL_HOSTAGES`, `FUN_0054e4d0`: todos los blancos menos los de modo 4 y 5);
- el cabo no tiene soldados;
- hieren o matan a uno de la patrulla (también todos los blancos);
- el camino de un soldado hasta él es más de 10 veces la distancia, o el cabo no puede llegar (`ANDAR_CRISIS` en 9);
- se oye un ruido suyo a menos de 5 de su última posición, visto hace menos de 3 ticks;
- se escapa estando detenido, si se le ha visto hace menos de 5 ticks (si no, se borra).

El modo 3 no vuelve atrás: se acaba al borrar el blanco.

### 2.4 El reparto (`FUN_005467c0`, cada tick en el estado 9)

```
k = máx(1, ⌊soldados / blancos⌋)
atacan = soldados
si k > NSOLDIERSATTACK (5): k = NSOLDIERSATTACK, atacan = blancos · k
si todos los blancos están en casas y hay más de un soldado: uno se queda fuera
por cada uno de los que atacan: el siguiente hueco, k seguidos por blanco,
    primero los blancos que no son 0, 4 ni 5; al acabar, da otra vuelta con los que sobran
los demás: sin blanco, a su sitio en la formación
```

Con hasta 5 soldados por blanco, **atacan todos**. Para cada hueco elige, por este orden: el más cercano de los que ya iban a por ese blanco, de los libres y de los que iban a por otro; y prefiere a los que no están dentro de una casa.

**El rodeo.** Cada soldado recibe un desplazamiento de `DISTANCIA` (200) alrededor del blanco. Con `a` = la dirección **del blanco al cabo**: con k = 1, `a`; con más, un abanico de 90° que va de `a − 45°` a `a + 45°` en pasos de `90/(k − 1)`. El desplazamiento es `200·(cos, sin)` y solo se calcula al cambiarle el blanco. **No es el destino del soldado**, que va derecho al blanco: es una de las condiciones para pararse a apuntar.

### 2.5 El conflicto con soldados (estado 9, `FUN_0054d900`)

Tras el reparto, las órdenes a los que tienen marca de orden o cuyo blanco acaba de cambiar de modo:

| Modo del blanco | El soldado no apunta aún | Ya apunta (7) |
| --- | --- | --- |
| 1 | `IRAPORALIADO`, «disparar ya» = 0 | igual |
| 2 | igual, con «disparar ya» = 1 | nada: sigue apuntando |
| 3, 4 | `IRAPORALIADO`, «disparar ya» = 1 | **`ATACARALIADO`: dispara** |
| 5 | `ATACARALIADO_ATHOME` | igual |
| 0, o sin blanco | `MUEVETE`, a su sitio | igual |

A uno de los que estén en casa, cada 20 ticks, `ORDEN_PATROL_EXIT`.

**Lo que hace el cabo**, después:

```
si hay un vigilado a la vista (+0xb0):
    si puede detener:
        guarda el arma
        a menos de 30 de él: se para y, cada 10 ticks, DETENIDO_SETMODE {2, cabo}
        si no: va hacia él (directo si se vio hace menos de 3 ticks)
        fin
    si es NONSTOP: todos a modo 3 (ATAK)
ataca como si estuviera solo (§2.6)
```

Así que en una patrulla que detiene **los soldados rodean y apuntan mientras el cabo va a por el comando**, y con un blanco en modo 3 **dispara también el cabo**.

**El soldado en modo 6** (`FUN_00543660`):

```
si lo ha visto al menos 2 veces desde la orden (la orden cuenta como 1; perderlo de vista, 0):
    si «disparar ya»
       o está a menos de 150 de él
       o a menos de 5 de su punto de rodeo
       o el blanco y ese punto le quedan a 90° o más uno de otro:
        REPORT_ENEMIGOAPUNTADO y modo 7
    si no: sigue hacia el blanco
si no lo ve:
    va a su última posición
    a menos de 5: si ha visto una pisada suya, va a ella;
                  si no, se para, gira 9° por tick durante 40 ticks (una vuelta),
                  REPORT_ENEMIGOPERDIDO y modo 0
si no puede llegar: prueba la posición de quien lo vio; si tampoco, PERDIDO y modo 0
```

Con «disparar ya» no hay distancia mínima: **el que lo ve se para y dispara desde donde está**.

**En 7 y 8** (`FUN_00543ac0`): cada tick, `APUNTAR_AT` a la última posición; si deja de verlo (`ENEMIGO_PERDIDODEVISTA`), vuelve a 6, guarda el arma y corre hacia él.

**El arma** es `ClassAcDisparar` tal cual ([disparo.md §1.8](disparo.md#18-los-soldados-classacdisparar-obs)): saca el arma al apuntar, dispara quieto, y la recarga es `TIEMPORECARGA + rand() % 6`. Pistola y fusil quitan 30 si el tirador lo ve; la metralleta suelta su ráfaga y hiere con el polvo (30). `NSOLDIERSATTACK` limita a los soldados, no al cabo.

### 2.6 El cabo dispara (`FUN_0054ba70`; en 9 y en 0x11)

```
blanco = el hostil más cercano (+0xb4); si no hay, el vigilado a la vista (+0xb0)
sin ninguno: se para y guarda el arma
si lo ve él: le fija la vista, se para, APUNTAR_AT y DISPARAR_ON
si no lo ve él: guarda el arma y corre a su última posición
    a menos de 10: si lleva más de 2 ticks sin que nadie lo vea, borra el blanco; si no, se para
```

### 2.7 Perderlo y volver

Un blanco se borra (`FUN_005499d0`: sus soldados quedan libres y con marca de orden) cuando:

- el **cabo** llega a la última posición y hace más de 2 ticks que nadie lo ve;
- un **soldado** acaba de buscarlo y hace **4 ticks o más** que nadie lo ve (`FUN_0054f8c0`). Si otro lo ha visto hace menos, solo se libera a ese soldado; y si el blanco estaba en modo 2 y ya nadie le apunta, vuelve a 1 con otro `ALTO`;
- lo ven muerto.

Sin blancos, el siguiente estado en calma: **0 Formar** (hasta 81 ticks), luego 2, que con el punto de la ruta a más de 10 es **1**: va hasta él en formación y sigue la ruta. **La patrulla no busca más**: no hay escaneo tras perderlo. La búsqueda es la vuelta del soldado y la carrera hasta la última posición.

### 2.8 Voces y animaciones

Todas a volumen 0,75, por la vía de los ruidos (`FUN_005da680`).

| Código | WAV | Tipo | Quién | Cuándo |
| --- | --- | --- | --- | --- |
| `ALTO` | `ALTO` | 2 | el cabo | blanco nuevo, o en modo 2 sin nadie apuntando |
| `ATAK` | **`ALTO`** (el mismo fichero) | 2 | el cabo | un blanco pasa a modo 3 |
| `DETE` | `DETENIDO` | 2 | el cabo | detiene a uno |
| `VMUE` | `MUERTO` | 2 | quien ve el cuerpo | §3.1 |
| `ALRM` | `VOZALARM` | 3 | el cabo | §3.1 |
| `PASO` | `PASOS` | efecto | el cabo | andando con soldados, fuera de 9 |

`ALTO` lo dice **siempre el cabo**, aunque lo haya visto un soldado. No tienen `CARGAFUSI` ni «¿quién va?». Las animaciones son las de siempre: `ANDAR`, `CORRE` (por encima de 2,8), `DESENFUNDAR` y `DISPARAR`.

### 2.9 Ejemplos

**Patrulla norte de la 0000** (no detiene, 2 soldados, todos con metralleta). El cabo, en (267, 211); un comando quieto en (400, 211), sin obstáculos y visto por el cabo.

- Al verlo: blanco en modo 1 y `ALTO`. En su siguiente tick: estado 9; k = ⌊2/1⌋ = 2; la dirección del blanco al cabo es 180°, así que los rodeos son de 135° y 225°: (−141,4, 141,4) y (−141,4, −141,4), es decir, los puntos (258,6, 352,4) y (258,6, 69,6). Sale `IRAPORALIADO` con «disparar ya» = 0; en el mismo tick, `ATAK` y modo 3, y **el cabo ya apunta y dispara**.
- Un tick del cabo después: `IRAPORALIADO` con «disparar ya» = 1. Cada soldado que lo vea se para donde esté, avisa y, con la orden siguiente, dispara. Disparan **los tres**.
- El comando se va detrás de una casa: los soldados corren a 4 por tick y el cabo a 3 hacia el último punto. Si no aparece, el cabo llega a menos de 10 y lo borra; o un soldado llega, da una vuelta de 40 ticks y lo borra. Forman, vuelven al punto de la ruta que tenían pendiente y siguen.

**Patrulla este de la 0001** (detiene, 3 soldados).

- Un comando: k = 3, rodeos a −45°, 0° y +45°. Dos comandos: k = ⌊3/2⌋ = 1, rodeo a 0°; atacan los tres: uno a cada uno y el tercero, al primero.
- Un comando **quieto** a la vista: `ALTO`; los soldados se acercan hasta menos de 150 y apuntan sin disparar; el cabo llega a menos de 30 y lo detiene.
- El comando **anda** a la vista: tolerancia 1 por tick; en el tick 100, `ATAK`. Anda 50 ticks y se esconde: `ATAK` a los 10 ticks de no verlo (50 + 5·10). Se esconde nada más verlo: a los 20.

## 3. Cuerpos y bajas

### 3.1 Ver un cuerpo (`FUN_005509c0`)

Solo cuentan los alemanes muertos (bando 1 con `FL_MUERTO`), los vea el cabo o un soldado, y **solo el primero en toda la partida** (`+0x48`, que nunca vuelve a 0):

```
si +0x48 es 0:
    si el estado es menor que 6: estado 6, hacia el cuerpo, toda la patrulla en formación
    si el cuerpo ya es visible como tal (flags & 0x60, muerto del todo):
        +0x48 = 1; quien lo ha visto dice VMUE («¡un muerto!»)
```

Al llegar (a menos de 10; también si no puede llegar), **7**: el cabo da una vuelta de 80 ticks. En el **siguiente cambio de estado** tras el `VMUE` el cabo dice `ALRM` («¡alarma!») y `+0x48` = 2: suena **al llegar al cuerpo, no al acabar de mirar**. Luego 0, 1 y la ruta.

Si lo ve en el estado 7 u otro mayor, no va: dice `VMUE`, y `ALRM` en el cambio siguiente. En conflicto pasa lo mismo.

El `ALRM` es un ruido de tipo 3 (pánico): qué despierta es de la alarma (SOL-03).

### 3.2 Herido o muerto un soldado

`REPORT_PATROLHERIDO` (cada impacto, también el que mata) y `REPORT_PATROLMUERTO` (`FUN_005511a0`) hacen lo mismo:

- **con blancos: todos a modo 3** (`ATAK`), **los presos también**, que quedan libres antes (`FUN_0054e4d0`);
- **sin blancos: estado 7**, sea cual sea el que tenía. La patrulla se para donde está y el cabo da una vuelta mirando. Es `LOOKBACK`, que vale siempre 1. Si ya estaba en 7, el contador no vuelve a empezar.

El muerto (`FUN_0054aa40` → `FUN_005497b0`): sale de la lista, **los de detrás avanzan un puesto**, todos reciben sitio nuevo y las bajas (`+0x98`) suben 1. La formación se rehace con la regla de siempre: columnas = mín(`NCOLUMNS`, los que quedan).

**Al cabo herido no le pasa nada**: `AcpSargento` no atiende `MSGA_IMPACTO`. Solo reacciona si alguien ve al que dispara. También es invencible (`MSG_SET_INVENCIBLE`) mientras le quedan soldados y están todos dentro de casa.

### 3.3 Muere el cabo

1. Al morir (`MSGA_ARGG`, `FUN_0054e390`) queda inactivo y se apunta en una cola (`mundo+0x14a8`).
2. **Al final del mismo tick** (`FUN_0059b110`, después de las acciones y de `MSG_DESTRUIR`) recibe `MSG_SPECIALRUN` y elige sucesor (`FUN_0054c130`): **el soldado con más energía (`bicho+0x1f0`) de los que no están en casa; a igualdad, el primero de la formación**. Si todos están en casa, el primero, si puede salir.
3. El elegido sale de la lista como en §3.2 (las **bajas suben 1**) y recibe las acciones del muerto (`FUN_005eef40`, «transmigrar»):

| Pasa al nuevo | Se queda en cada cuerpo |
| --- | --- |
| `AcpSargento`, con sus blancos, estado y contadores; `acPatrulla`, con su ruta y su punto; `AcVigilar`, `AcUsaHabitaculo`, `AcBuscador`, `AcpAndar` | `AcDisparar`, `AcPisar`, `AcMuerte` |

El nuevo cabo **conserva su cuerpo, su arma y su energía**, y deja de ser soldado. Los demás cambian de cabo (`ORDEN_SETSARGENT`, `FUN_005472f0`) y reciben sitio nuevo; los detenidos cambian de dueño, pero nadie les repite la orden de seguir: **el preso se queda parado** donde esté ([detencion.md §6.2](detencion.md#62-le-pasa-algo-a-la-patrulla)).

4. Baja el arma, y **el estado no cambia**: si patrullaba, sigue la ruta hacia el mismo punto desde donde esté el nuevo cabo; si estaba en conflicto, sigue con los mismos blancos y modos. **La muerte del cabo, por sí sola, no la hace mirar alrededor**: es su cuerpo, si alguien lo ve (§3.1), lo que la lleva a 6 y 7.

Sin nadie a quien pasárselo, borra los blancos y avisa a la intendencia de que la patrulla ha desaparecido.

### 3.4 El último

Un cabo solo sigue siendo un cabo:

- **si ve a un comando**: `ALTO` y `ATAK` a la vez, y estado 0x11: dispara. Nunca detiene;
- **en calma**, en cuanto pasa por «siguiente en calma» (al acabar la vuelta de 80 ticks por la última baja):
  1. **refuerzos** (`FUN_0054a650`), si `HOME` existe y le quedan soldados (`NUMREGENSOLDIERS`): estado 0x10, va a la casa y saca uno por baja, hasta que se le acaben (`FUN_0046b4c0`). Con cada uno, las bajas bajan 1;
  2. si no, el **punto de salida** (`.EXITPOINTS`, `FUN_00549f40`): el más cercano de los que tienen línea recta libre y, si ninguno, el más cercano al que llega el buscador. Estado 0xf, y al llegar **desaparece del mapa** (`FUN_00547670`);
  3. si no, 0 y 2: sigue la ruta él solo.

Con soldados, los refuerzos se piden sin blancos y con **menos soldados que bajas**. Un sucesor que se queda solo por la muerte del cabo no pasa por ahí hasta que algo lo saque de la ruta.

### 3.5 Ejemplos

- **0000 `PATR_NORTE`, muere un soldado sin que nadie vea al comando**: bajas 1, soldados 1; estado 7, 80 ticks girando 4,5° (360°); 0, 2 y la ruta, con el otro detrás del cabo, en una columna. Si durante la vuelta ven el cuerpo: `VMUE` entonces y `ALRM` al acabar.
- **Muere también el segundo**: otra vuelta, y al acabar, soldados 0. `HOME` no existe, así que no hay refuerzos; con `.EXITPOINTS` en (275, −45), (−27, 3111), (1121, 3855), (1489, 1688) y (1462, 26), el cabo se va por el más cercano con línea libre y desaparece.
- **Muere el cabo**, los soldados con la misma energía: el nuevo es el soldado 0 (`PATR_NORTE_0002`, o el que tenga ese puesto después de reunirse, que los reordena), bajas 1, soldados 1. Sigue hacia el punto que tocaba. Con el soldado 0 a 60 de energía y el 1 a 100, el nuevo es el 1.
- **0001 `PATR_NORTE` y `PATR_ESTE`**: `CARCEL_EXT` no trae `NUMREGENSOLDIERS` (0 sin ella): tampoco tienen refuerzos. `PATR_BUNKER` tiene 6 en `BUNKER`: con 4 soldados, los pide al caer el tercero (1 < 3).

## 4. En el port

**Hecho:** las patrullas que no detienen ven a un comando, gritan, le disparan, lo persiguen, lo pierden, vuelven a formar y retoman la ruta; van al primer cuerpo que ven, miran alrededor cuando hieren o matan a uno de los suyos, y el cabo que se queda solo sale del mapa. En todas, un soldado releva al cabo muerto. **Por hacer:** las que detienen (no reaccionan a nada), los refuerzos, las pisadas, los ruidos y la alarma.

### 4.1 Las piezas

- [squad.ts](../../src/sim/squad.ts): la marcha, y la memoria del cabo y de cada soldado. `SQUAD_STATE` (0, 1, 2, 6, 7, 9, `0xf` y `0x11`) y `SOLDIER_MODE` (0, 5, 6, 7 y 8) llevan los números del original.
- [walkOrder.ts](../../src/sim/walkOrder.ts): `AcpAndar`, cómo van el cabo y los soldados fuera de la ruta (§1.6). El cabo atiende sus noticias en `heed` (squadBrain.ts).
- [squadBrain.ts](../../src/sim/squadBrain.ts): el conflicto, los cuerpos y las bajas, puro. `stepSquad` corre en `see` ([seeing.ts](../../src/sim/world/soldiers/seeing.ts)) después de la vista y de los cerebros, y antes de las armas: lo que ha visto cada soldado, lo que ve el cabo, el tick del cabo y el de los soldados. Los mensajes son llamadas. Lo que pide al mundo es `SquadHost` ([patrols.ts](../../src/sim/world/soldiers/patrols.ts)); su `sound` dice las voces: `ALTO`, `ATAK`, `VMUE` y `ALRM`.
- **Las bajas llegan del mundo**, fuera de ese tick, por tres funciones de patrols.ts: `memberHurt`, desde el impacto (`soldierHurt`, §3.2); `memberDies`, desde `die`, un tick después (`soldierDied`: sale de la formación), y `replaceCorporals`, al final del tick (`succeed`, §3.3).
- **Quién es el cabo** está en su memoria (`CorporalMemory.corporal`, y `Squad.corporal`), no es siempre `members[0]`. La memoria del cabo es una para toda la patrulla y no se mueve al relevarlo: la guarda siempre el comportamiento del primer miembro. El vigía del muerto sí pasa a su sucesor (`Unit.watch`).
- **El que se va del mapa** queda en `World.units` con `Unit.gone`: no actúa, no ve ni lo ven, no choca y no se puede tocar. Lo que ya iba a por él sí le llega: un tiro ya apuntado lo hiere, y un cuchillo que lo perseguía lo mata y cuenta como baja (probable también en el original, `FUN_0041f570`; sin comprobar).
- **La condición de las que detienen** está en un solo sitio, `arrests` (squadBrain.ts): sin `NONSTOP` y con cárcel. Con ella, `stepSquad` solo atiende al cabo que ha llegado a su punto en el estado 1.
- Los datos, en `formation.combat` de `entities.json` ([entidades.md](../formatos/entidades.md)). `jail` ya viene resuelta: `null` si ningún elemento se llama así (la comparación es exacta, `FUN_004665a0`). El arma de cada uno, `entityGun`.
- La memoria se guarda entera en la partida ([guardado.md](guardado.md)).

### 4.2 Detalles leídos al programarlo (observado)

- `MSGA_ORDEN_KILL_HOSTAGES` dice `ATAK` **una vez por blanco**, y cambia el modo **después** de repartir las órdenes del tick: por eso la primera orden lleva «disparar ya» = 0 aunque el blanco ya esté en modo 3 al acabar el tick.
- El blanco que persigue el cabo: va **recto** si se vio hace 2 ticks o menos; si no, con el buscador. En `0x11`, `ANDAR_CRISIS` no hace nada (`FUN_0054e650`): un cabo solo que no puede llegar al último punto **se queda en conflicto** hasta que vuelva a ver a alguien.
- El soldado va recto mientras no ha perdido la vista de su blanco (veces visto ≥ 1), y con el buscador después. `IRAPORALIADO` a uno que ya está en 6 cambia la orden, pero ni las veces visto ni la vuelta empiezan otra vez (`FUN_00543ef0`).
- De 7 u 8 vuelve a 6 con las veces visto otra vez en 1: corre recto 4 ticks más y luego busca.
- **Al reunirse, cada 10 ticks**, `FUN_00550c80` da cada sitio, por orden, al soldado más cercano de los que quedan (a igualdad, el primero), y marca a todos. Al volver de un conflicto, también en el mismo tick en que empieza a formar.

De los cuerpos y las bajas:

- **Un alemán ya cuenta como cuerpo al empezar a caer**: `FUN_005129d0` le pone `0x1000` y `0x40` en el mismo tick que `MSGA_ARGG`. El `VMUE` va con el estado 6.
- `HERIDO` llega **en el momento del impacto**, y `MUERTO` con `MSGA_ARGG`, el tick siguiente. Si el soldado muere de un impacto, el primero ya pone el estado 7. El cabo atiende hasta su propio `MSGA_ARGG`; muerto, solo quita de la lista a los que mueran.
- Los 80 ticks de la vuelta son 360° justos: el contador sube antes de girar. Al acabar (7 → 0) no reparte los sitios en ese tick, a diferencia de la vuelta de un conflicto. En 7, los soldados reciben los sitios de la marcha.
- En 6, tanto si llega como si no encuentra camino (`ANDAR_CRISIS`), pasa a 7. En `0xf`, si no encuentra camino, pide otra vez «siguiente en calma» (`0x54e887`): si a alguna salida se llega aún, el estado es el mismo, `0xf`, y `FUN_00547c10` no manda nada, así que **`AcpAndar` sigue intentando la misma salida** (cambia el destino guardado, `+0xbc`, pero no la orden); solo sin ninguna vuelve a 0.
- **Los `.EXITPOINTS` están todos justo fuera de la imagen del mapa.** `FUN_00547670` saca al cabo de las listas de lo que actúa, choca, se ve y se selecciona, pero no apaga su dibujo.
- **La marca de «atacando» del sucesor** (`0x400`) no la baja nadie al relevar (`FUN_005eef40`; `FUN_00547990(0)` no hace nada si el cabo no tiene el arma fuera): la conserva como estaba hasta que, ya de cabo, saca y guarda el arma. Los demás siguen disparando, y la pierden como siempre, un cambio de modo tarde.

La marcha en calma sale de esas mismas reglas (squad.ts). Al empezar, los soldados pasan por el cabo para ponerse detrás y lo empujan; en la 0000 y la 0001 siempre lo alejan más de 10 de su primer punto, así que todas las patrullas pasan por el estado 1 antes de seguir la ruta.

### 4.3 Lo nuestro y lo que no está

- La **máscara** del que ataca (sin `0x400`, §1.4) y el elemento que se la salta (`vista+0x54`) no están: nada distingue aún el resultado, porque ver a un alemán atacando no hace nada en las patrullas (SOL-04.5), salvo la referencia, que se ve igual.
- **El siguiente estado en calma** (`calmDown`) es `0xf` si el cabo está solo y hay salida, y si no, 0. Antes van los refuerzos (SOL-08; los datos, `combat.home`, ya están) y los presos, a la cárcel (SOL-07.2). Mientras no haya refuerzos, un cabo solo con casa se iría del mapa en vez de ir a por ellos: en la 0000 no pasa, y las de la 0001 están cortadas.
- **Las que detienen** cierran filas y relevan al cabo, porque es la marcha, pero ni un cuerpo ni una baja las para (`arrests`).
- **Los presos** se atienden ya ([detencion.md §9](detencion.md#9-en-el-port)), aunque nadie detiene todavía. Falta llevarlos a la cárcel (`calmDown`, SOL-07.2).
- **El sucesor si todos están en casa** y la invencibilidad del cabo entonces son de SOL-08: hasta entonces, un soldado nunca está en casa.
- Los **blancos en vehículos** (modo 4) **y en casas** (modo 5), el aviso al chocar con un comando y `PASO` son de SOL-04.7: hoy, un comando que se mete en una casa o en el camión es uno que se pierde de vista.
- La **tolerancia** está en los datos, pero no se usa: en una patrulla que no detiene, un blanco no pasa ni un tick vigilado.
- Los gritos del cabo son también ruidos y se oyen ([ruidos-eventos.md](ruidos-eventos.md)); las patrullas no oyen nada aún (SOL-04.5).
- **Una patrulla se puede quedar atascada**, como en el original: contra `BARRIL5` de la 0000, al volver a su ruta por ese lado; el cabo solo, si el último sitio donde vio a un comando ha quedado bajo un camión sin nadie dentro (con comandos dentro el original lo ataca, y aquí también se atasca hasta SOL-04.7), y uno que va recto entre un tronco y una pared. De lo demás salen, por el buscador o dando la vuelta a la ruta: [obstaculos-choq.md](obstaculos-choq.md#los-atascos-que-quedan).

### 4.4 Lo que falta por entregas

| Pieza | Para qué |
| --- | --- |
| `+0xc8` en la memoria (el destino ya está: `CorporalMemory.destination`) | los ruidos y «alemán atacando» |
| `NUMREGENSOLDIERS` de la casa y el estado `0x10`, en `calmDown` | los refuerzos (SOL-08) |
| `PASOS.WAV` (`PASO`), ya convertido, en `PENDING_EFFECTS` | los sonidos |

### 4.5 Las que detienen (las cuatro de la 0001)

**Decidido por el usuario:** harán lo mismo que en el original, sin ninguna regla provisional. Su conflicto da por hecho que el cabo va a por el comando y lo detiene, así que **hasta que el cabo detenga (SOL-04.2) y haya cárcel (SOL-07.2) siguen como están: no reaccionan a nada** (`arrests`). Su marcha sí es la de todas. En la 0000 ninguna detiene.

## 5. Abierto

- **Pisadas (entrega 3).** `FUN_0054a7c0`, con `SIGUEHUELLAS`: desde los estados 0 a 2 pasa a 3; en 3, solo sigue pisadas del mismo dueño y de número igual o mayor; en los demás queda pendiente (`+0xd4`). Falta contrastarlo con la tabla de pisadas del vigía.
- **Sonidos y señuelo (entrega 4).** `FUN_0054eb00`: con blancos y sin apuntar, se gira hacia el ruido; sin ellos va (estado 6) si el ruido cae en su `.ZONE` o no tiene, y si no, explora donde está (7). Al tercer `DCOY` va a destruir el señuelo (4). Compara con `QUIE` y el código de «¿quién va?» es `QIEN`: ese grito no lo reconoce (errata del original). Sin leer con detalle qué hace con cada código.
- **Casa, refuerzos y alarma (entrega 5).** `FUN_0054e3d0`, `FUN_0054a610`, `FUN_0054a3f0`, `FUN_0054e0b0` y `FUN_00547230`; qué hace `REGENERATEPATROL` y los eventos.
- Qué es `bicho+0x224` (110 en el cabo y 80 en los soldados; el sucesor copia el del cabo).
- El orden exacto entre el cabo y sus soldados dentro de un tick depende de la lista de ejecución; en los ejemplos, el tick de la orden puede ir uno antes o después.

## 6. Direcciones

| Qué | Dirección |
| --- | --- |
| Lector de `.PATRULLAS` / pasarlo al sargento / elemento por nombre / clave repetida | `FUN_005bec90` / `FUN_0054c430` / `FUN_004665a0` / `FUN_005af3e0` |
| `AcpSargento`: tick / mensajes / cambio de estado / nombres de los estados | `FUN_00552740` / `FUN_005511a0` / `FUN_00547c10` / `FUN_00546270` |
| Principio del tick / repaso de blancos / validar un blanco / siguiente en calma / llegadas | `FUN_00550eb0` / `FUN_005506d0` / `FUN_00550290` / `FUN_0054b6e0` / `FUN_0054e650` |
| Lo que ve uno / un comando / tolerancia / cambiar el modo / borrar un blanco | `FUN_005509c0` / `FUN_0054f140` / `FUN_0054cae0` / `FUN_0054c720` / `FUN_005499d0` |
| Conflicto / reparto / orden a un soldado / atacar él / todos a modo 3 | `FUN_0054d900` / `FUN_005467c0` / `FUN_00546600` / `FUN_0054ba70` / `FUN_0054e4d0` |
| Apuntado / perdido / en casa / preso / fin de la detención / demasiado lejos | `FUN_0054fd10` / `FUN_0054f8c0` / `FUN_0054fe00` / `FUN_0054ac30` / `FUN_0054ffa0` / `FUN_0054fb60` |
| Reunirse / explorar / mirar / señuelo / casa / cárcel | `FUN_00550f60` / `FUN_0054d1b0` / `FUN_0054d370` / `FUN_0054d5d0` / `FUN_0054e0b0`, `FUN_00547230` / `FUN_0054d890`, `FUN_0054a2c0` |
| Ir a un punto: el registro / la orden | `FUN_00545580` / `FUN_0054a320` |
| Baja: contarla / sacarlo de la lista / registrar uno | `FUN_0054aa40` / `FUN_005497b0` / `FUN_005495f0` |
| Muere el cabo / cola del final del tick / sucesor / pasar las acciones / `MSGA_TRANSMIGRATE` | `FUN_0054e390` / `FUN_0059b110` (desde `0x59bc98`) / `FUN_0054c130` / `FUN_005eef40` / `FUN_005472f0` |
| Refuerzos: pedirlos / crearlos; punto de salida / desaparecer | `FUN_0054a650` / `FUN_0046b4c0`, `FUN_0046b170`; `FUN_00549f40` / `FUN_00547670` |
| `AcpPatrullero`: tick / mensajes / cambio de modo / nombres | `FUN_00545450` / `FUN_005445c0` / `FUN_00542a80` / `FUN_00542630` |
| Lo que ve / ir a por él / ¿a tiro? / apuntar y atacar / llegadas | `FUN_005421a0` / `FUN_00543660` / `FUN_00541dd0` / `FUN_00543ac0` / `FUN_005440a0` |
| `AcpAndar`: tick / mensajes / recto / con buscador | `FUN_005419b0` / `FUN_00540ed0` / `FUN_005409b0` / `FUN_0053f250` |
