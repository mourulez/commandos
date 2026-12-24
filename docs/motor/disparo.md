# El disparo: la pistola, la metralleta, los soldados y lo común a todas las armas

**Obs.** = lo hace el código de `Commandos.exe` (se cita la dirección). **Inf.** = deducido. **Nuestro** = decisión del port. `bicho+0xNN` son campos del personaje; `+0xNN` sin más, de la acción de la que se habla (`ClassAUDisparar`).

Relacionado: [verbos.md](verbos.md) (los verbos `PISTOLA` y `METRALLETA` y la pila), [vehiculos.md](vehiculos.md) (la balsa pinchada), [muerte.md](muerte.md) (el impacto) y [obstaculos-choq.md](obstaculos-choq.md#4-disparos-observado) (la traza con los troncos).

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
- **3:** cuenta el enfriamiento (`+0xfc`) y vuelve al 1. Compara antes de restar (`0x427dc3`): con el tiro en T, los ticks T+1 a T+`c` siguen en el 3 y **T+`c`+1** lo devuelve al 1. La pistola (1 tick) en T+2; la metralleta y la mirilla (10), en T+11.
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
3. **Los elementos** (`FUN_005d0340` con `FUN_005cf820`): el callback descarta a quien dispara y al objetivo, y solo cuenta los que tienen el bit `0x800` de `bicho+0x228`, el de `.OCLU 1` (`0x5ab2a3`), que no son el vehículo del tirador. `FUN_005d0340` devuelve el elemento encontrado y `FUN_005d04d0` da entonces la línea por cortada. La prueba (`FUN_0061e820`) es contra su `.VOLCOLISION`: corta si, donde la línea entra en su planta, la altura está entre `z` y `z + .H`. En las misiones 1 y 2 solo lo tiene **el camión**: ninguna arma de esta clase dispara a través de él. **Los demás personajes no paran la bala.** El port aún no mira los elementos (VER-16).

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
| `PING` | (no tiene: no suena) | el ruido del impacto fallido, solo para el oído (radio 125, [ruidos-eventos.md](ruidos-eventos.md)) |

No hay secuencias de disparar agachado ni tumbado.

### 1.9 El cursor: ¿se puede disparar ahí? (obs.)

- **El método 14** (`FUN_004276f0`): pone en `+0x3c..+0x44` el punto del mapa bajo el ratón (`0x7b7474`, tras `FUN_00593800`); fuera de un vehículo (`bicho+0x138` = 0) busca el arma por su argumento (`FUN_00425e60`, en la tabla de §1.2) y hace **la misma prueba que el tiro** (`FUN_00426cf0`, alcance y línea, §1.4) al elemento de `+0x19c` o a ese punto. Devuelve 1 si **no** se puede disparar.
- **La tabla de cursores** (`FUN_006d5d10`, [ejecutable.md](../formatos/ejecutable.md)), todos con un fotograma y `n` = 1:

| Cursor | Id | Imagen | Tamaño | Punto caliente |
| --- | --- | --- | --- | --- |
| `CUR_PISTOLA` | `0x1c` | `C_PIPA.RLE` (la pistola) | 31 × 21 | (0, 3) |
| `CUR_NPISTOLA` | `0x1d` | `C_NPIPA.RLE` (la pistola con la señal de prohibido) | 34 × 34 | (0, 11) |
| `CUR_PTOMIRA` | `0x1e` | `C_MIRA1.RLE` (la mira) | 17 × 17 | (8, 8) |
| `CUR_NPTOMIRA` | `0x1f` | `C_NMIRA1.RLE` (la mira tachada) | 34 × 34 | (16, 16) |

- **Cuál de los dos** lo dice el verbo (obs., la tabla de verbos, [verbos.md](verbos.md)): `+0x78` es el cursor de donde se puede disparar y `+0x7c` el de donde no. `IT_PISTOLA`, `0x1c` / `0x1d`; `IT_METRALLETA`, `0x1e` / `0x1f`; `IT_MIRILLA`, `0x18` / `0x19`. Con el 1 del método 14, el segundo.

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

**La bala de la metralleta** (`FUN_004fd660` → `FUN_005d2850`): el final a la distancia del objetivo, en la dirección de la ráfaga, más **rand() % 11 − 5** en x y en y, **a los pies del objetivo** (`+0x10` de su bicho; a un punto, su altura), y la línea se prueba hasta los pies más el alto de su volumen (`+0x58`; a un punto, 0): si choca, el final vuelve por la recta en la misma fracción. Sin elemento, potencia, ruido ni sonido; con **`+0x2c` = 30**, bando 2 y el fallo, que `FUN_005d1380` convierte en polvo con una acción **`ClassAcPuff`**: **la metralleta hiere con el polvo** (§1.10, «cuánto dura» y «a quién llega»).

### 1.10 La metralleta del comando (`METRALLETA`)

El conductor (`CONDUC`, `MECANIC.ANM`). Con ella salen el polvo que hiere, sus chispas y lo que el polvo toca: la balsa se pincha o reparte el impacto ([vehiculos.md](vehiculos.md#la-balsa-pinchada-obs)).

#### Los datos del arma (obs.)

- **El conductor:** `auDisparar .ARMAS [ PISTOLA METRALLETA ] .MUNMETRA 100` en `MAPA0000` y en `MAPA0001`; verbo `IT_METRALLETA` en su `.INTERFACE` en las dos.
- **La tabla de armas** (`0x7501e0`, registro 3):
  - alcance 400;
  - enfriamiento 10 ticks;
  - `+0x78` = 5 (lo que divide el contador);
  - `+0x7c` = el verbo 32;
  - `+0x70` = 0 (el tiro no se retrasa);
  - `DESENFUNDAMETRALLETA` y `DISPARAMETRALLETA`.
- **La tabla de verbos** (`IT_METRALLETA`, `0x7b2398`):
  - acción 40 (disparar);
  - `+0x38` = 1 como la pistola: **mientras corre, la pila enseña los demás verbos**;
  - `+0x74` = 0;
  - **sus cursores: `+0x78` = `0x1e` y `+0x7c` = `0x1f`**. Los de la pistola son `0x1c` / `0x1d` y los de la mirilla, `0x18` / `0x19`. `+0x78` es el cursor de donde se puede disparar y `+0x7c` el de donde no (el método 14, [disparo.md «las chispas del polvo»](disparo.md#19-el-cursor-se-puede-disparar-ahí-obs)).
- **Los cursores** (`FUN_006d5d10`; todos con un fotograma y en `CURSORES.WAD`):

| Cursor | Id | Imagen | Tamaño | Punto caliente |
| --- | --- | --- | --- | --- |
| `CUR_PISTOLA` | `0x1c` | `C_PIPA.RLE` (la pistola) | 31 × 21 | (0, 3) |
| `CUR_NPISTOLA` | `0x1d` | `C_NPIPA.RLE` (la pistola tachada) | 34 × 34 | (0, 11) |
| `CUR_PTOMIRA` | `0x1e` | `C_MIRA1.RLE` (la mira) | 17 × 17 | (8, 8) |
| `CUR_NPTOMIRA` | `0x1f` | `C_NMIRA1.RLE` (la mira tachada) | 34 × 34 | (16, 16) |

#### Lo que es igual que con la pistola (obs.)

`ClassAUDisparar` es una sola acción para todas las armas, y el índice del arma va en `+0x30`.

- **Empezar** (método 12, `FUN_00426040`):
  - `DESENFUNDAMETRALLETA` (en `MECANIC.ANM`, 2 fotogramas en 4 ticks, encadenada a `APUNTAMETRALLETA`);
  - `+0x104` = 4;
  - dice `NM`;
  - estado 1.
- **Los toques** (método 4):
  - a un elemento son el tipo de tiro **9** y a un punto, el **10** (`FUN_00427200` / `FUN_004272f0`);
  - apuntar es igual: el ángulo, el giro, 4 ticks de espera, ±5°;
  - en el estado 3 el toque solo gira;
  - **en el estado 5 los toques no llegan**: el método 4 no se llama, así que la ráfaga no se cambia ni se corta con un toque en el mapa.
- **La prueba** (`FUN_00426cf0`, caso 3):
  - exige que el arma esté habilitada y tenga munición (> 0);
  - después, `FUN_005d0ec0` (a un elemento) y `FUN_005d0f00` (a un punto) llaman a **las mismas `FUN_005d09a0` / `FUN_005d0b60` que la pistola, con alcance 400** (`0x6f7c28`);
  - pasa si la distancia 3D entre los puntos de tiro (o hasta el punto tocado) es ≤ 400 + 0,1 y la línea está libre por el SEC y el CHOQ;
  - si falla, `IM`, nada apuntado y estado 1;
  - **el método 14** (el cursor) hace esa misma prueba.
- **El disparo**, en el tick en que acaba la espera (`FUN_00427bd0`, estado 2):
  - el fogonazo **`DISPAROMETRALLETA`** (la cadena de `0x6dcf60`; solo la pistola y la metralleta lo sacan, `0x427cb6`) sobre el gráfico del bicho;
  - `FUN_0055fde0("DISPARAMETRALLETA", 1, 6, 1)`: velocidad 1, modo 6 («los modos de la petición»), una vez; 3 fotogramas en 6 ticks, **sin cadena**, con su punto caliente en el primero;
  - después, `FUN_004273e0(9 o 10)`.
- **Parar** (método 13): suelta la animación y dice `NM` si queda munición; si no, `IM`.

#### Armar la ráfaga: `FUN_004273e0`, tipos 9 y 10 (obs.)

- **9** (`0x4275a3`): si hay elemento (`+0x1a0`), `FUN_005d0250(elemento, 20.0, 5)` sobre la ráfaga (`+0x108`). Pase lo que pase, **estado 5** y vuelve.
- **10** (`0x4275e0`): `FUN_005cfdf0(&punto +0xf0, 20.0, 5, 0.0)` y **estado 5**.
- **No pasa por el final común**: ni el enfriamiento, ni el gasto de `+0x78` (lo gasta la ráfaga, abajo), ni el «objetivo 0, punto = su posición».
- 20.0 está en `0x6dcf1c` (la apertura del abanico, en grados); 5 es el `+0x78` del arma (las balas).

#### La ráfaga (`ClassAUDisparar+0x108`, obs.)

**El constructor** (`FUN_005cfbe0`, desde el de `ClassAUDisparar`):

- guarda en `[0]` el tirador;
- en `+4`, su generador aleatorio (`FUN_005c08f0`, sembrado con `bicho+0x14`);
- en `+0x48` crea **su sonido, `MET0`, tipo 3, a 0,75** (`FUN_005da6d0`);
- en `+0x3c` pone el tipo de bala: **2**, o **0** si el bando del tirador (`FUN_00559320`) es 1, el alemán;
- después llama a `FUN_005cf780(0)`: `+0x24` = 0, los ticks entre balas.

**Armar** (`FUN_005cfdf0(punto, apertura, n, dz)`):

- `+0x1c` = `+0x20` = `n & ~2 | 1` (impar: 5 → 5);
- `+0x08, +0x0c` = el punto menos la posición del tirador, en planta; `+0x10` = la `z` del punto;
- ese vector se gira **−apertura/2** (−10°); el giro por bala (`+0x14`, `+0x18`: seno y coseno) es **apertura / (n − 1)** = **5°**;
- `+0x2c` = 0; `+0x30..+0x38` = 0 (la velocidad del blanco); `+0x40` = `dz` (0);
- **arranca el sonido** (`FUN_005d9840(1)`): avisa una vez al oído (`[0x7812b4]`, `FUN_005d92c0`) y suena `MET0` en el tirador (`FUN_005d8140`).

**A un elemento** (`FUN_005d0250`):

- el punto es **la posición del elemento** (`+8..+0x10`: los pies, no el punto de tiro);
- después de armar, `+0x30..+0x38` = **lo que se ha movido en el último tick**: la posición de su simulador (`bicho+0x208` → `+0x10`) menos la anterior (`+0x24..+0x2c`).

**Cada tick del estado 5** (`0x427def`):

1. `b` = `FUN_005cf7a0`: hay tirador y la cuenta `+0x28` está a 0 (**este tick sale bala**).
2. `FUN_005d4100`. El vector `+0x08` += la velocidad del blanco: **la ráfaga sigue al blanco que se mueve**. Si quedan balas (`+0x20` > 0), mueve el sonido al tirador (`FUN_005da490`). Si la cuenta está a 0 (lo está cada tick, porque `+0x24` = 0), sale **una bala**:
   - el final es **la posición del tirador + el vector + un temblor** de `(rand() & 7) − 4` (de −4 a 3) en x y en y, con su propio generador (`FUN_005c0930`);
   - **la bala del medio** (cuando quedan `(n + 1) >> 1` = 3) va sin temblor;
   - la `z` es la del punto (`+0x10`);
   - `FUN_005d4080` elige por el tipo: 2 → **`FUN_005d1a00`** (la del comando, «la bala»), 0 → `FUN_005d2850` (la de los soldados), 1 → `FUN_005d3c70` (abajo);
   - queda una bala menos y el vector gira 5°.
   - Si ya no quedan, **para el sonido** (`FUN_005d9840(0)`: se lo quita al oído y deja de sonar) y devuelve 0.
3. Si devolvió 0 (la ráfaga ha acabado), **enfriamiento** de 10 (`+0x2c` del arma) y estado 3 (`0x427e83`).
4. Si no, y si salió bala (`b`):
   - el modo de la petición de animación del bicho pasa a 4 (`bicho+0x3a8`, «los modos de la petición») y la marca como cambiada (`FUN_0041d9a0` sobre `bicho+0x390`);
   - **gasta 1 de munición**, salvo con el truco `[0x781a38]`;
   - si queda menos de 1, **el verbo deja de estar disponible** (`FUN_0055ef40(32)`).

**Resultado:**

- Las cinco balas salen en los cinco ticks siguientes al del disparo, a −10°, −5°, 0°, +5° y +10° de la dirección al blanco y a su distancia en planta. La del medio va exacta.
- **La quinta no gasta**: sale en el tick en que la ráfaga devuelve 0, y ese tick salta al enfriamiento antes del gasto. Así que **una ráfaga gasta 4**.
- Con 100 balas, el contador (munición / 5, división entera) empieza en 20, pero da para **25 ráfagas**:
  - tras la 24.ª quedan 4: el contador marca 0, pero el verbo sigue disponible y **se ve** (`FUN_005def30` solo mira la disponibilidad, [verbos.md](verbos.md));
  - la 25.ª gasta esas 4 y deja el verbo no disponible;
  - en el estado 1 siguiente, sin munición, la acción para (método 13) y dice `IM`.

#### La bala (`FUN_005d1a00`, obs.)

Llena el registro del tiro ([disparo.md «la bala»](disparo.md#15-el-tiro-de-pistola-obs)) y lo resuelve con `FUN_005d18b0`. La de los soldados (`FUN_005d2850`) es igual salvo en lo que marca la tabla:

| Campo | Bala del comando (`FUN_005d1a00`) | Bala del soldado (`FUN_005d2850`) |
| --- | --- | --- |
| `+0x04..` origen | su punto de tiro (`FUN_005cfb20`) | igual |
| `+0x10` elemento | **0** | 0 |
| `+0x14..` final | el punto de la bala, acortado por la línea (SEC y CHOQ, sin buscar elementos) | igual |

**La altura del final** (`FUN_005d1a00` y `FUN_005d2850` con un tercer argumento, el alto): la bala acaba en el punto que le dan y la línea se prueba hasta ese punto más el alto; si choca, el final vuelve por la recta hacia el punto, en la misma fracción. La del comando lleva alto 0 (`FUN_005d4080`) y el punto de la ráfaga, que en un elemento son sus pies. La del soldado (`FUN_004fd660`) lleva **los pies del blanco** (`+0x10` de su bicho) y el alto de su volumen (`+0x58`), o el punto tocado y 0. **Así el polvo cae a los pies, dentro del cilindro del que estaba allí.**
| `+0x20` bando del polvo | **−1** (cualquiera) | **2** (solo aliados) |
| `+0x24` tipo / `+0x28` potencia | 0 / 0 (no hay impacto directo) | 0 / 0 |
| `+0x2c` potencia del polvo | **100** | 30 |
| `+0x30` `PING` | 0 | 0 |
| `+0x34` ruido del disparo | **1**: tipo 3, código **`MET1`** | 0 |
| `+0x38` sonido del disparo | 0 (suena el `MET0` de la ráfaga) | 0 |
| `+0x44` ha fallado | 1 | 1 |
| `+0x48` el polvo hiere una vez | **1** | 1 |
| `+0x4c..+0x58` efecto | `DISPFALL`, `ANDAR`, 5, 5 | igual |

**El efecto del fallo.** `FUN_005d18b0` llama a `FUN_005d1380(tirador, +0x20, +0x2c, +0x48, +0x24, +0x4c, +0x58, +0x54)`, con el punto en `ecx` y la secuencia en `edx`.

Crea **un bicho nuevo** (`ClassBicho`, `FUN_0055ca10`) en el final:

- en su sector (`FUN_00612b50`), en la lista de nombres (`FUN_006199f0`) y en la de ejecución (`FUN_006195e0`);
- su volumen de ordenación es `FUN_00558d40(40, 10)`.

Le da dos acciones:

1. **`ClassAcPuff`** (`FUN_005d06b0`, prioridad 100), siempre. Su `FUN_005d0840` le pone el gráfico `DISPFALL` con `ANDAR` (modo 6, una vez) y **copia la duración de esa secuencia en `+0x3c`**. Si la potencia es > 0, además:
   - la potencia (`+0x2c`), «una vez» (`+0x28` = el `+0x48`), el tipo (`+0x30` = el `+0x24`), el bando (`+0x34` = el `+0x20`) y quién (`+0x40` = el tirador);
   - un volumen de colisión de 5 × 5 (`FUN_005d01a0`) y el bit 1 de `+0x228` (`FL_NOSOLIDO`);
   - la lista de la física (`FUN_00619830`).
2. **`ClassAcPSChispas`** (`FUN_00521070`, prioridad 50), siempre: «las chispas del polvo».

**El bicho del polvo no tiene bando:** el constructor de `ClassBicho` deja a 0 `+0x108` y `+0x10c` (`xor ebx, ebx` → `0x55cbc0`, `0x55cbc6`). Tampoco tiene motor (`+0x208` = 0), así que no busca contactos: lo encuentran los que sí los buscan.

#### Cuánto dura el polvo y cuándo hiere (obs.)

**`ClassAcPuff`** (vtable `0x6f7bf8`):

- **Tick** (`FUN_005d0000`). Mientras no ha acabado (`+0x38` = 0):
  - la cuenta `+0x3c` baja 1 y manda `MSGA_CHISPAS_ON` a su bicho;
  - cuando la cuenta queda por debajo de 0: `+0x38` = 1, `MSGA_CHISPAS_OFF` y `MSG_DESTRUIR` (encolado: `FUN_00616450` → `FUN_00615ef0`).
  - Con `DISPFALL` / `ANDAR` (8 ticks, el `MISS_DUST` del port), **el polvo vive 9 ticks de acciones**.
- **Mensajes** (`FUN_005cf960`). Solo atiende `MSGA_COLISION_DINAMICA`, el aviso de contacto de la física ([obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)). Si le queda potencia y el bando del otro (`FUN_0040893b`) es el suyo, o el suyo es −1:
  - manda **`MSGA_IMPACTO`** (`FUN_00587990`) al otro, con quién, tipo y potencia;
  - con «una vez», la potencia pasa a 0: **hiere solo al primero que le llega**, aunque a ese el impacto no le haga nada.

**El orden del tick.** `FUN_0059bf40` llama al frame (`FUN_0059bad0`) y después a `FUN_00619630`:

1. **la física** (`ClassEngineJuego` método 3, `FUN_005926a0` → `FUN_004406a0`);
2. **las acciones** (método 6, `FUN_005977f0`), que recorren la lista activa de ejecución (`mundo+0x1e8`, sus datos en `+0x1f8`);
3. **`FUN_00619630`** pasa a la lista activa lo que entró durante el frame.

Las listas:

- `FUN_006195e0` mete en una lista **aparte** (`mundo+0x200`; reaprovecha un hueco si su `+0x214` dice que los hay). Lo que nace en las acciones de un tick no se ejecuta en ese tick.
- La lista de la física (`FUN_00619830`, `mundo+0x218`) lo toma en el acto.

**Así, el polvo de una bala que sale en las acciones del tick N:**

1. está en la física de los ticks N + 1 a N + 9, con todos ya movidos (la pasada de contactos va después de mover a todos);
2. sus acciones de N + 1 a N + 9 bajan la cuenta, y la de N + 9 lo destruye. **Inf.**: el mensaje encolado se entrega al final de ese tick, antes de la física de N + 10.

**Hiere una vez, al primero que lo toca en la física de los 9 ticks siguientes a la bala.** Un soldado que entra andando en el polvo dentro de ese tiempo también recibe la bala.

**El orden entre varios que lo tocan a la vez** es el de la lista de la física: la segunda pasada de `FUN_004406a0` recorre `mundo+0x218` en orden, y cada uno con simulador prueba sus contactos. La lista se llena en el orden de carga del MIS, y lo que entra después ocupa el primer hueco libre o va al final.

#### A quién llega el polvo (obs., salvo donde se dice)

En la pasada de contactos solo buscan contactos **los bichos con simulador** (`bicho+0x208` → `+0x14`) cuyo método 4 da la fase `0x10`, contra los de la rejilla de la física. `SimPeaton`, `SimObjeto`, `SimAutoOrg`, `SimLancha` y `SimBalsa` dan `0xff` (`0x435080` y `0x460aa0`):

- `SimObjeto` lo crea el método 2 de `MotorObjeto` (`FUN_0044bc40` → constructor `FUN_0045fc60`, puesto en `motor+0x14` por `FUN_0045a0a0`);
- `SimBalsa`, el método 14 de `MotorBalsa` sobre el agua.

El contacto (`FUN_0043f4a0` / `FUN_0043e170`) es contra el volumen del polvo, un cilindro de radio 5 y alto 5 con el pie en el final de la bala:

- **las alturas se solapan**, con el que busca de primero (el volumen de `esi+0x18`, el suyo) y el polvo de segundo (`ebx`, el del otro; `0x43f880`–`0x43f8e2`): `z polvo ≤ z otro + alto otro` y `z otro < z polvo + 5`. La prueba no es simétrica (`FUN_0043e170`: el pie del segundo no más alto que lo alto del primero, el pie del primero por debajo de lo alto del segundo), y el polvo no tiene simulador, así que nunca es el primero: **un polvo en lo alto de un cuerpo lo toca** (el de la torreta de la lancha nace ahí, [vehiculos.md](vehiculos.md#la-torreta-actorreta-observado));
- **en planta, contra un cilindro:** `d² < (5 + r)²`;
- **en planta, contra un polígono** (el camión): círculo contra polígono.

| Quién (macro, `.LISTAS`) | Simulador | Qué le hace el `MSGA_IMPACTO` de tipo 0 (`DISPARO`) |
| --- | --- | --- |
| Personajes | `SimPeaton` | daño: `SD` o `DI` en un comando, `HERIDO1` y `HERI` en un soldado ([muerte.md](muerte.md)) |
| **Barril** (`BARRIL`: `MotorObjeto .EXPLOTA 1`, `[ CHOC SELE ]`) | `SimObjeto` | **estalla**: `DISPARO` pasa la prueba de [explosiones.md §1.1](explosiones.md#11-los-tipos-de-impacto-obs) |
| **Bomba** (`BOMBARET`: `MotorObjeto .EXPLOTA 1 .FIJO 1`, `[ EJEC CHOC SELE ]`) | `SimObjeto` | **estalla en el tick siguiente** (`FUN_004e4e60`: sin explotar, si el tipo pasa `FUN_004d5e50` o `FUN_004e44a0`, estado 2 y contador = retardo). `DISPARO` pasa la primera |
| **Camión** (`MotorAuto`, `[ EJEC CHOC VISI SELE ]`) | `SimAutoOrg` | **un tiro de sus 30** (`ReceptorImpactosVeh`, `DISPARO` 30) |
| **Balsa a flote** (`ZODIAC`, `[ EJEC CHOC SELE VISI ]`) | `SimBalsa` | **se pincha si está vacía; si no, reparte el impacto entre los que van dentro** ([vehiculos.md](vehiculos.md#la-balsa-pinchada-obs)) |
| Lancha | `SimLancha` | nada: no tiene `acMuerte` ni receptor |
| Cepo (`CEPO`: `MotorObjeto .FIJO 1`, `[ EJEC CHOC SELE ]`) | `SimObjeto` | nada. `ClassAcCepo` (`FUN_004f35d0`) no atiende `MSGA_IMPACTO`, y con el contacto del polvo no salta, porque el polvo no tiene bando («la bala»). Gasta el polvo, porque el polvo sí lo ve como contacto y le manda el impacto |
| Señuelo (`SEGNUELO`: `MotorObjeto .FIJO 1`, `[ EJEC CHOC VISI SELE ]`) | `SimObjeto` | nada: `ClassAcSegnuelo` (`FUN_005289d0`) no atiende `MSGA_IMPACTO`. Gasta el polvo |
| Barrera | — | nada: solo se pone en marcha con `ATROPELLO` ([explosiones.md](explosiones.md)) |

No le llegan:

- los que salen de la lista de la física: el cuerpo, el camuflado y el que va en un vehículo (`FUN_005375c0`);
- **inf.**, el que está dentro de una casa y el barril que alguien lleva, que tampoco está tumbado, como ya hace el port;
- las casas del MIS: entran en la lista, pero no tienen simulador, y el polvo tampoco, así que nadie mira el contacto entre ellos;
- las casas y los árboles del VOL, que no están en la lista.

**Así que la metralleta del comando hiere con 100, sea del bando que sea, al primero que esté donde cae cada bala o pase por allí en los 9 ticks siguientes:**

- un soldado (energía 100) cae de una bala, y también puede caer un compañero;
- un barril o una bomba estallan;
- el camión cuenta un tiro;
- la balsa se pincha o reparte.

La bala del medio cae en los pies del blanco, y las demás, a `d · sen 5°` y `d · sen 10°` de él (a 200: unos 17 y 35), más el temblor. Un blanco quieto recibe la del medio, y las de los lados, si le caen a menos de 5 + su radio.

#### Las chispas del polvo (obs.)

`FUN_005d1380` rellena un registro de `ClassAcPSChispas` (`DAT_007b1190`, `0x30` bytes; los campos son los de su lector, `FUN_00520740`). Lo pone en marcha con un sistema (`FUN_00521900(registro, 1)`): un `ClassFireBolt`, el mismo de las chispas de los escombros ([explosiones.md §1.14](explosiones.md#114-las-chispas-classacpschispas-obs)).

| Campo | Offset | Escombros del camión | Polvo de un tiro |
| --- | --- | --- | --- |
| `POS` | `+0`, `+4` | 0, 0 | 0, 0 |
| `GRAV` | `+8`, `+0xc` | 0, `g` | 0, **`g` = `rand() % 400 / 1000 + 0,2`** |
| `ANG` | `+0x10` | −90 | −90 |
| `COLOR` (tres `short`) | `+0x14`, `+0x16`, `+0x18` | 255, 200, 96 | **según el suelo** (abajo) |
| `NPARTICLES` | `+0x1c` | 32 | **16** |
| `ANGRAND` | `+0x20` | `rand() % 60 + 10` | `rand() % 60 + 10`; **en el agua, `rand() % 10 + 10`** (si el rojo es 0) |
| `POSRAND` | `+0x24` | 1 | 1 |
| `PARTICLETYPE` | `+0x28` | `DPIXEL` | 3 (el valor por defecto del lector) |
| `PARTICLELIFE` | `+0x2c` | 32 | 32 |

`g` se saca antes que `ANGRAND`, con el `rand` de la CRT. **El color** sale del tipo del sector bajo el polvo (`FUN_00612b50`; `[esp+0x14]` en `0x5d1526`):

| Sector | Color (R, G, B) |
| --- | --- |
| 1 o 3 (agua) | (0, 150, 160) |
| 2 (nieve o arena), con `.SNOW` ≠ 0 en `.GESTORMAPDRAW` (`[mundo+0x1448]+0x20`, `FUN_0057c6a0`; 1 si falta, como en `MAPA0000` y `MAPA0001`) | (200, 190, 210) |
| 2, con `.SNOW 0` | (176, 148, 104) |
| los demás | (196, 93, 0) |

**Cuándo nacen:**

- el tick del polvo le manda `MSGA_CHISPAS_ON` cada tick: en marcha, nacen 4 ticks de cada 5, hasta 5 por tick;
- al acabar le manda `MSGA_CHISPAS_OFF`, y `MSG_DESTRUIR` se lleva el bicho.

**Inf.**: se lleva también su gráfico y sus sistemas, así que las chispas se van con el polvo, a los 9 ticks.

Es igual en todo tiro que falla: también en el de pistola, el de fusil y la bala de los soldados.

#### Sonido y ruido (obs.)

- **`MET0`** (`METRALL0.WAV`, 0,37 s; «metralleta de mano», ya en `EFFECTS`), a 0,75 en el tirador. Es el sonido de la ráfaga (`+0x48`, un sonido unido al tirador): empieza al armarla (`FUN_005d9840(1)` → `FUN_005d8140`), la sigue (`FUN_005da490`) y **se corta** al acabar (`FUN_005d9840(0)`, cinco ticks después: 0,25 s).
- **Para el oído:** el `MET0` de la ráfaga mientras suena y un `MET1` (tipo 3) por bala, en el origen. Nadie oye todavía.

#### Animaciones, gráficos y los modos de la petición

| Qué | ANM | Secuencia |
| --- | --- | --- |
| Desenfundar | `MECANIC` | `DESENFUNDAMETRALLETA`, 2 fotogramas en 4 ticks, encadenada a `APUNTAMETRALLETA` |
| Apuntar | `MECANIC` | `APUNTAMETRALLETA`, 1 fotograma (2 ticks) |
| Disparar | `MECANIC` | `DISPARAMETRALLETA`, 3 fotogramas en 6 ticks, **sin cadena**, con punto caliente en el primero (hacia el este, (11, −20)) |
| Fogonazo | `DISPARO` | `DISPAROMETRALLETA`, 8 direcciones, 3 fotogramas en 4 ticks |
| Polvo | `DISPFALL` | `ANDAR` (el de la pistola, 8 ticks) |
| Balsa pinchada | `BARCA` | `PINCHAR`, de una vez, 10 ticks |

No hay secuencias de metralleta agachado.

**El modo de la petición de animación** (`bicho+0x3a8`, el tercer argumento de `FUN_0055fde0`; la petición va de `+0x390` a `+0x3dc`). Por sus llamadas (obs.):

- 2, las continuas: `ANDAR`, `BUCEAR`, `LLEVABARRIL`, `COGEBARRIL`, `LLEVARMUERTO`; también la de quedarse quieto en un fotograma (`FUN_0041e2f0`, velocidad 0);
- 6, las de una vez hacia delante: `CAMUFLARSE`, `PONEBOMBA`, `SACACUCHILLO`, `ESCALAR_EMPIEZA`, `DISPARAMETRALLETA`;
- `0xa`, las de una vez hacia atrás: `PONEBOMBA` al recogerla, `AGACHARSE` al levantarse.

El 4 solo lo pone la ráfaga, en cada bala. **Inf.**: el 4 es el bit de «hacia delante» sin el 2, y con él la animación de disparar sigue sin volver a empezar. La duración no cambia (`FUN_0055a700` solo se llama al pedirla).

#### Lo que no aplica (obs.)

- **Disparar desde un vehículo** (`bicho+0x138` en la línea): ni la pistola ni la metralleta tienen `BPERMITIDOENVEHICULOS` (solo `IT_MIRILLA` e `IT_TRAJEBUZO`, [verbos.md](verbos.md)). A bordo, la pila es la del vehículo.
- **La munición que se recoge** (`CAJAMETR`, `FLAGSRECOGER FL_METRALLETA`, `MSGA_RECOGE_ARMA`): no aparece en `MAPA0000` ni en `MAPA0001`.
- **La bala de tipo 1** (`FUN_005d3c70`): un tiro con alcance 400 (`FUN_005cf680`) que busca un elemento en la línea y solo levanta polvo con potencia (100) si lo encuentra. El constructor de la ráfaga solo pone el tipo 2 o el 0, así que la ráfaga del conductor no lo usa. La usa el nido de ametralladora con un comando sentado ([nido.md](nido.md)).

## 2. Lo que hace el port

### 2.1 La maquinaria común ([src/sim/shot.ts](../../src/sim/shot.ts))

Pura, para todas las armas:

- **`ShotRecord`**: el registro de §1.5 sin los campos de los callbacks: `{ shooter, from, to, hit, impact: { type, power }, noise, sound, missEffect, ping, puff }`. `ping` es el `+0x30`: si falla, el ruido `PING` en el final (la pistola de los comandos y el nido que lleva un comando). `puff` (`Puff`: `{ power, type, side, once, from }`) es lo que hiere el polvo: null en la pistola y el fusil; `side` null es el −1 del original, cualquiera.
- **`WeaponShot`**: lo que cada arma escribe en él (alcance, impacto, ruido, sonido, efecto del fallo). `PISTOL_SHOT`: 300, tipo 0 y potencia 40, ruido 3 `PIPA`, `PISTOL_SOUND` (`PIPA` a 0,75) y `DISPFALL` / `ANDAR`.
- **`shotPoint(u)`**: `(x, y, z + height)`. `Unit.height` es la `.H` del `.VOLCOLISION`, la de los ojos de la vista.
- **`shotLine(mesh, obstacles, from, to, fromSector)`** → `{ clear, t }`: la traza de §1.6, partes 1 y 2. El recorrido por sectores es suyo (no es `traceSegment`, la de andar): **no le importa si el sector se pisa ni el agua**, solo las aristas sin vecino, los vecinos con `0x10` (`sectorVisionFlags`, como el cono) y la altura del suelo, la mayor de los dos planos en la arista, frente a la de la recta. El CHOQ, con `ObstacleField.segmentFirstHit`: la primera fracción en la que el segmento pasa sobre la forma en planta **y** entre su base y su tapa. **Nuestro:** la prueba extra de `FUN_00611840` no se hace (ningún sector de `MAPA0000` ni de `MAPA0001` tiene los bits `0x10000` ni 2), y una arista sin vecino para siempre (la excepción del bit 2 tampoco se da).
- **`clampToRange(from, to, range)`** (`FUN_005cf680`) y **`shotBlocked`** (la prueba de `FUN_00426cf0`: `range`, `line` o nada).
- **`aimShot`**: llena el registro como `FUN_005d2c70` (con elemento) y `FUN_005d2e80` (sin él): la línea acorta el final y quita el elemento; el alcance, igual.
- **`aimShot`** con `sees` (los soldados): viéndolo, alcanza sin trazar; sin verlo, la línea acorta y no alcanza a nadie. Sin `sees` (la pistola de los comandos), como antes.
- **`RIFLE_SHOT`** (sin alcance, `range: null`; tipo 0, potencia 30; `FUSL`; `RIFLE_SOUND` a 0,75; `DISPFALL`) y **`SOLDIER_PISTOL_SHOT`** (igual con `PIPA`).
- **`bulletShot`**: la bala de la metralleta de los soldados, a los pies del blanco con la línea hasta su alto (`height`), y su polvo `{ 30, tipo 0, bando 2, una vez }`. **`commandoBullet`**: la del comando, hasta el punto de la ráfaga, sin elemento, con el ruido `MET1` y su polvo `{ 100, tipo 0, cualquiera, una vez }`. `SMG` = `{ RANGE: 400, COOLDOWN: 10, ROUNDS: 5, SPREAD: 20 }`.
- **`resolveShot(sink, record)`**: los cuatro pasos de `FUN_005d18b0`; el efecto del fallo lleva el `puff`. Los ruidos (pasos 1 y 3) van al canal de [ruidos-eventos.md](ruidos-eventos.md); quién los oye está allí.

### 2.2 La acción (`PISTOLA`, `MIRILLA` y `METRALLETA` en [src/sim/world/verbs/guns.ts](../../src/sim/world/verbs/guns.ts))

- **El uso `held`** (`VerbUse`): se empieza al tocar el verbo; **mientras corre, los toques en el mapa son sus objetivos**; tocarlo otra vez lo deshace. `PISTOLA`, `MIRILLA` y `METRALLETA` son `held`; `ARPON` y `GRANADA` siguen siendo *stubs* `target`. **Nuestro**: el original cambia de arma dentro de la misma acción; aquí, pasar de una a la otra es lo de cualquier verbo: guarda una y saca la otra.
- **La acción** es la `VerbAction` del verbo, en la fase `hold`, con `state` = `+0x28` (`GUN_STATE`: 0, 1, 2, 3 y 5, la ráfaga), `ticks` = `+0xec`, `angle` = `+0xe8`, `unit` u `object` = el elemento objetivo y `weapon` = `{ drawing, cooldown, shot, point, burst }` (`+0x104`, `+0xfc`, `+0x2c`, `+0xf0`, `+0x108`). Lo de cada arma, en `GUNS` (alcance, enfriamiento, sus tres secuencias, su fogonazo, si lo tiene, y su tiro, `WeaponShot`; sin él, la ráfaga); las constantes de la pistola, en `PISTOL` (`RANGE` 300, `POWER` 40, `IMPACT_TYPE` 0, `COOLDOWN` 1, `AIM_TOLERANCE` 5, `AIM_WAIT` 4).
- **Las funciones** son las mismas para las tres (`startGun`, `aimGun`, `stepGun`, `fireGun`, `putGunAway`). Lo del rifle, en [mirilla.md §3.2](mirilla.md#32-ficheros). Lo de la metralleta:
  - **el disparo** (`fireGun`): la prueba con alcance 400; el fogonazo `DISPAROMETRALLETA` en el punto caliente de `DISPARAMETRALLETA`; arma la ráfaga (`armBurst`: 5 balas, el vector a los pies del elemento o al punto girado −10°, 5° por bala, y lo que el blanco se movió); `u.sound` = `MET0` (`SMG_SOUND`); estado 5. `lastShot.outcome` = `burst`. En el estado 5 los toques no hacen nada.
  - **la ráfaga** (`stepBurst`), un tick por bala desde el siguiente: el vector más lo que se movió el blanco, el temblor (`(r & 7) − 4`, con su generador sembrado con el tirador y el tick; nada en la del medio), `commandoBullet` y `resolveShot`; una menos y gira 5°. Sin balas, `u.sound` = null, 10 de enfriamiento y estado 3, sin gastar; si no, gasta 1 (`spendRounds`; por debajo de 1, el verbo deja de estar disponible). **Nuestro**: lo que se movió el blanco es lo del tick anterior para todos (`WorldState.moves`): en el original la física mueve a todos antes de las acciones; aquí cada uno se mueve en su turno.
  - **sin munición**, en el estado 1 para con `IM` (`putGunAway`). El verbo se ve con el contador a 0 mientras esté disponible (`verbVisible`).
- **El polvo** (`World.dusts`, `Dust`: `{ id, at, sector, born, until, puff, sparks }`): lo crea el efecto del fallo de cualquier tiro (`makeDust`), en el sector bajo el final, con sus chispas (`dustSparks` y `createSparks`, del color del suelo; la opción `snow` del mundo es el `.SNOW` de `.GESTORMAPDRAW`, 1 en las dos misiones, que no lo traen). Está de `born + 1` a `until` = `born + 9`. **La pasada de contactos** (`touchDusts`, después de `touchOthers`, con todos movidos): el cilindro de 5 contra cada candidato (`blastAround`, con el candidato de primero), en este orden (**nuestro**: el original sigue su lista de la física): los personajes de la física (`inPhysics`), los barriles y bombas tumbados, el camión, la balsa en el mapa, los cepos y señuelos. Al primero de su bando (o cualquiera, con `side` null), `dustHit`: el personaje, `impact`; el barril, `impactBarrel`; la bomba, `impactBomb`; la balsa, `impactRaft`; el camión, `hitVehicle`; el cepo y el señuelo, nada. Con «una vez», el polvo se gasta. Su tick (`stepDusts`) mueve las chispas y lo quita en `until`.
- **Empezar** (`startGun`): suelta el barril o el cuerpo que lleve (`takeOver`, como cualquier verbo), para la marcha (**inf.**: la acción toma el motor con su `.CARISMA`), `DESENFUNDAPISTOLA`, `drawing` = lo que dura en su ANM (6 en el boina verde, 4 en los demás), dice `NM`, estado 1. **Agachado, se levanta en el acto** (`clearCrouch`, sin transición: `FUN_0055fde0`, [mirilla.md §1.2](mirilla.md#12-sacarla-y-guardarla-a-pie)), y al guardarla sigue de pie.
- **Los toques** (`aimGun`): la orden `{ type: 'verb', verb: 'PISTOLA', target }` con la pistola fuera es apuntar; sin objetivo, guardarla. Con `target.object` o `target.unit` que sean blanco («A quién», abajo; **nuestro**: él mismo no, entonces es el punto), apunta al elemento; si no, al punto, con la altura del suelo allí. Ángulo, giro pedido (`turnTo`, 45° por tick como siempre), `ticks` = 4 y, si no está en el estado 3, el tiro pendiente y estado 2. En el estado 3, solo gira. Con la pistola fuera, `moveTo` no hace nada (la acción no tiene "ir a").
- **El tick** (`stepGun`): desenfundando, solo cuenta; en el 2, la espera del giro (±5° o 4 ticks) y `fireGun`: la prueba (`shotBlocked` entre los puntos de tiro, o hasta el punto tocado); sin tiro, `IM` y estado 1; con él, el fogonazo, `DISPARAPISTOLA`, el registro (`aimShot`) y `resolveShot`; estado 3 con 1 de enfriamiento; dos ticks después del tiro, 1. La pistola no gasta. **Nuestro:** si el elemento ya no está (lo han cogido o lo llevan a cuestas), `IM`.
- **La pose con la pistola fuera** (**nuestro**: el port no sigue las cadenas de los ANM): al acabar `DESENFUNDAPISTOLA` y `DISPARAPISTOLA`, o el `HERIDO1` de un impacto, pide `APUNTAPISTOLA` y la mantiene mientras corre. No hay secuencias agachado: al sacarla ya se ha levantado.
- **Parar** (`putGunAway`): el verbo otra vez, otro verbo o un cambio que cancele los verbos: suelta la pose, `NM` si le queda munición (la pistola siempre tiene) e `IM` si no; corta el `MET0` si sonaba; estado 0, fin. Al morir, `die` la suelta sin decir nada.
- **A quién** ([mirilla.md §1.5](mirilla.md#15-a-quién-se-le-puede-dar), igual para todas las armas; [aimable.ts](../../src/sim/world/verbs/aimable.ts)): lo que encuentran los cursores de las armas (el bit 1 de `bicho+0x234`, que dan sus acciones: `AIMABLE_ACTIONS` en [objects.ts](../../src/sim/objects.ts)): un soldado vivo; un compañero vivo (recibe el daño y dice `SD`, o `DI` si muere); los barriles, las bombas, el camión y el nido (con un alemán sentado, él y no el nido). **Lo demás es suelo**, y el tiro levanta el polvo ahí: los que mueren y los cuerpos, la balsa, el señuelo, el cepo, las escaleras, la lancha, el camión desde que revienta y quien va en un vehículo o una casa. A un barril, el impacto de tipo 0 lo revienta en su tick siguiente (`impactBarrel`, [explosiones.md](explosiones.md#15-el-barril-acbarrilexpl-obs)). Al camión le cuenta uno de sus 30 (`acExplotaVeh`, [explosiones.md §1.10](explosiones.md#110-los-vehículos-que-revientan-acexplotaveh-obs)). La bomba estalla en su tick siguiente (`impactBomb`).
- **Lo que sale para el motor:** el sonido con `takeSounds` (`PIPA` a 0,75 en el origen; el `HERI` del herido ya sale de `impact`) y el `MET0` de la ráfaga en `u.sound`; el fogonazo y el polvo en **`World.flashes`** (`{ id, anim, sequence, x, y, z, angle, tick, ticks, shooter?, muzzle? }`), que se vacía sola cuando acaba cada secuencia (4 y 8 ticks, por el tick del mundo); las chispas en `World.dusts`; y `World.lastShot` (`{ tick, shooter, target, outcome }`: `hit`, `miss`, `burst`, `range` o `line`) para el panel.
- **Las preguntas del motor:** `weaponBlocked(id, target)` (la prueba del tiro al objetivo del toque: `range`, `line` o null), `weaponReady(id)` (el toque sería un tiro: estado 1 o 2) y `firing(id)` (sigue el tiro que apuntó: apuntando, en ráfaga o con su `DISPARA…` sin acabar).

### 2.3 Los soldados ([src/sim/soldierGun.ts](../../src/sim/soldierGun.ts))

- **`GunState`** con los campos de §1.8; `entityGun` ([entities.ts](../../src/formats/entities.ts)) lee `.TIPOARMA` y la recarga del `AcDisparar` (`TIEMPORECARGA` o, **nuestro**, `TIEMPO_RECARGA`; 15 sin ella). `BAP2` y `BANPE2` llevan fusil; en las dos misiones ningún soldado con cerebro lleva metralleta.
- **Los mensajes**: `aimAt`, `fireOn`, `fireAt`, `aimOff`, `fireOff`, que manda el cerebro ([brain.ts](../../src/sim/brain.ts)). Al perder el objetivo, el de AcBap2 guarda el arma (`APUNTAR_OFF`, método 14) y va a mirar donde apuntó; el de AcBap (`BAP1`, `BANPE1`) dispara al suelo donde apuntó: `fireAt`, en el estado 0x10, 10 ticks ([soldados.md](soldados.md#girarse-alto-y-disparar)).
- **`stepGun`**, después del cerebro, en `see`: el orden del tick de §1.8. Las animaciones van a `Unit.pose` (como la de la pistola de los comandos), salvo mientras le dura un `HERIDO1`; dispara quieto (`held`) y girado. **Nuestro:** `rand()` es un generador por soldado sembrado con su nombre (`footprintSeed` / `nextRandom`, como las pisadas): los tests no dependen del orden.
- **El tiro** (`soldierShot`): acierta si el objetivo está en su `Unit.sight` de este tick. **Nuestro:** el fogonazo del fusil es el de la pistola (`DISPAROPISTOLA`), en el punto caliente de su `DISPARAR` (`Flash.muzzle`), hasta encontrar el suyo.
- **La metralleta**: `MET0` por ráfaga, una bala cada dos ticks con `bulletShot` (a los pies del blanco) y el fogonazo `SMG_FLASH` (`DISPAROMETRALLETA`). Su polvo es el de §2.2: hiere con 30 al primer aliado que lo toque en los 9 ticks siguientes.
- **El daño**: `World.impact`, como la pistola: el comando dice `SD` (o `DI` y muere, [muerte.md](muerte.md)). Cuatro tiros de 30 matan a uno de 100. Muerto, deja de ser un enemigo ([vision.md](vision.md#la-detección-observado)) y el soldado deja de dispararle.
- **El sonido**: `FUSL` → `FUSIL.WAV` y `MET0` → `METRALL0.WAV` en `EFFECTS`, a 0,75 en el tirador.

### 2.4 El motor

- **El toque** ([src/engine/game/gameSession.ts](../../src/engine/game/gameSession.ts), `shotOrders` en [unitPick.ts](../../src/engine/game/unitPick.ts)): si alguno de los seleccionados tiene un arma en marcha (`weaponOut`: `PISTOLA`, `MIRILLA` o `METRALLETA`), **cada toque en el mapa es un disparo de cada uno de ellos, con su arma**, antes que seleccionar un comando, el ojo, el uso de un objeto o andar; un verbo armado va antes (tocar, por ejemplo, la mano y luego el mapa usa la mano, que guarda la pistola). El objetivo (`shotTarget`): de los personajes y objetos bajo el dedo que son blanco (§2.2), sin contar al tirador, el de más delante (mayor `y`); lo que no lo es no tapa a lo que hay detrás. Y el punto en el suelo. El doble toque no cambia nada. Arrastrar y pellizcar siguen moviendo la cámara.
- **La pila:** `PISTOLA`, `MIRILLA` y `METRALLETA` se tocan como un inmediato (orden `verb` sin objetivo) y no se arma; mientras corre se ve marcada, como un verbo armado, y la pila enseña los demás verbos.
- **Los efectos** ([src/engine/game/flashLayer.ts](../../src/engine/game/flashLayer.ts)): una capa por encima de los personajes (**nuestro**: sin ordenar con ellos). El fogonazo, `DISPAROPISTOLA` de `DISPARO.ANM` en la dirección del tirador, en el **punto caliente** de `DISPARAPISTOLA` de su ANM (**inf.**); el de la metralleta, `DISPAROMETRALLETA` en el de `DISPARAMETRALLETA`; el polvo, `DISPFALL` / `ANDAR` en el final del tiro, una vez, y sus chispas, píxeles de 2 × 2 de su color, como las de los escombros. Sus sprites, con el bit 1 de los `flags`, se suman a lo de detrás (`blendMode` `add`), lo mismo que supone el visor para los tiles `L` (abierto).
- **El sonido:** `PIPA` en `EFFECTS` ([src/audio/effects.ts](../../src/audio/effects.ts)) → `PISTOLA.WAV`, que `pnpm convert:audio` restaura en `assets/audio/effects/`.
- **El conversor** ([tools/elements.ts](../../tools/elements.ts)): con alguna entidad con `auDisparar` cuyas `.ARMAS` traen `PISTOLA`, añade `DISPARO` y `DISPFALL`, **solo con las secuencias que se pintan** (`extraSequences`: `DISPAROPISTOLA`, y `DISPAROMETRALLETA` si alguien dispara la metralleta, y `ANDAR`): `DISPARO.ANM` entero lleva los fogonazos de los vehículos, con 48 direcciones.
- **Las marcas del toque** (§1.9; **nuestro**: con el dedo no hay cursor; la mirilla no las deja, tiene su lente, [mirilla.md §3](mirilla.md#3-para-el-port)): en el toque, antes de mandar los tiros, el motor pregunta a la simulación por cada tirador (`weaponBlocked`, `weaponReady`) y deja en el píxel del toque, con las demás marcas ([tapMarks.ts](../../src/engine/game/tapMarks.ts): `shotMarks`, `gunMarkHolds`), el cursor de su arma (`GUN_CURSORS`): **el de «no»** (`CUR_NPISTOLA`, `CUR_NPTOMIRA`) a los que no pueden, fuera de alcance o con la línea tapada, hasta su siguiente marca, hasta que dejan de estar seleccionados o guardan el arma; **el de «sí»** (`CUR_PISTOLA`, `CUR_PTOMIRA`) a los que pueden y cuyo toque es un tiro, mientras dura ese tiro (`firing`). Enfriando o en la ráfaga, el toque no deja marca ni quita la que había. Sin la marca de destino. Si el blanco se mueve entre el toque y el tiro, manda la prueba del tiro, y la voz (`IM`) es la suya.
- **El panel de depuración:** el estado del arma del comando seleccionado (desenfundando, con el arma fuera, apuntando, ráfaga, enfriando) y el último tiro (quién, a quién o al suelo, y si alcanzó, falló, fue una ráfaga o no salió por el alcance o por la línea). El último tiro es del mundo: va con el tick en `engine:sim-status` y se ve también sin ningún comando seleccionado.

### 2.5 Comprobado

En `MAPA0000`, el boina verde anda hasta tener a un vigía a tiro, desenfunda y lo mata de tres tiros con toques sobre él (fogonazo en la boca del arma, `HERIDO1`, el cuerpo y su charco), levanta el polvo con un toque en el suelo y dice `IM` con uno sobre un soldado a más de 300. En `MAPA0001`, el zapador y el francotirador desenfundan y apuntan con sus ANM. Desde la posición de salida del boina verde, en las dos misiones, todos los soldados quedan tras un edificio (vecinos con `0x10`): ninguno está a tiro.

En `MAPA0000`, el conductor anda hasta tener una patrulla a 250, desenfunda la metralleta: un toque a más de 400 deja la mira tachada; uno sobre el soldado, la mira mientras dispara, cinco balas en cinco ticks con su polvo y sus chispas (naranjas sobre la hierba), `MET0` mientras dura, el contador de 20 a 19 (96 balas) y el soldado cae con la bala del medio.

## 3. Abierto

- `+0x28` de la tabla de armas: no se ha visto quién lo lee.
- `FUN_00611840` (la prueba extra de la traza con los bits `0x10000` o 2).
- `FUN_005545c0`: cómo coloca el original el fogonazo sobre el gráfico del tirador (aquí, en el punto caliente).
- Qué hace al pintar el bit 1 de los `flags` del ANM ([anm.md](../formatos/anm.md#abierto)).
- Las demás armas y el disparo retardado (estado 4).
- `+0xb4` (lo que dobla la metralleta de los soldados) y el fogonazo del fusil.
- Qué hace el modo 4 de la petición de animación (**inf.**: sigue la de disparar sin volver a empezar).
- Si el parser de los MAC iguala `TIEMPO_RECARGA` y `TIEMPORECARGA`.
- Quién llama al método 14 (`FUN_004276f0`) y con qué argumento.
