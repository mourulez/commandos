# El disparo: la pistola, los soldados y lo común a todas las armas

**Obs.** = lo hace el código de `Commandos.exe` (se cita la dirección). **Inf.** = deducido. **Nuestro** = decisión del port. `bicho+0xNN` son campos del personaje; `+0xNN` sin más, de la acción de la que se habla (`ClassAUDisparar`).

Relacionado: [verbos.md](verbos.md) (el verbo `PISTOLA` y la pila), [muerte.md](muerte.md) (el impacto) y [obstaculos-choq.md](obstaculos-choq.md#4-disparos-observado) (la traza con los troncos).

## 1. Lo observado en el original

### 1.1 `ClassAUDisparar` (obs.)

Vtable `0x6dcebc`, la acción `auDisparar` de los MIS (`.ARMAS PISTOLA` y otras). Métodos: 1 lector `FUN_00426560`, 3 tick `FUN_00427bd0`, 4 mensajes `FUN_00427800`, 10 `0x425c80` (acepta siempre que la cancelen), 11 `0x425c90` (ha terminado si el estado es 0), 12 empezar `FUN_00426040`, 13 parar `FUN_004261e0`, 14 `FUN_004276f0` (¿se puede disparar ahí?, para el cursor, §1.9), 15 `0x425ca0` (guarda el elemento y el punto bajo el ratón en `+0x19c` y `+0x3c..+0x44`), 19 contador `FUN_004264b0`.

Campos: estado `+0x28`, tipo de tiro pendiente `+0x2c`, arma `+0x30` (índice en la tabla), munición `+0x48[i]`, habilitada `+0x98[i]`, ángulo al que apunta `+0xe8`, contador `+0xec`, punto objetivo `+0xf0..+0xf8`, enfriamiento `+0xfc`, desenfundando `+0x104`, elemento objetivo `+0x1a0`. El bicho, `+0x1c`.

**Estados:** 0 sin arma, 1 con el arma fuera, 2 apuntando, 3 enfriando, 4 disparo retardado (granada), 5 ráfaga (metralleta).

### 1.2 La tabla de armas (obs.)

`0x7501e0`, registros de `0xa8` (la munición, en [verbos.md §1.3](verbos.md#13-munición-obs)):

| Campo | Pistola | Mirilla | Metralleta | Ballesta | Granada | Arpón | Uso |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `+0x04` nombre | `PISTOLA` | `MIRILLA` | `METRALLETA` | `BALLESTA` | `GRANADA` | `ARPON` | el subcomando del verbo (`FUN_00425dd0`) |
| `+0x24` alcance | 300 | 1000 | 400 | 800 | 300 | 200 | la pistola usa la constante `0x6dceb4` = 300 |
| `+0x28` | 80 | 100 | 100 | 100 | 200 | 100 | **no visto** (no es el daño: el de la pistola va fijo en el tiro) |
| `+0x2c` enfriamiento (ticks) | 1 | 10 | 10 | 10 | 1 | 60 | estado 3 tras disparar |
| `+0x30` animación de desenfundar | `DESENFUNDAPISTOLA` | `…RIFLE` | `…METRALLETA` | `…BALLESTA` | — | `…ARPON` | |
| `+0x50` animación de disparar | `DISPARAPISTOLA` | `DISPARARIFLE` | `DISPARAMETRALLETA` | `DISPARABALLESTA` | `LANZAGRANADA` | `DISPARAARPON` | |
| `+0x70` disparo retardado | 0 | 0 | 0 | 0 | 1 | 0 | 1: estado 4, el tiro sale al acabar la animación |

### 1.3 Empezar, parar y los toques (obs.)

- **Tocar el verbo** arranca la acción en el acto (la interfaz, [verbos.md §1.9](verbos.md#19-la-interfaz-de-un-comando-y-la-acción-en-marcha-obs)), con el nombre del arma como subcomando. **Empezar** (`FUN_00426040`): arma = la del subcomando; si cambia, `MSGA_ARMA_DESENFUNDADA` a su motor y `bicho+0x3d0` = 0; pide la animación de desenfundar (velocidad 1, prioridad 6, una vez) y `+0x104` = lo que dura (6 ticks en `COMANDO`, 4 en los demás); dice `NM` (`FUN_0055f9a0(2)`); **estado 1**.
- **Mientras corre**, la acción no termina sola (método 11: solo con el estado 0). `PISTOLA` tiene `+0x38` ≠ 0 en la tabla de verbos: **la pila sigue enseñando los demás verbos**; tocar otro cancela este (método 10 acepta; método 13).
- **Parar** (`FUN_004261e0`): suelta la animación, `MSGA_ARMA_ENFUNDADA`, dice `NM` si el arma tiene munición (si no, `IM`), estado 0, arma 0.
- **Los toques en el mapa** llegan a su método 4 (`FUN_00427800`), salvo en el estado 5:
  - `MSGA_ACTUASOBREELEMENTO` (o `…DBLCLK`) → **apuntar a un elemento** (`FUN_00427200`): objetivo `+0x1a0`, ángulo hacia él (`FUN_0041efc0`), tipo de tiro por arma: pistola 1, mirilla 3, metralleta 9, ballesta 5, arpón 7; la granada va siempre al punto del elemento (0xb);
  - `MSGA_ACTUASOBREPUNTO` (o `…DBLCLK`) → **apuntar a un punto** (`FUN_004272f0`): punto `+0xf0`, tipo pistola 2, mirilla 4, metralleta 10, ballesta 6, granada 0xb, arpón 8.
  - **No hay "ir a"**: con el arma fuera, un toque en el suelo es un disparo al suelo, no una marcha.
- **Apuntar** (`FUN_004262f0(ángulo, tipo)`): `+0xe8` = ángulo; `MSGO_MOTOR_SETANG` al motor y `MSGO_VISTA_SETANGCABEZA` a la vista; `+0xec` = 4; **si no está en el estado 3**, `+0x2c` = tipo y estado 2. En el 3 el toque solo gira al comando: **el tiro se pierde**.

### 1.4 El tick (`FUN_00427bd0`, obs.)

- **Desenfundando** (`+0x104` > 0): solo lo cuenta hacia atrás; no hace nada más. Los toques de mientras ya han dejado el estado en 2: el tiro sale al acabar de desenfundar.
- **1:** si el arma se ha quedado sin munición, para (método 13).
- **2:** si mira a `+0xe8` **±5°** (`0x6dcc38`), sigue; si no, `c` = `+0xec`, `+0xec` −1, y espera mientras `c` ≥ 1: **como mucho 4 ticks esperando el giro**; después dispara aunque no mire. Entonces:
  - **la prueba** (`FUN_00426cf0` → pistola `FUN_005d0cc0` / `FUN_005d0d00` → `FUN_005d09a0` / `FUN_005d0b60`): distancia 3D ≤ alcance + 0,1 y **línea libre** (§1.6). Si no: `FUN_00426470` (objetivo 0, punto = su posición, estado 1), dice **`IM`** y no hay tiro;
  - **el fogonazo:** `FUN_00581d90("DISPAROPISTOLA")` (la metralleta, su cadena de `0x6dcf60`) sobre el gráfico del bicho (`bicho+0x140`; **inf.**: `FUN_005545c0` no leída, el `DISPAROPISTOLA` de `DISPARO.ANM` en el punto caliente del fotograma);
  - pide la animación de disparar (velocidad 1, prioridad 6, una vez); `+0xec` = lo que dura (`bicho+0x3d0`);
  - `+0x70` = 0 (todas salvo la granada): **el tiro sale en ese mismo tick** (`FUN_004273e0(+0x2c)`), `+0x2c` = 0; si no, estado 4.
- **3:** cuenta el enfriamiento (`+0xfc`) y vuelve al 1. La pistola: 1 tick.
- **4:** cuenta `+0xec` y dispara. **5:** la ráfaga de la metralleta.

**Disparar** (`FUN_004273e0(tipo)`): 1 `FUN_005d2c70(bicho, elemento)`, 2 `FUN_005d2e80(bicho, &punto)`; los demás tipos, las otras armas (3/4 `FUN_005d3070`/`5d3280`, 5/6 `FUN_005d3850`/`5d3a70`, 7/8 `FUN_005d3470`/`5d3670`, 9/10 `FUN_005d0250`/`FUN_005cfdf0`, 0xb `FUN_00426a20`). Después: objetivo 0, punto = su posición, estado 1; si el arma tiene enfriamiento, `+0xfc` = él y estado 3; gasta munición (la pistola, tipos 1 y 2, y el arpón, 7 y 8, **no gastan**).

### 1.5 El tiro de pistola (obs.)

Dos funciones que llenan en la pila **el registro del tiro** y lo resuelven con `FUN_005d18b0`. El registro (offsets desde su principio):

| Campo | Qué | Pistola a un elemento (`FUN_005d2c70`) | A un punto (`FUN_005d2e80`) |
| --- | --- | --- | --- |
| `+0x00` | quien dispara | el comando | el comando |
| `+0x04..+0x0c` | origen | su **punto de tiro** (`FUN_005cfb20`) | igual |
| `+0x10` | elemento alcanzado | el objetivo, **salvo** que la línea esté tapada o pase de 300 | **siempre 0** |
| `+0x14..+0x1c` | final | el punto de tiro del objetivo | el punto tocado |
| `+0x20` | ¿bando? | 1 (2 en los soldados) | 1 |
| `+0x24` | tipo de impacto | **0** (daño) | 0 |
| `+0x28` | potencia | **40** | 40 |
| `+0x30` | si falla, ruido del impacto | 1 | 1 |
| `+0x34` | ruido del disparo | 1 | 1 |
| `+0x38` | sonido del disparo | 1 | 1 |
| `+0x3c`, `+0x40` | tipo de ruido, código | 3, `PIPA` | 3, `PIPA` |
| `+0x44` | ha fallado (sin elemento) | calculado | 1 |
| `+0x4c`, `+0x50` | efecto del fallo: gráfico, secuencia | `DISPFALL`, `ANDAR` | igual |
| `+0x54`, `+0x58` | dos parámetros del efecto | 5, 5 | 5, 5 |

- **El punto de tiro** (`FUN_005cfb20(0, 0)`): la posición del elemento con `z` + **`bicho+0x58`**, su altura (la de los ojos de la vista).
- **La línea** (`FUN_005d04d0`, §1.6) va del origen al final. Si está tapada, el final se acorta al punto del choque y, en el tiro a un elemento, el elemento alcanzado pasa a 0.
- **El alcance** (`FUN_005cf680(300)`): si el final está a más de 300 del origen, se trae a 300 por la misma recta y el elemento alcanzado pasa a 0.
- **El tiro a un punto no hiere a nadie**: no busca elementos en la línea (el sexto argumento de la traza, el elemento encontrado, es 0) y el registro sale sin elemento.

**Resolver** (`FUN_005d18b0`):

1. con elemento y potencia ≠ 0: `MSGA_IMPACTO` (`FUN_00587990(quien, elemento, +0x24, +0x28)`): **tipo 0, potencia 40** → daño ([muerte.md §1.2](muerte.md#12-classacmuerte-obs)); si no, con `+0x30`, `FUN_005cff80`: **ruido** de tipo 3 y código `PING` en el final (`FUN_00402324` → `FUN_005da1f0`);
2. con `+0x44` (ha fallado): el **efecto del fallo** (`FUN_005d1380`): un elemento nuevo con el gráfico `DISPFALL`, secuencia `ANDAR`, en el final, en su sector, y unas partículas con `rand()` (polvo; colores según el tipo de `*ebp`);
3. con `+0x34`: **ruido** del disparo (`FUN_005da150(3, PIPA, origen, sector, quien)`, que lo entrega al sistema de oído de `[0x7812b4]`);
4. con `+0x38`: **suena `PIPA`** (`PISTOLA.WAV`, «arma: disparo pistola») en el origen a 0,75 (`FUN_005d8520`, `0x6dc8b8`).

### 1.6 La línea del disparo (obs.)

`FUN_005d04d0(sectorOrigen, sectorFinal, quien, objetivo, &t, &encontrado, callback, ctx)`, del origen (`esi`) al final (`edi`), en 3D. Devuelve 1 si la línea llega libre; en `t`, la fracción hasta el primer choque:

1. **El SEC** (`FUN_006149e0`): recorre los sectores a lo largo del segmento (`FUN_00612130`, la arista por la que sale). Para en una arista **sin vecino** (salvo los sectores con el bit 2), en un vecino con el **bit `0x10`** (el que tapa la vista) y **cuando el suelo sube por encima de la recta**: en cada arista, la altura del plano de los dos sectores en el punto de cruce; si la pendiente desde el origen hasta esa altura supera la de la recta, choca. Con los bits `0x10000` o 2 en algún sector, una prueba más (`FUN_00611840`, no leída).
2. **El CHOQ** (`FUN_0061f140`, `FUN_006206b0`): el primer tronco a lo largo del segmento ([obstaculos-choq.md §4](obstaculos-choq.md#4-disparos-observado)).
3. **Los elementos** (`FUN_005d0340` con `FUN_005cf820`): el callback descarta a quien dispara y al objetivo, y solo cuenta los que tienen el bit `0x800` de `bicho+0x228`; **cómo llega el resultado a la pistola no está claro** (`FUN_005d0340` devuelve siempre 0 y la pistola pasa `encontrado` = 0). **Inf.:** en la pistola, los demás personajes no paran la bala.

### 1.7 Animaciones, efectos y sonido (obs., de los ANM y de la tabla `0x770c00`)

| Qué | Dónde | Secuencia |
| --- | --- | --- |
| Desenfundar | `COMANDO` | `DESENFUNDAPISTOLA`, encadenada a `APUNTAPISTOLA`, 3 fotogramas en 6 ticks |
| | `LANCHIST`, `MECANIC`, `FRANCO`, `ARTIFIC` | igual, 2 fotogramas en 4 ticks |
| Apuntar | todos | `APUNTAPISTOLA`, 1 fotograma (2 ticks) |
| Disparar | todos | `DISPARAPISTOLA`, encadenada a `APUNTAPISTOLA`, 1 fotograma en 2 ticks, con un **punto caliente** por dirección (la boca del arma; en `COMANDO`, hacia el este, (19, −29)) |
| Fogonazo | `DISPARO.ANM` | `DISPAROPISTOLA`, 8 direcciones, 2 fotogramas en 4 ticks |
| Fallo | `DISPFALL.ANM` | `ANDAR`, 1 dirección, 4 fotogramas en 8 ticks (`DISP0005`…`0008`) |

Los sprites del fogonazo y del polvo llevan el bit 1 de los `flags` del ANM (la `L` del VOL; [anm.md](../formatos/anm.md)).

| Código | WAV | Descripción |
| --- | --- | --- |
| `PIPA` | `PISTOLA.WAV` | arma: disparo pistola |
| `PING` | (no está en la tabla) | el ruido del impacto fallido: solo para el oído |

No hay secuencias de disparar agachado ni tumbado.

### 1.9 El cursor: ¿se puede disparar ahí? (obs.)

- **El método 14** (`FUN_004276f0`): pone en `+0x3c..+0x44` el punto del mapa bajo el ratón (`0x7b7474`, tras `FUN_00593800`); fuera de un vehículo (`bicho+0x138` = 0) busca el arma por su argumento (`FUN_00425e60`, en la tabla de §1.2) y hace **la misma prueba que el tiro** (`FUN_00426cf0`, alcance y línea, §1.4) al elemento de `+0x19c` o a ese punto. Devuelve 1 si **no** se puede disparar.
- **La tabla de cursores** (`FUN_006d5d10`, [ejecutable.md](../formatos/ejecutable.md)): `CUR_PISTOLA`, id `0x1c`, `C_PIPA.RLE` en (0, 3); **`CUR_NPISTOLA`**, id `0x1d`, **`C_NPIPA.RLE`** (la pistola con la señal de prohibido) en **(0, 11)**; los dos con un fotograma y `n` = 1. **Inf.:** con el 1 del método 14 la interfaz enseña `CUR_NPISTOLA` en lugar de `CUR_PISTOLA` (no se ha leído quién lo llama).

### 1.8 Los soldados (`ClassAcDisparar`, obs.)

Vtable `0x6ecf5c`; constructor `FUN_004fda00`, lector `FUN_004fd360`, tick `FUN_004fdf90`, mensajes `FUN_004fdff0`, método 9 `FUN_004fdee0`. Lo manda el cerebro ([soldados.md](soldados.md#girarse-alto-y-disparar)).

| Campo | Qué | Por defecto |
| --- | --- | --- |
| `+0x24` | activa (2) | 2 |
| `+0x2c` | modo: 0 nada, 1 apuntar, 2 disparar | 0 |
| `+0x30` | arma: 0 fusil, 1 metralleta, 2 pistola (`.TIPOARMA`) | 0 |
| `+0x34` / `+0x38` | espera de la animación / fase: 0 desenfundar, 1 disparar, 2 disparando | |
| `+0x3c`, `+0x40` | lo que duran `DESENFUNDAR` y `DISPARAR` en su ANM | |
| `+0x44` | ángulo al que apunta | |
| `+0x48`, `+0x4c` | ángulo de la ráfaga y lo que avanza por bala (metralleta) | |
| `+0x50` / `+0x54` | recarga (`TIEMPORECARGA`) / su cuenta | **15** / 0 |
| `+0x58`, `+0x5c..`, `+0xc0` | a un elemento (1) o a un punto (0), el punto, el elemento | |

- **El lector**: `TIEMPORECARGA` → `+0x50`. `TIPOARMA`: `METRALLETA` → 1 (fogonazo `DISPAROMETRALLETA`, sonido `MET0`, y dobla `+0xb4`), `PISTOLA` → 2 (`DISPAROPISTOLA`), otra cosa → 0, el fusil. El MAC de `BAP2MET` escribe `.TIEMPO_RECARGA 5`, con guion bajo.
- **Los mensajes**: `APUNTAR_AT(ángulo)` → `+0x44`, modo 1 (si no dispara). `DISPARAR_ON(elemento)` → modo 2 a él; `DISPARAR_SIN_OBJETIVO(punto)` → modo 2 al punto. `APUNTAR_OFF` y `DISPARAR_OFF` → modo 0, fase 0. `MSGA_ARGG`: se desactiva.
- **El tick**: la cuenta baja; las animaciones (`FUN_004fdc40`): fase 0 → **`DESENFUNDAR`** (prioridad 6), fase 1 y modo 2 → **`DISPARAR`**, fase 2 con metralleta → `DISPARAR` otra vez cada `+0x40`. En modo 2 y fase 2, con la cuenta a 0 (`FUN_004fdd80`): cuenta = **recarga + rand() % 6** y, fuera de un vehículo, **fusil o pistola** un tiro (`FUN_004fd2a0`: fusil `FUN_005d24b0` / `FUN_005d2670`, pistola `FUN_005d2110` / `FUN_005d22d0`, a un elemento o a un punto); **metralleta**, `MET0` (`FUN_004fd270`) y una ráfaga: `+0x4c` = 40 / cuenta, `+0x48` = ángulo al objetivo − 10, y una bala cada tick de cuenta impar (`FUN_004fd660`), `+0x48` += `+0x4c`. Al final, `FUN_004fd530`: para el motor y lo gira a `+0x44`. **Dispara quieto.**

**El tiro del fusil y de la pistola a un elemento** (`FUN_005d24b0`, `FUN_005d2110`, iguales salvo el código): el registro de §1.5 entre los puntos de tiro, con `+0x20` = 2, tipo 0, **potencia 30**, sin `PING`, ruido 3 `FUSL` o `PIPA` y el `DISPFALL`. **Acierta solo si el tirador lo está viendo este tick** (`FUN_005cf5f0` lo busca en la lista de su vista); si no, traza la línea (`FUN_005d04d0`), acorta el final donde choca (`FUN_005cf640`) y el elemento pasa a 0. **No hay recorte por alcance**: el alcance lo pone la vista.

Esto corrige lo que decía antes este apartado: `FUN_005d2110` no deja el elemento a 0 siempre, solo cuando no lo ve.

**La bala de la metralleta** (`FUN_004fd660` → `FUN_005d2850`): el final a la distancia del objetivo, en la dirección de la ráfaga, más **rand() % 11 − 5** en x y en y, a la altura del punto de tiro del objetivo; la traza lo acorta. Sin elemento, potencia, ruido ni sonido; con **`+0x2c` = 30** y el fallo, que `FUN_005d1380` convierte en polvo con una acción **`ClassAcPuff`** (`FUN_005d06b0`) de volumen 5 × 5 (`FUN_005d01a0`) en la lista de choques. Inf.: la metralleta hiere con el polvo.

## 2. Lo que hace el port

### 2.1 La maquinaria común ([src/sim/shot.ts](../../src/sim/shot.ts))

Pura, para todas las armas:

- **`ShotRecord`**: el registro de §1.5 sin los campos de los callbacks: `{ shooter, from, to, hit, impact: { type, power }, noise, sound, missEffect }`.
- **`WeaponShot`**: lo que cada arma escribe en él (alcance, impacto, ruido, sonido, efecto del fallo). `PISTOL_SHOT`: 300, tipo 0 y potencia 40, ruido 3 `PIPA`, `PISTOL_SOUND` (`PIPA` a 0,75) y `DISPFALL` / `ANDAR`.
- **`shotPoint(u)`**: `(x, y, z + height)`. `Unit.height` es la `.H` del `.VOLCOLISION`, la de los ojos de la vista.
- **`shotLine(mesh, obstacles, from, to, fromSector)`** → `{ clear, t }`: la traza de §1.6, partes 1 y 2. El recorrido por sectores es suyo (no es `traceSegment`, la de andar): **no le importa si el sector se pisa ni el agua**, solo las aristas sin vecino, los vecinos con `0x10` (`sectorVisionFlags`, como el cono) y la altura del suelo, la mayor de los dos planos en la arista, frente a la de la recta. El CHOQ, con `ObstacleField.segmentFirstHit`: la primera fracción en la que el segmento pasa sobre la forma en planta **y** entre su base y su tapa. **Nuestro:** la prueba extra de `FUN_00611840` no se hace (ningún sector de `MAPA0000` ni de `MAPA0001` tiene los bits `0x10000` ni 2), y una arista sin vecino para siempre (la excepción del bit 2 tampoco se da).
- **`clampToRange(from, to, range)`** (`FUN_005cf680`) y **`shotBlocked`** (la prueba de `FUN_00426cf0`: `range`, `line` o nada).
- **`aimShot`**: llena el registro como `FUN_005d2c70` (con elemento) y `FUN_005d2e80` (sin él): la línea acorta el final y quita el elemento; el alcance, igual.
- **`aimShot`** con `sees` (los soldados): viéndolo, alcanza sin trazar; sin verlo, la línea acorta y no alcanza a nadie. Sin `sees` (la pistola de los comandos), como antes.
- **`RIFLE_SHOT`** (sin alcance, `range: null`; tipo 0, potencia 30; `FUSL`; `RIFLE_SOUND` a 0,75; `DISPFALL`) y **`SOLDIER_PISTOL_SHOT`** (igual con `PIPA`). **`bulletShot`**: la bala de la metralleta, con `puff` = `BULLET_POWER` (30).
- **`resolveShot(sink, record)`**: los pasos 1, 2 y 4 de `FUN_005d18b0`; el efecto del fallo lleva el `puff`. El ruido (pasos 1 y 3) se queda en el registro: nadie lo oye todavía.

### 2.2 La acción (`PISTOLA` en [src/sim/world.ts](../../src/sim/world.ts))

- **El uso `held`** (`VerbUse`): se empieza al tocar el verbo; **mientras corre, los toques en el mapa son sus objetivos**; tocarlo otra vez lo deshace. Solo `PISTOLA` es `held`; `MIRILLA`, `METRALLETA`, `ARPON` y `GRANADA` siguen siendo *stubs* `target`.
- **La acción** es la `VerbAction` del verbo, en la fase `hold`, con `state` = `+0x28` (`PISTOL_STATE`: 0, 1, 2, 3), `ticks` = `+0xec`, `angle` = `+0xe8`, `unit` u `object` = el elemento objetivo y `weapon` = `{ drawing, cooldown, shot, point }` (`+0x104`, `+0xfc`, `+0x2c`, `+0xf0`). Las constantes, en `PISTOL` (`RANGE` 300, `POWER` 40, `IMPACT_TYPE` 0, `COOLDOWN` 1, `AIM_TOLERANCE` 5, `AIM_WAIT` 4).
- **Empezar** (`startPistol`): suelta el barril o el cuerpo que lleve (`takeOver`, como cualquier verbo), para la marcha (**inf.**: la acción toma el motor con su `.CARISMA`), `DESENFUNDAPISTOLA`, `drawing` = lo que dura en su ANM (6 en el boina verde, 4 en los demás), dice `NM`, estado 1.
- **Los toques** (`aimPistol`): la orden `{ type: 'verb', verb: 'PISTOLA', target }` con la pistola fuera es apuntar; sin objetivo, guardarla. Con `target.object` (en el suelo) o `target.unit` (vivo o muerto, un compañero también; **nuestro**: él mismo no, entonces es el punto), apunta al elemento; si no, al punto, con la altura del suelo allí. Ángulo, giro pedido (`turnTo`, 45° por tick como siempre), `ticks` = 4 y, si no está en el estado 3, el tiro pendiente y estado 2. En el estado 3, solo gira. Con la pistola fuera, `moveTo` no hace nada (la acción no tiene "ir a").
- **El tick** (`stepPistol`): desenfundando, solo cuenta; en el 2, la espera del giro (±5° o 4 ticks) y `firePistol`: la prueba (`shotBlocked` entre los puntos de tiro, o hasta el punto tocado); sin tiro, `IM` y estado 1; con él, el fogonazo, `DISPARAPISTOLA`, el registro (`aimShot`) y `resolveShot`; estado 3 con 1 de enfriamiento; al tick siguiente, 1. La pistola no gasta. **Nuestro:** si el elemento ya no está (lo han cogido o lo llevan a cuestas), `IM`.
- **La pose con la pistola fuera** (**nuestro**: el port no sigue las cadenas de los ANM): al acabar `DESENFUNDAPISTOLA` y `DISPARAPISTOLA`, o el `HERIDO1` de un impacto, pide `APUNTAPISTOLA` y la mantiene mientras corre. Agachado se dibuja de pie (no hay otras secuencias; **inf.**: la petición de prioridad 6 manda sobre la postura) y al guardarla vuelve su postura.
- **Parar** (`putPistolAway`): el verbo otra vez, otro verbo o un cambio que cancele los verbos: suelta la pose, `NM` (la pistola siempre tiene munición), estado 0, fin. Al morir, `die` la suelta sin decir nada.
- **A quién:** como el original, a cualquier elemento: un soldado; un compañero (recibe el daño y dice `SD`, o `DI` si muere); un cuerpo o uno que muere, o la lancha, que no tiene `acMuerte` (el tiro sale y el impacto no hace nada). A un barril, el impacto de tipo 0 lo revienta en su tick siguiente (`impactBarrel`, [explosiones.md](explosiones.md#15-el-barril-acbarrilexpl-obs)). Al camión le cuenta uno de sus 30 (`acExplotaVeh`, [explosiones.md §1.10](explosiones.md#110-los-vehículos-que-revientan-acexplotaveh-obs)). **Nuestro:** a otro objeto (señuelo, bomba, cepo) también, sin efecto.
- **Lo que sale para el motor:** el sonido con `takeSounds` (`PIPA` a 0,75 en el origen; el `HERI` del herido ya sale de `impact`); el fogonazo y el polvo en **`World.flashes`** (`{ id, anim, sequence, x, y, z, angle, tick, ticks, shooter? }`), que se vacía sola cuando acaba cada secuencia (4 y 8 ticks, por el tick del mundo); y `World.lastShot` (`{ tick, shooter, target, outcome }`: `hit`, `miss`, `range` o `line`) para el panel.

### 2.3 Los soldados ([src/sim/soldierGun.ts](../../src/sim/soldierGun.ts))

- **`GunState`** con los campos de §1.8; `entityGun` ([entities.ts](../../src/formats/entities.ts)) lee `.TIPOARMA` y la recarga del `AcDisparar` (`TIEMPORECARGA` o, **nuestro**, `TIEMPO_RECARGA`; 15 sin ella). `BAP2` y `BANPE2` llevan fusil; en las dos misiones ningún soldado con cerebro lleva metralleta.
- **Los mensajes**: `aimAt`, `fireOn`, `fireAt`, `aimOff`, `fireOff`, que manda el cerebro ([brain.ts](../../src/sim/brain.ts)). Al perder el objetivo, el de AcBap2 guarda el arma (`APUNTAR_OFF`, método 14) y va a mirar donde apuntó; el de AcBap (`BAP1`, `BANPE1`) dispara al suelo donde apuntó: `fireAt`, en el estado 0x10, 10 ticks ([soldados.md](soldados.md#girarse-alto-y-disparar)).
- **`stepGun`**, después del cerebro, en `World.see`: el orden del tick de §1.8. Las animaciones van a `Unit.pose` (como la de la pistola de los comandos), salvo mientras le dura un `HERIDO1`; dispara quieto (`held`) y girado. **Nuestro:** `rand()` es un generador por soldado sembrado con su nombre (`footprintSeed` / `nextRandom`, como las pisadas): los tests no dependen del orden.
- **El tiro** (`World.soldierShot`): acierta si el objetivo está en su `Unit.sight` de este tick. **Nuestro:** el fogonazo del fusil es el de la pistola (`DISPAROPISTOLA`), en el punto caliente de su `DISPARAR` (`Flash.muzzle`), hasta encontrar el suyo.
- **La metralleta**: `MET0` por ráfaga, una bala cada dos ticks con `bulletShot` y el fogonazo `SMG_FLASH` (`DISPAROMETRALLETA`, que el conversor no saca todavía: ningún soldado de las dos misiones la lleva). **Nuestro**, hasta leer el tick de `ClassAcPuff`: el polvo hiere una vez, al aparecer, a quien toque (a menos de 5 + su radio en planta y dentro de su altura) con potencia 30.
- **El daño**: `World.impact`, como la pistola: el comando dice `SD` (o `DI` y muere, [muerte.md](muerte.md)). Cuatro tiros de 30 matan a uno de 100. Muerto, deja de ser un enemigo ([vision.md](vision.md#la-detección-observado)) y el soldado deja de dispararle.
- **El sonido**: `FUSL` → `FUSIL.WAV` y `MET0` → `METRALL0.WAV` en `EFFECTS`, a 0,75 en el tirador.

### 2.4 El motor

- **El toque** ([src/engine/game/gameSession.ts](../../src/engine/game/gameSession.ts), `shotOrders` en [unitPick.ts](../../src/engine/game/unitPick.ts)): si alguno de los seleccionados tiene `PISTOLA` en marcha (`hasWeaponOut`), **cada toque en el mapa es un disparo de cada uno de ellos**, antes que seleccionar un comando, el ojo, el uso de un objeto o andar; un verbo armado va antes (tocar, por ejemplo, la mano y luego el mapa usa la mano, que guarda la pistola). El objetivo: el personaje bajo el dedo (`targetAt`: vivos y muertos, comandos también, no él mismo ni los llevados) y el objeto (`objectAt`), y el punto en el suelo. El doble toque no cambia nada. Arrastrar y pellizcar siguen moviendo la cámara.
- **La pila:** `PISTOLA` se toca como un inmediato (orden `verb` sin objetivo) y no se arma; mientras corre se ve marcada, como un verbo armado, y la pila enseña los demás verbos.
- **Los efectos** ([src/engine/game/flashLayer.ts](../../src/engine/game/flashLayer.ts)): una capa por encima de los personajes (**nuestro**: sin ordenar con ellos). El fogonazo, `DISPAROPISTOLA` de `DISPARO.ANM` en la dirección del tirador, en el **punto caliente** de `DISPARAPISTOLA` de su ANM (**inf.**); el polvo, `DISPFALL` / `ANDAR` en el final del tiro, una vez, sin partículas. Sus sprites, con el bit 1 de los `flags`, se suman a lo de detrás (`blendMode` `add`), lo mismo que supone el visor para los tiles `L` (abierto).
- **El sonido:** `PIPA` en `EFFECTS` ([src/audio/effects.ts](../../src/audio/effects.ts)) → `PISTOLA.WAV`, que `pnpm convert:audio` copia a `assets/audio/effects/`.
- **El conversor** ([tools/elements.ts](../../tools/elements.ts)): con alguna entidad con `auDisparar` cuyas `.ARMAS` traen `PISTOLA`, añade `DISPARO` y `DISPFALL`, **solo con las secuencias que se pintan** (`extraSequences`: `DISPAROPISTOLA` y `ANDAR`): `DISPARO.ANM` entero lleva los fogonazos de los vehículos, con 48 direcciones. El atlas de elementos no crece en ninguna de las dos misiones.
- **El cursor de «no se puede disparar ahí»** (§1.9; **nuestro**: con el dedo no hay cursor): en el toque, antes de mandar los tiros, el motor pregunta a la simulación por cada tirador (`World.pistolBlocked(id, target)`: el objetivo que resolvería `aimPistol`, `pistolAim`, y la prueba de `firePistol`, `shotBlocked`, desde donde está ahora). A los que no pueden, fuera de alcance o con la línea tapada, el toque les deja `CUR_NPISTOLA` donde cae, con las demás marcas de toque ([tapMarks.ts](../../src/engine/game/tapMarks.ts)): en el píxel del toque, no en el punto del suelo, y sin la marca de destino. Se va con el siguiente toque de tiro de ese comando (si tampoco puede, el nuevo toque deja la suya), al dejar de estar seleccionado o al guardar la pistola (o morir). Si el blanco se mueve entre el toque y el tiro (desenfundando, girándose), la prueba del tiro puede dar otra cosa: manda la del tiro, y la voz (`IM`) es la suya.
- **El panel de depuración:** el estado de la pistola del comando seleccionado (desenfundando, con el arma fuera, apuntando, enfriando) y el último tiro (quién, a quién o al suelo, y si alcanzó, falló o no salió por el alcance o por la línea). El último tiro es del mundo: va con el tick en `engine:sim-status` y se ve también sin ningún comando seleccionado.

### 2.5 Comprobado

En `MAPA0000`, el boina verde anda hasta tener a un vigía a tiro, desenfunda y lo mata de tres tiros con toques sobre él (fogonazo en la boca del arma, `HERIDO1`, el cuerpo y su charco), levanta el polvo con un toque en el suelo y dice `IM` con uno sobre un soldado a más de 300. En `MAPA0001`, el zapador y el francotirador desenfundan y apuntan con sus ANM. Desde la posición de salida del boina verde, en las dos misiones, todos los soldados quedan tras un edificio (vecinos con `0x10`): ninguno está a tiro.

## 3. Abierto

- `+0x28` de la tabla de armas: no se ha visto quién lo lee.
- `FUN_00611840` (la prueba extra de la traza con los bits `0x10000` o 2) y cómo llega a la pistola el elemento que encuentra `FUN_005d0340`.
- `FUN_005545c0`: cómo coloca el original el fogonazo sobre el gráfico del tirador (aquí, en el punto caliente).
- Qué hace al pintar el bit 1 de los `flags` del ANM ([anm.md](../formatos/anm.md#abierto)).
- Las partículas del polvo (`FUN_005d1380`, con `rand()`).
- Las demás armas, la ráfaga (estado 5) y el disparo retardado (estado 4), disparar desde un vehículo (`bicho+0x138`) y la mira del francotirador (`bicho+0x58` a la mitad).
- El oído (`PIPA`, `FUSL`, `MET0`, `PING`).
- El tick de `ClassAcPuff` (cuánto dura el polvo de la metralleta y a quién hiere), `+0xb4` (lo que dobla la metralleta) y el fogonazo del fusil.
- Si el parser de los MAC iguala `TIEMPO_RECARGA` y `TIEMPORECARGA`.
- Quién llama al método 14 (`FUN_004276f0`) y con qué argumento, y cómo elige entre `CUR_PISTOLA` y `CUR_NPISTOLA`.
