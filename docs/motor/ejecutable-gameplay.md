# Gameplay en el ejecutable: bucle, ticks y movimiento

Primer paso del movimiento del boina verde: qué hace `Commandos.exe` con el tiempo, la velocidad y el paso por el SEC. Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce de lo observado o de los datos y falta comprobarlo.

Nota sobre el binario: está enlazado de forma incremental. Casi todas las llamadas pasan por un *thunk* `E9 rel32` (`thunk_FUN_…` en Ghidra) y las vtables apuntan a esos thunks. Las direcciones de este documento son las de la función real.

## Resumen

| Qué | Valor | |
| --- | --- | --- |
| Paso de simulación | 1 tick por frame | observado |
| Duración mínima del frame | 50 ms (máx. 20 ticks/s), sin recuperar ticks perdidos | observado |
| Unidad de velocidad | unidades de mundo por tick | observado |
| Andar | 2,5 u/tick (50 u/s a 20 ticks/s) | observado |
| Correr (`COMANDO`) | 6,0 u/tick (120 u/s) | observado |
| Arrastrarse | 2,5 u/tick (la de andar) | inferido |
| Agua (tipos 1 y 3) | velocidad × 0,5 | observado |
| Animación de desplazamiento | el frame avanza con la distancia andada: `a` = unidades por ciclo | observado |
| Animación estática | el tiempo avanza 1,0 por llamada (una por tick, inferido): `b` = ticks por ciclo | observado / inferido |

Cómo se usa en el port: [simulacion.md](simulacion.md) y [navegacion.md](navegacion.md).

## 1. Bucle principal y tick

### Observado

- **Bucle** (`FUN_0063ca40`): `do {} while (!motor->vtbl[5](!pausa))`. El método 5 de `ClassEngineJuego` (`FUN_0059bf40`) es el frame: una máquina de estados sobre `motor+0x108`; el estado 0 es la partida (`FUN_0059bad0`).
- **Frame de partida** (`FUN_0059bad0`), en este orden:
  1. `motor[0xd]++` (contador de frames, siempre).
  2. Si no hay pausa (`global+0x114 == 0`): `global+0x118++` y `motor[0x18]++` (**contador de ticks**), y se ejecuta la simulación: vtbl `+0xc`, vtbl `+0x18`, `FUN_00629a50`, varios gestores opcionales, `FUN_0062e520`, vtbl `+0x1c`.
  3. vtbl `+0x10` se ejecuta **siempre**, también en pausa. Que sea el render es inferido: es lo único que queda fuera de la condición de pausa, y el limitador cuelga del "presentar" del dispositivo de render.
  4. "Avanzar N ticks" en pausa: si `motor[0x46] != 0` y `motor[0x45] > 0`, quita la pausa, resta 1 y la vuelve a poner al llegar a 0.
- **El orden dentro del tick** (obs.): el método 5 llama al frame (`FUN_0059bad0`) y después a `FUN_00619630`. En el frame, primero **la física** (`ClassEngineJuego` método 3, `FUN_005926a0` → `FUN_004406a0`: mover a todos y luego los contactos, [obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)) y después **las acciones** (método 6, `FUN_005977f0`), que recorren la lista activa de ejecución (`mundo+0x1e8`, sus datos en `+0x1f8`). `FUN_00619630` pasa a la lista activa lo que entró durante el frame.
- **Lo que nace durante el frame** (obs.): `FUN_006195e0` lo mete en una lista **aparte** (`mundo+0x200`; reaprovecha un hueco si su `+0x214` dice que los hay), así que lo que nace en las acciones de un tick no actúa hasta el siguiente. La lista de la física (`FUN_00619830`, `mundo+0x218`) lo toma en el acto. `MSG_DESTRUIR` va encolado (`FUN_00616450` → `FUN_00615ef0`); la cola se vacía al final del tick (obs.: `FUN_006164c0`, llamada en `0x59bc82`, después de las acciones). Es lo que fija la vida del polvo de un tiro ([disparo.md §1.10](disparo.md#110-la-metralleta-del-comando-metralleta)).
- **Limitador de frame** (`FUN_00647540`, método 32 de `ClassWinDisplayDev`, `ret 4`): mide con `QueryPerformanceCounter` / la frecuencia guardada en `+0x60` el tiempo desde el frame anterior. Si es menor que **0,05 s** (constante double en `0x6e1a40`), hace `Sleep(round((0,05 − t)·1000))`. En otro modo (flag 2 del dispositivo) espera activa con `FUN_0063db40` hasta los 0,05 s. Con el flag 4 no limita. Guarda los fps medidos en `+0x70`.
- Lo llama el "presentar" de `ClassRenderDevice2d` (método 4, `FUN_006371b0`) con `display->vtbl[0x80](-1)`, a través del dispositivo global `[0x7b72e4]`.
- **Temporizadores importados:** `QueryPerformanceCounter` (limitador y perfiles en `0x49xxxx`), `Sleep`, `GetTickCount` (4 usos fuera del bucle) y `timeGetTime` (solo en el constructor de `ClassDxWin`, `FUN_006409e0`). **No se importa `timeBeginPeriod`.**

### Inferido

- **No hay paso fijo con acumulador:** un frame = un tick de simulación + un render, y el frame dura como mínimo 50 ms. A 20 fps el juego va a su velocidad nominal; si un frame tarda más, el juego entero se ralentiza.
- **20 ticks/s es un máximo.** Sin `timeBeginPeriod`, `Sleep` puede redondear hacia arriba a la resolución del temporizador del sistema (15,6 ms por defecto), lo que alargaría algunos frames. Por eso la medición de la fase 2 mide también los ticks reales por segundo.
- `PAR_TICKS 3100` del MIS (0x6e0860, leído en `FUN_004696e0`) está en la misma unidad: 3100 ticks = 155 s. Obs.: se compara con los ticks jugados de la misión, `ClassIntendencia+0x968` ([mision.md §6](mision.md#6-la-puntuación-obs)).

## 2. Clases de comportamiento (vtables)

Direcciones de la vtable (RTTI `…::vftable`) y número de métodos. La IA de los soldados, en sus documentos.

| Clase | vtable | Métodos | Notas |
| --- | --- | --- | --- |
| `ClassEngine` / `ClassEngineJuego` | `0x6fcac0` / `0x6f3828` | 11 | método 5: frame |
| `ClassPrograma` / `ClassProgramaJuego` | `0x6fd604` / `0x6f3988` | 3 | método 1 (`0x59ca90`): línea de comandos (`-WARP`, `-MPATH`) y arranque |
| `ClassBicho` / `ClassBichoAliado` | `0x6f0ec4` / `0x6f18ec` | 27 | método 8 (`0x55c0a0`): avanza la animación 1 tick; método 21 (`0x55cf80`): depuración |
| `ISimBicho` → `SimBichoBase` → `SimBichoTerrestreBase` → `SimPeaton` | `0x6ddcac`, `0x6ddd54`, `0x6dde0c`, `0x6dffdc` | 24 / 28 | física del peatón; método 17 de `SimPeaton` (`0x461de0`): paso entre sectores |
| `ISimInercias` | `0x6ddd24` | 2 | |
| `ClassOrgano` → `OrganoMotor` | `0x6f5eb0`, `0x6df4ac` | 9 / 36 | método 26 (`0x45a320`): depuración del motor |
| `MotorAndante` | `0x6de47c` | 36 | velocidad en `+0x8c` |
| `MotorAliado` | `0x6de0a4` | 36 | velocidad en `+0xb4`; método 17 (`0x441300`): fijar velocidad |
| `MotorPasivo` | `0x6deabc` | 36 | |
| `ClassAccion` | `0x6f000c` | 10 | base de las acciones |
| `ClassAcUsuario` → `ClassAcUsuarioGoto`, `ClassAU*` | `0x6dbfe4`, `0x6dc064`, … | 20 / 27 | métodos 23–26 de "ir a" comunes a todas las `ClassAU*` |
| `ClassAcpAndar` | `0x6f0064` | 10 | andar de los alemanes |
| `ParachoquesPeaton` | `0x6dff98` | 7 | colisiones del peatón |
| `SeekToPoint`, `SeekToNextSec`, `SeekBackToPath` | `0x6e260c`, `0x6e2670`, `0x6e2658` | 4 | |
| `GridSeek`, `GridSeekAroundObstacles` | `0x6e268c`, `0x6e26a4` | 4 | |
| `BuscadorPuntoAPunto`, `BuscadorAuxiliar`, `BuscadorRegresoACamino` | `0x6e26e0`, `0x6e25f8`, `0x6e26cc` | 3 | |
| `ClassAcBap` → `ClassAcBap2` → `ClassAcBanpe2` | `0x6eac0c`, `0x6eb51c`, `0x6eab5c` | | el cerebro de los soldados: estados, eventos y alerta ([soldados.md](soldados.md#en-alerta-observado)) |
| `ClassAcVigilar` / `ClassVista01` | `0x6efeec` / `0x6f5c84` | | el vigía y la vista: qué ve cada soldado ([vision.md](vision.md#la-detección-observado)) |
| `ClassAcDisparar` | `0x6ecf5c` | | el arma de los soldados ([disparo.md §1.8](disparo.md#18-los-soldados-classacdisparar-obs)) |
| `ClassAcDejarRastro` / `ClassAcPisada` | `0x6ecd08` / `0x6ee6f0` | | el rastro lógico de los comandos ([pisadas.md §6](pisadas.md#6-rastro-lógico-acdejarrastro-y-acpisada)) |

**Órganos del bicho (observado):** cinco punteros en `bicho+0x1f8…+0x208`; el motor es `+0x208`.

**Árbitro de acciones.** No se ha localizado el que elige la acción de mayor `CARISMA`. Sí se ve el arbitraje en cada órgano (observado en `FUN_0041cf70` y `FUN_0041e1c0`): una acción solo manda al motor si su prioridad (`acción+0x20`) es mayor o igual que la del que lo controla (`motor+0x54`), y entonces se apunta como dueña. Que `acción+0x20` sea el `CARISMA` es inferido.

## 3. Velocidad de desplazamiento

### Qué son `a` y `b` del ANM

La spec llama `b` al 33 de `ANDAR`. En el ANM es el **tercer** número: `SEQUENCE "ANDAR",8,33,0` → `a` = 33, `b` = 0. El juego guarda `a` en `+0x74` y `b` en `+0x70` de la secuencia (observado en `0x555520`–`0x55553b`, `FUN_005554d0`), y por instancia en `{secuencia, nFrames, b, a}` (`FUN_00554190`; `nFrames` es `secuencia+0x68`).

- **`a` = distancia (unidades de mundo) que recorre un ciclo completo de la animación.** Observado en `FUN_00553b00`: el frame `i` corresponde a la distancia `(i + 0,5)·a/nFrames`.
- **`b` = duración del ciclo en ticks.** Igual con el tiempo (`FUN_00553b90`), y el tiempo avanza 1 por tick (ver [§4](#4-cadencia-de-animación)).

**`a` no es la velocidad del personaje**: solo sincroniza los pies con el suelo.

### Velocidad del comando (observado)

1. **Al empezar a andar** (`FUN_0041cf70`, acción "ir a"):
   ```
   vel = corre ? bicho[+0x324] : 2.5            // 2.5 = float en 0x6dc054
   if (corre && (bicho.flags & 0x1000000)) vel -= 1.0
   motor->setVel(vel)                            // MotorAliado método 17
   ```
   Al terminar la acción (`FUN_0041e1c0`), el motor se para y vuelve a 2,5.
2. **`bicho+0x324`, velocidad de correr**, sale de una tabla por personaje en `0x76bd70` (`FUN_005ab7e0`; registros de 16 bytes `{nombre, energía, velocidad, …}`), que se busca por el **nombre del bicho** (`bicho+0x14`, el `.TOKEN`), no por su ANM: el conductor es `CONDUC` y se dibuja con `MECANIC`. Por defecto 5,0 (`0x6de5f0`, `FUN_005603d0`). La energía va a `+0x1f0` y `+0x1f4` ([comandos.md](comandos.md)).

   | Personaje | Energía | Correr (u/tick) |
   | --- | --- | --- |
   | `COMANDO` | 200 | **6,0** |
   | `FRANCOT` | 100 | 5,0 |
   | `LANCHERO` | 160 | 5,0 |
   | `ARTIFIC` | 130 | 5,0 |
   | `CONDUC` | 130 | 6,0 |
   | `ESPIA` | 160 | 5,0 |
   | `PILOTO` | 100 | 5,0 |
   | `PRESO` | 100 | 5,0 |

3. **El flag de correr se anula si está agachado.** En `FUN_0041e7d0` (ir a), `acción+0x3c` (correr) solo se copia si `bicho.flags & 0x10000` (`FL_AGACHADO`) es 0. La secuencia es `ARRASTRARSE` si está agachado; si no, `CORRE` o `ANDAR`.
4. **`MotorAliado`**: velocidad por defecto 2,5 al crearse (`0x445926`), o la clave `STDVEL` de su bloque en el MIS/MAC (`FUN_00441a40`). En MAPA0000 el comando lleva `MotorAliado [ ]`, así que 2,5. En la práctica la acción "ir a" la sobrescribe (punto 1).
5. **Cada tick** (`FUN_00442a60`):
   - `v = motor+0x58` (velocidad deseada, la de `setVel`).
   - Si quedan menos de 4 ticks (`d² < 16·v²`), reparte la distancia que queda en pasos iguales: `v = d / ⌈d/v⌉`.
   - **En agua (tipo de sector 1 o 3)**, `v × 0,5` y el giro × 0,5.
   - Manda al `SimPeaton` el desplazamiento del tick (`FUN_00461220` → `FUN_004354e0`, que lo acumula en `sim+0x8c → +0x2c…+0x38` como `dx, dy, dz, dÁngulo`). El simulador lo aplica en su paso.

### Inferido

- **Arrastrarse va a 2,5 u/tick**, como andar: no se ha encontrado ningún otro `setVel` ni ninguna lectura de `FL_AGACHADO` en el motor (`0x441000`–`0x446a00`, `0x45a000`–`0x45c000`) ni en el simulador (`0x434000`–`0x437000`, `0x460000`–`0x462100`). La medición de la fase 2 lo confirmará o no.
- El flag `0x1000000` del bicho (correr 1 u/tick más lento) no aparece en la lista de flags de depuración (`FUN_0055cf80`, que llega a `0x200000`). Significado abierto.

### En pantalla (a 20 ticks/s)

| Modo | u/tick | u/s | px/s en horizontal | px/s en vertical (× cos 50°) |
| --- | --- | --- | --- | --- |
| Andar | 2,5 | 50 | 50 | 32,1 |
| Correr | 6,0 | 120 | 120 | 77,1 |
| Arrastrarse | 2,5 | 50 | 50 | 32,1 |

## 4. Cadencia de animación

### Observado

- **Avance** (`FUN_005546b0(dDist, dTiempo)`): `pos_a += dDist`, `pos_b += dTiempo`. Al terminar una secuencia sin bucle, salta a `HASTA` (`+0x46`) o a `DESDE` (`+0x25`) de la `CHAINSEQUENCE`.
- **Frame** (`FUN_00553570`): en bucle, `pos = fmod(pos, a)` (si queda negativa, `+a`), y `frame = trunc(pos / a · nFrames)`. Igual con `b` y el tiempo.
- **Tiempo:** el método 8 de `ClassBicho` y `CAnimacionSonora` (`FUN_0055c0a0`) llama a `avanzar(0, 1.0)`. Los efectos (`FUN_005ed110`) también avanzan 1,0 por llamada.
- **Distancia** (`FUN_00582d50`, gráfico del bicho, animación en `+0x60`): proyecta el desplazamiento desde la llamada anterior sobre la dirección a la que mira, `dDist = cos(áng)·dx + sin(áng)·dy` (ángulo en grados × 0,017453292), y llama a `avanzar(dDist, gráfico[0])`. `gráfico[0]` pasa a 0 cuando la secuencia en bucle no tiene `b`. En un sector de tipo 4 (cinta) resta antes el arrastre de la cinta, para que no anime.

Inferido: las dos se llaman una vez por tick y `gráfico[0]` vale 1,0 por defecto.

### Inferido: ticks por frame del comando

| Secuencia | `a` | nFrames | u/frame | u/tick | ticks/frame | ciclo |
| --- | --- | --- | --- | --- | --- | --- |
| `ANDAR` | 33 | 8 | 4,125 | 2,5 | 1,65 | 13,2 ticks (0,66 s) |
| `CORRE` | 75 | 8 | 9,375 | 6,0 | 1,5625 | 12,5 ticks (0,625 s) |
| `ARRASTRARSE` | 30 | 8 | 3,75 | 2,5 | 1,5 | 12 ticks (0,6 s) |

Secuencias estáticas: `REPOSO` (1 frame, `b` = 2), `CAMUFLARSE` (19 frames, `b` = 60 → ~3,2 ticks/frame).

## 5. Reglas de paso sobre el SEC

### Observado

- **Transitable para un peatón** (`FUN_00460d30`, método sobre el sector, argumentos `(buceando, …)`):
  - el sector existe y **no** tiene el flag 4 (`NOTRANSITABLE`, `sector+0x50`);
  - sin bucear: **tipo ≠ 3** (agua profunda). Tierra (0), agua poco profunda (1), nieve o arena (2) y cinta (4) valen;
  - buceando: solo tipo 1 o 3;
  - con el segundo argumento, además `sector+0x48 < 1` (campo sin identificar del registro del sector).
- **Desnivel entre sectores** (`FUN_00461de0`, `SimPeaton` método 17): calcula la Z del destino con el plano del sector nuevo y rechaza el paso si sube más de `sim+0xd0` o baja más de `sim+0xcc` (`0x461fcf`–`0x461fed`). No lo comprueba si el bit 1 de `sim+0xb8` está a 0, y lo acepta siempre si `sim+0xd4 ≠ 0`.
- **Valores del desnivel:** el `MotorAliado` crea su `SimPeaton` (`FUN_00441d60` → constructor `FUN_00461070`) con `motor+0x130` y `motor+0x134`, que su constructor (`FUN_00445860`) pone a **20,0** y **15,0** (`0x6dcf1c`, `0x6dc25c`). Van a `sim+0xcc` y `sim+0xd0`: **sube como mucho 15 unidades y baja como mucho 20**. Los mismos dos valores van a `+0x10` y `+0x14` de su `ParachoquesPeaton`, donde no se ha visto para qué sirven.
- **Buscador**: rechaza un destino en un sector con flag 4 (`FUN_0048d1c0`).
- **Z de una entidad** (`FUN_0055cf80`): `Z = sector[8]·Y + sector[9]·X + sector[10]`, con X, Y en `bicho+8`, `+0xc` y Z en `+0x10`. Coincide con el `z = kx·x + ky·y + bz` de [sec.md](../formatos/sec.md) (el juego guarda los coeficientes en otro orden).
- **Proyección con Z:** las partículas (`ClassFountain` `FUN_0047ec40`, `ClassSplash` `FUN_00482160`) proyectan con `Δx_pantalla = trunc(Δx)` y `Δy_pantalla = trunc(Δy·cos 50° − Δz·sin 50°)` (doubles en `0x6e22b0` y `0x6e22a0`). Las entidades usan una matriz de cámara 2×3 genérica (`FUN_0051f4e0`): `x_p = trunc(m₀x + m₁y + m₂z − o_x)`, `y_p = trunc(m₃x + m₄y + m₅z − o_y)`.

### Inferido

- La matriz de la cámara tiene los mismos coeficientes que las partículas, `(1, 0, 0)` y `(0, cos 50°, −sin 50°)`: **la Z sube el sprite 0,766 px por unidad**. Cierra en parte el punto abierto de [vol.md](../formatos/vol.md); falta encontrar dónde se rellena la matriz.
- No se ha mirado si alguna clave del MIS cambia `motor+0x130` / `+0x134` (en MAPA0000 el comando lleva `MotorAliado [ ]`, así que valen 20 y 15).

## 6. Búsqueda de camino original

### Observado

- `FUN_0048d910(x, y, z, sector, flag)` prepara una petición `{8, comprobador}`. El comprobador de cada arista depende de `flag`: el del peatón (`FUN_005b3680`) o uno que solo acepta sectores de agua (`FUN_005b3820`). La orden "ir a" pasa `flag` = `acción+0x44 == 1`.
- `FUN_0048d1c0`: busca el sector del destino (`FUN_00612b50`), falla si tiene el flag 4, da la orden por cumplida si está a menos de 2 unidades (`d² < 4`) y si no llama a `FUN_0048b2d0` con el grafo global (`[0x7b72f0]+0x150`), el origen (posición y sector del bicho) y el destino.
- `FUN_0048b2d0` es un A* sobre sectores; `FUN_0048c8b0` construye los puntos de la ruta con un embudo (`FUN_0048c0b0`). Detalle (coste, estimación, orden de la lista, holguras de los portales, puntos) en [navegacion.md](navegacion.md).
- La orden "ir a" (`FUN_0041e7d0`) corrige antes el destino con `FUN_00570d60` / `FUN_00570ea0` cuando cae en un sector donde no puede acabar; cómo, en [navegacion.md](navegacion.md#ruta).

### Inferido

- **Confirmado después:** el A* no ve los obstáculos del CHOQ. Los esquivan el seguidor de ruta (`FUN_0048daa0`) y `SeekToPoint` / `SeekBackToPath`, con la prueba de línea recta `FUN_005b2f30`, y la física de cada tick. Ver [obstaculos-choq.md](obstaculos-choq.md).

## Abierto

- La velocidad real de arrastrarse (fase 2).
- Los ticks por segundo reales con el `Sleep` del limitador (fase 2).
- El árbitro de `CARISMA`.
- El flag `0x1000000` del bicho.
- La velocidad de giro (`FUN_00441070` normaliza la diferencia de ángulo; no se ha leído el límite por tick).
- Dónde se rellena la matriz de la cámara.
- El campo `sector+0x48`.

## Fase 2 — Protocolo de medición

Objetivo: ticks por segundo reales y velocidad en u/s de andar, correr y arrastrarse, para compararlos con la tabla de [§3](#en-pantalla-a-20-tickss).

### Preparación

1. Resolución del juego 640×480. En cnc-ddraw, escalado entero (p. ej. 2×) y sin filtro (vecino más cercano). Anota el factor de escala `k`.
2. Graba la ventana con OBS a **60 fps constantes** (CFR) y buena calidad (CRF ≤ 18 o sin pérdida).
3. Misión 1. No muevas la cámara durante cada toma: en esta proyección, x de pantalla = x de mundo, así que se mide directamente en píxeles.

### Tomas

El boina verde empieza en (1261, 3503). Al sur hay una franja de tierra transitable y llana (comprobado en el SEC):

| Toma | Recorrido | Mundo |
| --- | --- | --- |
| A — andar en horizontal | un clic al oeste, por la franja del sur | de (1400, 3680) a (800, 3680) |
| B — correr en horizontal | igual, con doble clic | ídem |
| C — arrastrarse en horizontal | agachado y un clic | ídem (basta con 300 u) |
| D — andar en vertical | por x ≈ 1410 | de (1410, 3450) a (1410, 3050) |

En cada toma, deja al comando parado un segundo antes de dar la orden y no lo selecciones ni lo toques hasta que se pare. Si la cámara no cubre el recorrido entero, basta con un tramo de ≥ 300 px en línea recta.

### Cómo medir

1. Abre el vídeo fotograma a fotograma (Avidemux, o `ffmpeg -i toma.mp4 -vf "crop=…" frames/%05d.png`).
2. **Ticks por segundo:** el sprite solo cambia en cada tick. Cuenta en cuántos fotogramas distintos del vídeo cambia la posición o el dibujo a lo largo de 3 s en movimiento continuo. A 20 ticks/s y 60 fps, cambia cada 3 fotogramas: 60 cambios en 3 s. Anota si a veces son 4 fotogramas (frames de más de 50 ms).
3. **Velocidad:** elige dos fotogramas `N₁` y `N₂` separados ≥ 2 s, ya a velocidad constante (lejos del arranque y de la parada: los últimos 4 ticks frenan). Anota la x de pantalla de un punto fijo del sprite (la punta de la bota, el borde de la sombra) en los dos.
   - u/s = `(x₂ − x₁) / k / ((N₂ − N₁) / 60)`.
   - u/tick = u/s ÷ (ticks/s medidos).
   - En la toma D, divide la Δy de pantalla entre cos 50° = 0,6428.
4. Si puedes, repite cada toma dos veces.

Mándame por cada toma: `k`, `N₁`, `x₁`, `N₂`, `x₂` (o `y`), los cambios contados en 3 s y, si lo tienes, el vídeo.

### Resultado

_Pendiente de la grabación._
