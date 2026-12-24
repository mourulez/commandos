# Explosiones y destrucción del paisaje

Qué hace el original cuando algo explota, a quién llega la explosión y cómo arden y se quedan en ruinas las casas, los árboles y otros elementos del mapa. Las explosiones son siempre la misma: la de la bomba ([verbos.md §1.13](verbos.md)), la del barril y la de lo que se destruye. Solo cambian el tipo de impacto, el radio y la potencia.

En el port, el barril estalla con un tiro, con una bomba o con otra explosión. Las casas, los árboles y los elementos del MIS que lo admiten arden y se quedan en ruinas. La explosión de lo que se destruye sigue la cadena. Código: [src/sim/explosion.ts](../../src/sim/explosion.ts), [src/sim/destructible.ts](../../src/sim/destructible.ts), [src/sim/world/impacts/](../../src/sim/world/impacts/) (`explode` en [explosions.ts](../../src/sim/world/impacts/explosions.ts), las ruinas en [ruins.ts](../../src/sim/world/impacts/ruins.ts), lo que recibe cada cosa en [objectImpacts.ts](../../src/sim/world/impacts/objectImpacts.ts)), [src/engine/game/missionRuins.ts](../../src/engine/game/missionRuins.ts) y [src/engine/game/flameLayer.ts](../../src/engine/game/flameLayer.ts).

## 1. El original

### 1.1 Los tipos de impacto (obs.)

`MSGA_IMPACTO` lleva un tipo, una potencia y quien lo manda. Los nombres son los de la tabla de `0x76afc0`, la que lee `.IMPACTOS` (`FUN_00587840`):

| Tipo | Nombre | Tipo | Nombre |
| --- | --- | --- | --- |
| 0 | `DISPARO` | 9 | `JERINGUILLALETAL` |
| 1 | `BOMBA` | `0xa` | `APLASTAMIENTO` |
| 2 | `EXPLOSIONMENOR` | `0xb` | `PEPINAZOTANQUE` |
| 3 | `ATROPELLO` | `0xc` | `BALLESTA` |
| 4 | `MORDISCO` | `0xd` | `ARPON` |
| 5 | `FUEGO` | `0xe` | `CEPO` |
| 6 | `ELECTRICO` | `0xf` | `LANZALLAMAS` |
| 7 | `CUCHILLADA` | `0x10` | `EXPLOTAVEH` |
| 8 | `JERINGUILLA` | `0x11` | `EXPLOTACASA` |

- **«Revienta cosas»** (`FUN_004d5e50`): los tipos 0, 1, 2, 3, 5, `0xa`, `0xb`, `0x10` y `0x11`. Es la prueba de las casas y los árboles, y la primera del barril.
- **La segunda prueba del barril** (`FUN_004e37a0`) añade el 6 (eléctrico) y el `0xf` (lanzallamas).
- Ni el cuchillo ni el cepo revientan nada.
- A un personaje, el tipo le dice si muere al instante o recibe daño ([muerte.md §1.4](muerte.md#14-la-explosión-y-el-cepo-obs)).

### 1.2 La explosión (obs.)

`FUN_00575670(emisor, tipo, radio, potencia)` → `FUN_005754e0(x, y, z, tipo, radio, potencia, emisor)`, desde el punto del emisor. Con radio > 0 hace tres cosas:

1. **Los elementos de alrededor.**
   - Los busca con `FUN_0043f300(ctx, punto, 0, volumen, FUN_00575210, 0)`. El volumen es un **cilindro de radio R y alto R**, con el pie en el punto de la explosión.
     - Recorre la rejilla de elementos del mundo (celdas de 256, desplazadas 128) sobre el rectángulo punto ± (R + 0,5). Es la rejilla de la física (`0x776fb8`): solo tiene los bichos de su lista (`CHOC` en `.LISTAS`), así que **las casas y los árboles del VOL no están**: solo les llega por §1.4 ([obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)).
     - A cada elemento le pasa `FUN_0043f230`, que lo prueba con `FUN_0043e170` contra su volumen de colisión (`bicho+0x50`), en su punto y su ángulo.
     - En altura, el pie del elemento no puede estar más alto que `z + R`, y lo alto del elemento tiene que quedar por encima de `z`.
     - Contra un **cilindro** (caso 2), en horizontal: `|dx| ≤ R + r`, `|dy| < R + r` y `dx² + dy² < (R + r)²`. Aquí **sí cuenta el radio del elemento**, al revés que en §1.4.
     - Contra un **prisma** (caso 6): primero `dx² + dy² < (R + cota)²`, y luego el círculo contra el polígono (`FUN_0043db30`).
   - El ctx que recibe la función de vuelta (`FUN_00575210`) guarda el punto de la explosión **subido 40** (`0x6e2568`; `ctx+0x14`, `+0x18` y `+0x1c`).
   - `FUN_00575210` se salta **el emisor**. Los demás pasan por `FUN_005750a0`; si la pasan, reciben `MSGA_IMPACTO` con el tipo y la potencia (`FUN_00587990` si hay emisor, `FUN_005878b0` desde el punto si no).
   - `FUN_005750a0` dice que sí si lo alto del elemento (su `z` más su altura, `+0x58` de su volumen) está a menos de 1 del punto **en horizontal**: solo entran `dx² + dy²`.
   - Si no, prueba la línea (`FUN_00612840`, §1.3) desde el punto subido 40, en el sector de la explosión, hasta lo alto del elemento, en el sector que da `FUN_00612dd0` a partir del suyo (`+0xe4`).
   - Así les llega a los personajes, a las bombas y a los barriles.
2. **El empujón, la onda expansiva** (`FUN_005752c0(sector, radio, 10000.0)`):
   - Crea un bicho invisible, `ONDEXP`, en el punto de la explosión: cilindro de radio 1 y alto 1, sector en `+0xe4`, motor `MotorObjeto .EXPLOTA 1 .FIJO 1 .NOCAE 1` (con `.EXPLOTA 1`, `motor+0x80` = 1) y una acción `FUN_0053bdd0(bicho, mundo, 0xca, 999, 10)` (**inf.**: lo quita a los 10 ticks).
   - Le manda `MSGO_MOTOR_EXPLOTAR(radio, 10000.0, 999)`. `MotorObjeto` (`0x44b839`) guarda el radio (`+0x84`) y la fuerza (`+0x8c`), y un paso `max(fuerza / 6, 40)` (`0x6de358`, `0x6dd31c`), y pasa al estado 2.
   - Cada tick del estado 2 (`FUN_0044bd90`), el radio de la onda (`+0x90`) crece un paso y se lo pasa, con la fuerza, a su cuerpo físico (`SimExplosion`, `FUN_0045e470`: `+0x138` = 1, `+0xa8` = radio, `+0x13c` = fuerza). Cuando pasa del radio de la explosión, estado 3. Con fuerza 10000, el paso es 1666: **un solo tick**.
   - Al chocar con otro cuerpo (`FUN_0045e500`), si ese cuerpo lo admite (su método 1, `sim+0x1c`), le suma a su inercia (`sim+0x4c`, `sim+0x50`, la estructura que da su método 8) `fuerza · 30 · (dx, dy) / d²` (`0x6dfc38`; d² al menos 1), desde la onda hacia fuera.
   - **Abierto:** quién tiene `sim+0x1c`, cómo se integra esa inercia (masa, rozamiento) y si los peatones la notan. El port no tiene inercias: no lo modela.
3. **Los detectores de explosiones**, `FUN_00598140` (§1.4). Antes le da el sector y el tipo de impacto (`0x598199`–`0x5981a2`) a `+0x147c` del mundo, los sensores de explosión de las zonas de alarma (`ClassGestorPorZonas_Explosiones`; evento 5, [ruidos-eventos.md](ruidos-eventos.md#12-los-eventos-obs)). El ruido que oyen los soldados no sale de aquí: lo hace quien explota (`XPLO`, el barril y la bomba).

### 1.3 La línea de una explosión, `FUN_00612840` (obs.)

Recorre el SEC a lo largo del segmento, de sector en sector, por la arista por la que sale cada uno (`FUN_00612130`, con el `t` del segmento entero). En cada paso:

- Si `t ≥ 1` (el punto de llegada está en el sector actual), devuelve si la subida máxima vista es ≤ la pendiente del segmento.
- Si la arista no tiene vecino, devuelve 0.
- Si el vecino es el sector de llegada, devuelve 1.
- Si no, compara la subida, `(max(alto del sector, alto del vecino) − z₀) / (t · longitud en horizontal)`, con la pendiente del segmento, `dz / longitud`. Si la subida es mayor, devuelve 0. El alto de un sector es su plano en el centroide (`sector+0x10`).

A diferencia de la línea de un disparo (`FUN_006149e0`, [disparo.md](disparo.md)), no la paran los sectores con el bit `0x10` ni los troncos del CHOQ. La para el suelo que sube por encima de la línea y el borde del mapa.

### 1.4 Los detectores de explosiones, `FUN_00598140` (obs.)

Son los elementos de la lista de `FUN_00619880`: las casas y los árboles del VOL (§1.8) y los del MIS con `.DETECTAEXPLOSION 1`. A cada uno:

- **¿Se tocan?** (`FUN_0061efe0`). La explosión es un cilindro de radio R y altura R, con el pie en `z − R · 0,5` (`0x6dcdb8`).
  - En altura: el pie del elemento no puede estar más alto que lo alto del cilindro, ni lo alto del elemento más bajo que su pie.
  - Contra un **cilindro** (`FUN_0061dbc0`): la distancia en horizontal entre los dos puntos tiene que ser < R. **El radio del elemento no cuenta**: el ensamblador solo usa el del primer volumen, que es el de la explosión.
  - Contra un **prisma** (`FUN_0061ed50`): el círculo y el polígono se solapan, porque el punto está dentro o hay una arista o una esquina a menos de R.
- **¿Llega?** (`FUN_005932e0`).
  - Desde lo alto del elemento hacia el punto de la explosión subido **40** (`0x6e2568`), busca dónde sale la recta de su volumen:
    - en un cilindro, a `radio / longitud`; la longitud (`FUN_0041d1f0`) es **en horizontal**, `√(x² + y²)`;
    - en un prisma, en la arista más lejana que corta (`FUN_00437540`).
  - En un prisma, gira los puntos del volumen según el ángulo del elemento.
  - Si lo alto del elemento está a menos de 1 en horizontal del punto subido (la `z` no cuenta), llega.
  - Si no, prueba la línea (§1.3) desde el punto subido, en el sector de la explosión, hasta ese punto, en el suyo (`FUN_00612dd0`).
- Si se tocan y llega, el elemento recibe `MSGA_IMPACTO` (§1.6).

### 1.5 El barril, `acBarrilExpl` (obs.)

- **`MSGA_IMPACTO`** (`FUN_004e3ed0`): si el tipo pasa cualquiera de las dos pruebas de §1.1, se marca como tocado (`+0x2c` = 1). Explota una sola vez (`+0x30`).
- **Su tick** (`FUN_004e4440` → `FUN_004e42f0`), tocado:
  - un boquete `BOQUETET` `GRANDE`, o `NADA` si está en el agua (sectores de tipo 1 y 3) o fuera del SEC (`FUN_004e3af0`, §1.15);
  - pasa a `EXPLOS1` con la secuencia `EXPLOSION1`;
  - su volumen de ordenación pasa a `FUN_00558d40(−1, 40)` (§1.13);
  - suena `XPLO` a 0,75;
  - la explosión `FUN_00575670(barril, 2, 100.0, 20000.0)`: **`EXPLOSIONMENOR`, radio 100, potencia 20000**. Está fija en el código, porque `BARRIL.MAC` no trae parámetros.
- Al acabar la animación desaparece (`FUN_00553d00`), como la bomba.
- Así, el barril tocado explota **en su tick siguiente**, como la bomba alcanzada por otra explosión.

### 1.6 Lo que se destruye, `ClassAcExplotaBase` (obs.)

La clase base la comparten `ClassAcExplotaCasa` (casas, `acExplotaCasa`) y `ClassAcExplotaEstatico` (árboles y otros, `acExplotaEstatico`). Tiene tres piezas.

**El receptor** (`ReceptorImpactosPorNumero`, `FUN_005001f0`): 18 contadores, uno por tipo; −1 es inmune.

- `MSGA_IMPACTO` (`FUN_00501b40` → `FUN_00500750`) no hace nada si viene de sí mismo, si el tipo no revienta cosas (§1.1) o si ya no está en pie.
- Si no, el contador del tipo baja si es > 0. Al llegar a 0 empieza a destruirse: estado 1, paso 1, y entra en la lista de los que tienen tick (`FUN_006195e0`, salvo con el bit `0x4` de `bicho+0x38`). Antes avisa a los que se lo pidieron (§1.15).
- Otros mensajes de `FUN_00501b40`:
  - `MSGA_IMPACTO_SALVAJE`: empieza a destruirse sin pasar por el receptor;
  - `MSG_SET_INVENCIBLE` (`+0x3c`): invencible, solo lo destruye `MSGA_IMPACTO_SALVAJE`;
  - `MSGA_EXPLOTA_AVISAME_AL_EXPLOTAR`: apunta al que lo manda (hasta 5, `+0x44`…`+0x54`) o, con el tercer argumento a 1, lo borra;
  - `MSGA_COLISION_DINAMICA`, el contacto con otro cuerpo (la fase `0x10` de la física): ver «Quemar al que lo toca», abajo.
- Lo que trae por defecto (el resto, −1):
  - una casa (`FUN_00503b40`): `BOMBA` 1, `EXPLOSIONMENOR` 1, `PEPINAZOTANQUE` 1;
  - un árbol (`FUN_00503f00`): `BOMBA` 1, `EXPLOSIONMENOR` 1, `FUEGO` 8.
- `.IMPACTOS [ .NOMBRE n … ]` (`FUN_005000e0`) cambia esos valores.

**Su explosión** (`ProductorDanoDef`, `FUN_00501a10`, vtable `0x6ed410`; lector `FUN_00500270`): `.RADIO` (`+8`, 100), `.DANO` (`+0xc`, 0), `.TIPOIMPACTO` (`+0x10`), `.QUEMA` (`+0x14`, 0) y `.EVENTO` (`+0x18`). Si no se da `.TIPOIMPACTO`, vale `EXPLOTACASA` (`0x11`) en una casa y `EXPLOTAVEH` (`0x10`) en un árbol. Se dispara (`m8`, `FUN_00501ad0`: `FUN_00575670(bicho, tipo, radio, daño)`) si el radio es > 0. Con `.EVENTO`, antes, y aunque el radio sea 0, se lo pasa a `ClassIntendencia` (`mundo+0x1454`, `FUN_00465300`); al empezar a arder y al acabar el fuego también la avisa ([ruidos-eventos.md](ruidos-eventos.md)).

Las tres piezas las da cada clase con sus métodos `+0x28` (el fuego, `+0x5c`), `+0x2c` (el receptor, `+0x60`) y `+0x30` (la explosión, `+0x64`). La base las guarda en `+0x30`, `+0x34` y `+0x38` la primera vez que las usa; la explosión, en su tick (`FUN_004ff6b0`).

**Quemar al que lo toca** (`MSGA_COLISION_DINAMICA` en `FUN_00501b40`):

- Solo mientras se destruye (`+0x28` = 1): desde el impacto con que cede hasta que, acabado el fuego, su receptor lo saca de la lista de la física (paso 3 de `FUN_004ff6b0`: método 4 del receptor, `FUN_00501530` en `ReceptorImpactosDef`, `FUN_005018f0` en `ReceptorImpactosPorNumero`). Y con la explosión en `+0x38`, que el tick guarda desde su primer tick de la misión, no desde que cede: así que también el primer tick.
- El contacto es el de la física ([obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)): lo pide cada personaje, cada tick, con los bichos de la lista de la física (`CHOC`) que tiene cerca, y le llega a los dos. Así que solo puede quemar algo que esté en esa lista, y solo a un personaje que también esté (no al camuflado, ni al que va en un vehículo, ni a un cuerpo).
  - Las casas y los árboles del VOL no entran en ella: no los toca nadie.
  - De los elementos del MIS, solo los que dan `CHOC` en `.LISTAS`: en `MAPA0001`, `CASA_CARCEL` sí; la radio (`MAPA0000`) y el depósito (`MAPA0001`) no dan `.LISTAS`.
- `FUN_004ff680` le pasa el contacto a la explosión. Su método 1 (`FUN_005004c0`), si `.QUEMA` no es 0, manda al cuerpo que lo toca un `MSGA_IMPACTO` de tipo **`FUEGO`** (5) y potencia `.QUEMA`, de sí mismo (`FUN_00587990(emisor, receptor, tipo, potencia)`).
- **En los datos no hay ningún `.QUEMA`**: ni en las misiones, ni en las macros, ni en las cadenas con que el ejecutable monta las casas y los árboles del VOL. Así que, en el juego, tocar lo que arde no hace nada.
- El vehículo que revienta tiene la misma pieza (`ClassAcExplotaVeh`, `+0x64`); el `CAMION` no da `.QUEMA`.

**El fuego** (`AnimLlamaradasTiles`, `FUN_004ffa60`):

- Parámetros:
  - `.TIEMPO`: 48 si falta;
  - `.CAMBIATILES [ [ .MAPA poli .TILES [ de a … ] ] … ]`;
  - `.VOLTOKENLLAMAS poli`: sus llamas son las teselas de ese polígono cuyo sprite empieza por `-E` (`FUN_00501000`).
- Un `.TILES` vacío o con un número impar de nombres no da pares (`FUN_004ffd30`), pero el polígono sigue en la lista.
- Usa su propio generador de números, el `rand` de MSVC.

**El tick** (`FUN_004ff6b0`), mientras se destruye:

1. **Empieza** (`FUN_00500df0`):
   - cada llama toma un contador al azar (`rand % 11`) y se enciende;
   - el contador del fuego pasa a `.TIEMPO`;
   - se dispara su explosión;
   - suena `.SONFIS` una vez, a 0,75, en el centro de los polígonos de `.CAMBIATILES`;
   - en el mismo recorrido de esos polígonos, cada uno lanza sus escombros (§1.11);
   - empieza el bucle del fuego.
   - Pasa al paso 2.
2. **Arde** (`FUN_005036c0`):
   - con el contador en `.TIEMPO − 4` cambia las teselas (§1.7), una vez;
   - vuelve a encender una llama (`FUN_004ffbc0`): hasta 5 intentos con dos números al azar cada uno, uno para el polígono de llamas y otro para la llama; la primera apagada vuelve al fotograma 0;
   - quema (`FUN_00503580`);
   - con el contador entre 0 y 8, el volumen del bucle es `contador · 0,09375` (`0x6ed478`);
   - el contador baja. Al llegar a 0, pasa al paso 3.
3. **Se apaga**: quema sin volver a encender. Cuando no queda ninguna encendida (`FUN_005037c0`), para el bucle y pasa al **estado 2, en ruinas**.

**Quemar** (`FUN_00503580` → `FUN_00502ff0`):

- Cada llama encendida con el contador ≥ 11 se apaga y su tesela no enseña nada.
- Si no, su tesela enseña el fotograma `contador` de `EXPL_SOLIDA2` de `EXPLCASA.ANM` (11 fotogramas, dibujados sumados), y el contador sube.
- La llama es la propia tesela `-E…` con otro sprite. Se coloca en su centro menos el desplazamiento de la tabla de `0x769650`, que es el del fotograma desde el centro menos el del fotograma 0.

### 1.7 El cambio de teselas (obs.)

`FUN_0061a4a0` → `FUN_00619120`, por cada entrada de `.CAMBIATILES`:

1. Para cada par (de, a), en orden, toda tesela del polígono con el sprite `de` (comparación exacta) pasa a `a` (`FUN_00618570`). `NADA` es no pintar nada.
2. Toda tesela cuyo sprite empiece por `-R` (en mayúsculas) pasa al mismo nombre sin el guion (`FUN_00618680`). Aparecen las ruinas, que el VOL trae ocultas.

Por eso un `.TILES` vacío también tiene efecto: muestra las ruinas.

### 1.8 Qué se puede destruir en un mapa (obs.)

Se monta al cargar la misión, después de los elementos del MIS. Un polígono no se usa si algún elemento del MIS ya tiene su nombre.

- **Los árboles** (`FUN_00556d90`). Cada polígono del VOL que se llame `ARBOL` y solo dígitos detrás:
  - un cilindro de su `RADIO` y su altura, truncados, en su centro;
  - `acExplotaEstatico` con `.TIEMPO 50`;
  - `.CAMBIATILES`: en `ARBOLnn` y en su sombra `ARBOLnnS`, la primera tesela no oculta pasa a `NADA`;
  - `.VOLTOKENLLAMAS ARBOLnnEXP1`;
  - sin sonido.
- **Las casas** (`FUN_0056ee30`), con la lista de la cabecera del MIS (`0x76aab4`, que llena `FUN_005ad030`):
  - **`.AUTOEXPCASAS [ [ .MAPA poli .TILES [ … ] ] … ]`**: el polígono de ese nombre es una casa con esas teselas.
  - **Cada polígono que empieza por `CASA`**, salvo los de llamas: el sufijo es lo que sigue a las 4 letras y los dígitos, y `EXP1` es el de las llamas.
    - Sin sufijo, o con uno que empieza por `A` (`CASA01A`), es una casa del prefijo (`FUN_0056e5d0`, `CASA01`). Su `.CAMBIATILES` lista todos los polígonos que empiezan por el prefijo, salvo los de llamas, cada uno con los `.TILES` dados (ninguno en este caso). Lleva además `.CARISMA 1000`, `.TIEMPO 50` y `.VOLTOKENLLAMAS <prefijo>EXP1`.
    - Con otro sufijo (`CASA01B`), es `AcTransmiteImpacto .CEREBRO <prefijo>A`: pasa sus impactos a la parte `A`.
  - Sus contadores: una casa de **`.CASASFUERTES`** solo cae con una bomba (`BOMBA` 1; `EXPLOSIONMENOR`, `PEPINAZOTANQUE` y `EXPLOTAVEH`, −1). Las demás tienen esos cuatro a 1, así que la explosión de un árbol las tira.
  - Su volumen (`FUN_0056e9a0`): un prisma sobre los puntos del polígono, tan alto como el polígono, con el bicho en el centro de los puntos.
  - Su sonido: `.SONFIS` o, si falta, uno según el radio del volumen (`bicho+0x54`): hasta 70, `XCA0` (`OLEAJE.WAV`); hasta 140, `XCA1` (`DERRUMBE.WAV`); más, `XCA2` (`MEGAEXPL.WAV`). El bucle es `YAMA` (`LLAMAS.WAV`). Un árbol no tiene sonido.
- Todos entran en la lista de detectores (§1.4).

### 1.9 En `MAPA0000` y `MAPA0001` (obs., de los datos)

- **`MAPA0000`:**
  - `RADIOEXP`, la radio: `acExplotaCasa` con `.RADIO 150`, `.DANO 200` y `.TIEMPO 50`; tres polígonos de `.CAMBIATILES` (la radio y su sombra pasan a `NADA`); 22 llamas en `RADIO01EXP1`; cilindro de radio 10 y alto 40.
  - 32 árboles.
  - Las casas `CASA01`, `CASA02` y `CASA03`, cada una con su parte `B`.
  - El barril `BARRIL1` está al lado de `CASA02` y la tira; `BARRIL4`, al lado de `CASA01`.
- **`MAPA0001`:**
  - `DEPOSITO`: `.RADIO 250`, `.DANO 200`.
  - `CASA_CARCEL`: `acExplotaCasa` sin parámetros.
  - 18 árboles.
  - `.AUTOEXPCASAS` con `LONA` (`CAJA0000.RLE` → `NADA`), `CASETA` y `CARCEL01`.
  - Las casas `CASA01` y `CASA03`–`CASA06`.
  - Los cuatro barriles de al lado de `CASA04` estallan juntos y queman la casa y el árbol `ARBOL05`.

### 1.10 Los vehículos que revientan, `acExplotaVeh` (obs.)

`ClassAcExplotaVeh` (vtable `0x6ed6a4`) es la misma `ClassAcExplotaBase` de §1.6, con sus tres piezas cambiadas. Las monta su lector, `FUN_00506380`:

- **El receptor, `ReceptorImpactosVeh`** (vtable `0x6ed680`).
  - Trae `DISPARO` 30, `BOMBA` 1 y `EXPLOSIONMENOR` 1; el resto, −1. `.IMPACTOS` los cambia.
  - Su impacto (`FUN_00506230`) es el de §1.6 (`FUN_005001f0`), salvo un `ATROPELLO` (3) de alguien con `+0x224` menor que el suyo, que no cuenta.
  - En el paso 1 del tick (su método 2, `FUN_00506800` → `FUN_00501680`) sale de `SELE` (`FUN_006197f0`): ya no es blanco de las armas ([mirilla.md §1.5](mirilla.md#15-a-quién-se-le-puede-dar)).
  - Al ceder (`FUN_00506290`), antes de lo de la base (`FUN_005018f0`), sale de la lista de `FUN_006199d0` y pierde el bit `0x800` de `bicho+0x228`.
  - Lo de la base: el método `+0x44` del bicho con 0, sale de las listas de `FUN_006197b0` y `FUN_00619940`, se oculta (`FUN_00559340(0)`) si su `.QUITAPINTABLE` es 1, y se manda `MSG_DESACTUAR` a sí mismo.
- **Su explosión, `ProductorDanoDef`**, con `EXPLOTAVEH` (`0x10`) si no se da `.TIPOIMPACTO`.
- **El fuego, `AnimLlamaradasDinamico`** (vtable `0x6ed3ac`, constructor `FUN_00501ed0`, lector `FUN_00500990`). Sus claves y lo que vale si faltan:
  - `.ANM` (`GRNDEXPL`) y `.SEC` (`EXPL_SOLIDA2`): las llamas;
  - `.TIEMPO` (48);
  - `.SECEXPLO` (`EXPLOTADO`): la secuencia de los restos;
  - `.SONFIS` (ninguno): una vez, a 0,75;
  - `.SONFISBUCLADO`: el bucle, `YAMA` si no se da (lo pone `FUN_00506380` antes de leer).
  - `+0xcc` = 4 (los restos salen 4 ticks después de empezar).

`GRNDEXPL.ANM` tiene `EXPL_SOLIDA2`: 11 fotogramas, una vez, sumados (bit 2). Son los mismos sprites y desplazamientos que los de `EXPLCASA.ANM`.

**El tick** es el de la base (`FUN_004ff6b0`), con estos pasos:

1. **Empieza** (`FUN_00500ca0`): el contador pasa a `.TIEMPO`, suena `.SONFIS` a 0,75 en su sitio y empieza el bucle. Se dispara su explosión.
2. **Arde** (`FUN_00502380`), cada tick:
   - con el contador en `.TIEMPO − 4`, una vez: su secuencia pasa a `.SECEXPLO` (el nombre en `bicho+0x1b0`, fotograma 0) y lanza sus escombros (`FUN_00483990(bicho, 10, 20)`, abajo);
   - llamas nuevas alrededor de su volumen, cada una con `FUN_005020b0` (abajo):
     - un **cilindro**: 8 intentos; con `rand % 301 > 200`, una en el borde (su radio, a un ángulo que sale de otro número), 1 más abajo en el mapa;
     - un **polígono**, girado por su ángulo: empieza en la última esquina. Para cada esquina, con `rand % 301 > 100`: si su `x` girada es menor que la de la esquina guardada, una llama en un punto al azar del segmento entre las dos (2 más abajo); y la esquina pasa a ser la guardada. Sin ese número, la esquina se salta y la guardada sigue siendo la anterior;
     - de alto, entre 5 y la altura de su volumen sobre su pie, al azar;
   - con el contador entre 0 y 8, el volumen del bucle es `contador · 0,09375`;
   - el contador baja. Con su volumen de otro tipo o con el contador a 0, pasa al paso 3.
3. **Se apaga** (`FUN_004ff9f0`): para el bucle. Queda en el **estado 2**, explotado.

Los números al azar son los de `FUN_005c0930`.

**Cada llama** (`FUN_005020b0`) es un bicho nuevo, `<nombre>_LL`, en su punto:

- con la animación `.ANM`, la secuencia `.SEC` desde el fotograma 0 y el bit `0x100000` en `+0x228`;
- con una acción `FUN_0053bdd0(bicho, mundo, 0xca, 400, 0)`; **inf.**: la que lo quita;
- y `FUN_00558d40(40, 40)`: el volumen con el que se ordena al pintarla, un círculo de radio 40 y alto 40 (§1.13).

**Los escombros** (`FUN_00483990(bicho, n, alto)`): si la ANM del bicho (su gráfico) tiene `EXPLOSIONPIECE1`, `n` trozos de esa ANM. Si `alto >> 1` es 0, ninguno.

- Cada uno lleva la secuencia siguiente, de `EXPLOSIONPIECE2` en adelante, y vuelve a la 1 cuando no hay más. El camión tiene 5: salen `2 3 4 5 1 2 3 4 5 1`.
- Salen desde su punto más `rand % 20 − 10` en x y en y, y `rand % 20` de alto.
- Su velocidad: `rand % 10 − 5` en x y en y, y `rand % (alto >> 1) + 10` hacia arriba (`rand`, el de la CRT).
- Los lanza `FUN_00483060(…, 1, 1, 0)` (§1.11): con chispas, y se quedan donde paran.

**Los que van dentro.** `acPilotaje` no pasa los impactos a los pasajeros si no tiene `.REPARTEIMPACTO` (por defecto 0; lo tienen las balsas). Lo hace en `FUN_0051d9d0`, que:

- reparte la potencia entre los vivos;
- les manda `MSGA_VEHICULO_EN_APUROS`, que nadie atiende;
- manda al vehículo `MSGA_ULTIMO_PASAJERO_MUERTO` si mueren todos.

**La explosión y los que no están en la física** (obs.):

- La explosión (`FUN_005754e0`) busca en la rejilla de la física (`FUN_0043f300`, `0x776fb8`), que solo tiene los bichos de su lista (`mundo+0x218`).
- Salen de esa lista:
  - el que sube a un vehículo (`FUN_005375c0`, cualquier vehículo);
  - el camuflado (`ClassAUCamuflarse`, `FUN_004234c0` → `FUN_00619940`);
  - el cuerpo (`ClassAcMuerte`).
- Así que la explosión no les llega. El vehículo sí está, y recibe el `MSGA_IMPACTO`.
- `acPilotaje` (`FUN_0051d9d0`) solo lo reparte con `.REPARTEIMPACTO` (`+0x3c`): la balsa sí y el camión no, así que a los del camión no les llega nada.
- La prueba del «último pasajero muerto» va siempre, pero sin reparto nadie pierde energía.
- Así se cierra lo que estaba abierto: la explosión del propio vehículo tampoco alcanza a los de dentro.

**En los datos:**

- El camión (`CAMION.MAC` y `CAMION_V.MAC`) tiene `acExplotaVeh [ .RADIO 200 .DANO 180 .TIEMPO 200 .IMPACTOS [ .ATROPELLO 1 .DISPARO 30 .BOMBA 1 .PEPINAZOTANQUE 1 .EXPLOSIONMENOR 1 ] .SONFIS XPLO ]`, con `.CARISMA` 900 y 200.
- Su ANM, `CAMION.ANM`, tiene `EXPLOTADO` (un sprite, `CMND0000`) y `EXPLOSIONPIECE1`–`5`.
- La lancha de MAPA0001 no tiene `acExplotaVeh`: no revienta.

### 1.11 Los escombros (obs.)

**De una casa** (`FUN_00500df0`, al empezar a arder, §1.6). Para cada polígono de `.CAMBIATILES` encontrado, en orden, y cada uno de sus 8 ids de `EXTRAINFO` (un byte cada uno, en `poli+0xf8`), `FUN_00628540(id)` da una ANM (la tabla de `0x772bc8`, 35 entradas): 0 y de 35 en adelante, ninguna.

| ids | ANM |
| --- | --- |
| 1–7 | `TEJAGRIS`, `TEJAROJA`, `HIERRAZU`, `ANTENA`, `HIERAMAR`, `ALAMBRE`, `HIEROXID` |
| 8–14 | `CEMTOSCU`, `CEMENTO`, `ADOBCLAR`, `ADOBOSCU`, `CONGLOME`, `LADRILLO`, `LADRGRIS` |
| 15–21 | `LADRAMAR`, `MADERA`, `MADEGRIS`, `MADEOSCU`, `HIERAZUL`, `CHAPA`, `CHAPAMAR` |
| 22–28 | `CHAPBLAN`, `CHAPOXID`, `CHAPROJA`, `CHAPVERD`, `CHAPMARR`, `CHAPGRIS`, `ROCAS` |
| 29–34 | `BISMROT1`–`BISMROT6` |

Con cada una, `FUN_00483bd0(centro del polígono, ANM, 8, 20)`:

- carga la ANM y recorre sus secuencias en su orden, una por trozo, volviendo a la primera al acabar; sin secuencias, ninguno;
- 8 trozos, cada uno en el centro más `rand % 40 − 20` en x y en y, y `rand % 40` de alto;
- su velocidad, `rand % 10 − 5` en x y en y, y `rand % 10 + 10` hacia arriba (`alto >> 1` = 10);
- los lanza `FUN_00483060(…, 0, 0, 1)`: sin chispas, y se van.

En los datos, todas las secuencias de esas ANM son de un fotograma.

**Cada trozo** (`FUN_00483060(punto, velocidad, ANM, secuencia, chispas, b, se_va)`) es un bicho nuevo, `PSTExpl`:

- en el punto, en el sector que hay debajo (`FUN_00612b50`), con el bit 1 en `+0x228`;
- con la ANM y la secuencia, a una velocidad de animación `rand % 100 / 100 + 0,5`;
- volumen: un cilindro de radio 20 y alto 10;
- `FUN_00558d40(0, 20)`: se ordena al pintarlo como un círculo **plano** de radio 20 (§1.13);
- con `b` = 0 (los de una casa), el bit `0x1` en los flags de ese volumen de ordenación: entra en la lista de dibujo después de todo lo demás, como los `*EXP1` del mapa (§1.13);
- la acción **`ClassAcBoundAround`** (vtable `0x6eb9c4`, constructor `FUN_004e5c90`): su velocidad, gravedad `(0, 0, rand % 1000 · 0,001 − 1,5)` (entre −1,5 y −0,501), `+0x40` = `se_va`, 300 ticks de vida (`+0x48`) y 0 botes (`+0x44`);
- con `chispas`, un `ClassAcPSChispas` (`FUN_00521070`, vtable `0x6ee7f0`), detrás del anterior: `.CHISPAS [ [ .POS [0 0] .GRAV [0 g] .ANG -90 .ANGRAND a .POSRAND 1 .NPARTICLES 32 .PARTICLELIFE 32 .PARTICLETYPE DPIXEL .COLOR [255 200 96] ] ] .START 1` (la cadena de `0x6e2430`), con `a = rand % 60 + 10` y luego `g = rand % 400 / 1000 + 0,2` (§1.14).

**El tick de `ClassAcBoundAround`** (`FUN_004e5da0`), mientras su estado es 2:

1. Con la velocidad a 0, **para**: manda `MSGA_CHISPAS_OFF` al bicho (su método `+0x4c`) y, si `se_va`, se manda `MSG_DESTRUIR`; si no, su estado pasa a 0. Pasa también en lo alto de un tiro recto hacia arriba, si la velocidad llega justo a 0.
2. Si `se_va`, la vida baja; a 0, para y se va.
3. Sin sector, para.
4. La velocidad suma la gravedad y el punto nuevo es el de antes más la velocidad.
5. Si el punto nuevo no está en su sector (`FUN_00610870`, en planta), busca el de debajo. Sin sector, se destruye (`MSG_DESTRUIR`) y ya. Si su z queda **por debajo del suelo** de ese sector (una pared, un escalón):
   - toma una arista del sector: la última cuya distancia `a·x + b·y + c` es menor que la de la primera, o la primera (compara siempre con la primera);
   - lleva el punto al de la recta de la arista más cercano, más 0,1 hacia donde estaba (`FUN_00428b40`), y busca el sector otra vez (sin él, se destruye);
   - su velocidad en planta queda igual de larga, con el ángulo `−(ángulo de la velocidad − ángulo de la normal)`, en grados entre 0 y 360 (`FUN_0041efc0`, `FUN_004e5750`, `FUN_0042c8f0`). La z no cambia.
6. Si baja (`vz` < 0) y queda por debajo del suelo de su sector, **bota**: la velocidad de la animación por 0,4, un bote más, `vx` y `vy` por 0,8 y `vz` por −0,4.
   - En agua (tipos 1 y 3) se destruye.
   - Si no, se queda en el suelo; con `vz` < 1, o más de 5 botes si `se_va`, la velocidad pasa a 0, para, su animación también y, si `se_va`, se destruye.
7. Queda en el punto nuevo.

**Inf.**: la normal de la arista (`edge[2]`, `edge[3]`) apunta hacia dentro del sector, como en la corrección del casco ([vehiculos.md](vehiculos.md#el-casco-contra-las-paredes-observado)) y en `inwardNormal`. Con ella, la arista que elige es la más cercana (o una más cercana que la primera), y el trozo que choca de frente sigue hacia el escalón y sube a su suelo al caer.

### 1.12 La sacudida (obs.)

Solo la bomba la da (`FUN_004e5480` llama a `FUN_0062e540(10, 1.0)` sobre el objeto `mundo+0x144`); el barril no.

- `FUN_0062e540(n, a)`: en marcha, `n` ticks, amplitud `a`; el contador global `DAT_007d10bc` a 0.
- Cada tick del mundo (`FUN_0059bad0` → `FUN_0062e520`): el contador sube y, pasado `n`, se para.
- Al pintar (`FUN_0061ce20` → … → `FUN_006224e0`), `FUN_0062e570(contador, n, a)` da lo que se mueve:
  - la fase es `(contador % n) · 150 / n`;
  - la curva (`0x772e50`) tiene los puntos (10, 1), (20, 2), (25, 3), (30, 2), (35, 1), (45, 3), (50, 9), (55, 5), (75, 2), (85, 1) y (100, 0);
  - el código toma el primer punto **menor o igual** que la fase, que, pasado 10, siempre es el primero, e interpola desde 0: da `fase / 10 · a`. Con la bomba: 0; 1,5; 3; … 13,5 y 0 a los 10.
- Con eso, `FUN_006224e0` guarda la vista, la mueve `rand / 32767 · valor` (truncado) en x y en y, divide el valor por 3 y, antes de pintar **cada pieza** de su lista, la mueve otra vez desde la guardada, `rand / 32767 · valor / 3`. Al acabar, la deja como estaba.
- En `FUN_0059bad0`, `FUN_0062e520` va después de los métodos `+0xc` y `+0x18` del mundo, de `FUN_00629a50` y de los gestores de `+0x1448`, `+0x1444`, `+0x144c` y `+0x1450`. **Inf.**: las acciones de los bichos van en uno de esos métodos, así que la bomba deja el contador en 1 en el mismo tick.

### 1.13 La lista de dibujo y el volumen de cada bicho (obs.)

Cada bicho se ordena al pintarlo con un volumen propio, un `ClassVolumen` en `gráfico+0x4c` (el gráfico es `bicho+0x140`), con los mismos campos que los del mapa ([orden-dibujado.md §1](orden-dibujado.md#1-datos-de-cada-volumen-classvolumen-observado)). `FUN_00558d40(alto, radio)` → `FUN_00582030` lo deja en un círculo: sin vértices (`FUN_0062ca30(0)`), `+0xc` = alto y `+8` = radio.

- Un trozo: `(0, 20)`, plano. Cada llama de un vehículo: `(40, 40)`.
- La bomba y el barril, al estallar: el boquete (`FUN_004e4c10`, `FUN_004e3af0`) les pone `(20, 10)` y el barril lo cambia luego a `(−1, 40)` (`FUN_004e42f0`). La bomba se queda con `(20, 10)` (§1.15).

En cada fotograma, `FUN_00622c50` hace la lista de dibujo:

1. Recorre los volúmenes del mapa en el orden calculado (`FUN_00623020`) y luego los bichos. Con lo que se ve en la vista (su rectángulo de pantalla, `+0xe0` o `+0xf4`):
   - sin el bit `0x1` en sus flags, lo inserta ya (`FUN_00622b00` → `FUN_00622790`);
   - con él, lo deja para el final (`FUN_006220a0`, hasta 100, y no si tiene el bit `0x4`, sin sprites).
2. Inserta los que dejó, en ese orden.
3. Pinta la lista (`FUN_006224e0`).

Llevan el bit `0x1` los volúmenes `*EXP1` del mapa (`FUN_006180a0`) y los trozos de una casa (§1.11). Así, un trozo de una casa se coloca cuando ya está todo lo demás en la lista.

La inserción (`FUN_00622790`) recorre la lista y compara el nuevo con cada nodo con la comparación de siempre (`FUN_0062df50`, tras el filtro de pantalla de `FUN_00621fe0`; guarda hasta 15 resultados por nodo, `FUN_006222f0`), con niveles en `+0x88`. **Inf.** (por la comparación, [orden-dibujado.md §3.4](orden-dibujado.md#34-polígono-p-contra-q-fun_0062d610); la inserción no está entera): un trozo dentro del prisma de una casa, por debajo de su techo, cae en el caso del centro dentro del polígono y, como su radio (20) es menor, la casa se pinta después y lo tapa. Así lo hace el port.

### 1.14 Las chispas, `ClassAcPSChispas` (obs.)

Su lector (`FUN_00521750`) lee la lista `.CHISPAS`: un sistema de partículas por entrada (`FUN_00520740`, registros de `0x30`), y `.START 1` lo deja en marcha (estado 2). Luego (`FUN_005213d0`) crea cada sistema, un **`ClassFireBolt`** (`FUN_0047e500`, vtable `0x6e2268`, de `ClassPSystem`), y hace que el gráfico del bicho lo pinte (`gráfico+0x10c`, `+0x110`: `FUN_00520df0` pinta los sistemas y luego el sprite del bicho).

**El sistema** (`FUN_0047e500`, `FUN_0047dba0`, `FUN_0047e340`):

- sus números al azar son propios (`+0x78`), con la semilla de `FIREBOLT` (`FUN_005c08f0`), así que todos los sistemas sacan la misma serie;
- `NPARTICLES` chispas, todas libres; cada una con su factor `k = v · 0,5 + 0,8`, con `v = (i % 100) / 100 + (i / 100) / (100 · N)` en las pares y 0 en las impares; y su fase de color, el siguiente de un contador global de chispas (`0x77c8e4`);
- su caja (`+0x20`…`+0x2c`): 100 alrededor de su punto (`FUN_0047df10`, sin volúmenes: 0 + 100);
- parado (`+0x1c` = 1);
- la tabla de 16 colores (`FUN_00480020`): de `.COLOR` al doble (`FUN_0047da10`: hasta 255) en dieciseisavos, de 0 a 8, y de vuelta: la 9 es la 7, …, la 15 es la 1. En RGB565. Con `[255 200 96]`, de `(248, 200, 96)` a `(248, 224, 144)`.

**El tick de la acción** (`FUN_00521150`), cada tick del mundo, para cada sistema:

1. Mueve el sistema (`FUN_0047dd20`, abajo).
2. Si está en marcha (estado 2): lo pone en el punto del bicho proyectado en la pantalla (la matriz de `mundo+0x140`, truncado) más `.POS`; si estaba parado, cuenta 5 ticks (`+0x70`) y deja de estar parado.
3. Si no: lo para, y si no ha movido nada y no queda ninguna viva, manda `MSGA_BURBUJAS_REALEND` al bicho (`ClassAcBoundAround` lo saca de la lista de `FUN_006197b0`).

`MSGA_CHISPAS_OFF` la pasa al estado 1 (lo manda `ClassAcBoundAround` cada vez que para, §1.11), `MSGA_CHISPAS_ON` al 2 y `MSGA_ARGG` al 0.

**Mover el sistema** (`FUN_0047dd20`):

1. Si la cuenta llega a 0, se para. Así, mientras el trozo vuela, da a luz 4 ticks de cada 5.
2. Si su punto cambió, la caja se mueve lo mismo (truncado).
3. Si no hay ninguna viva y no está parado, la primera vuelve a la vida tal como estaba.
4. Solo si se pintó en el fotograma anterior (o en el paso 3), cada chispa (`FUN_0047e470`), con la caja en coma fija (·256):
   - una libre nace, si no está parado y han nacido menos de 5 en este tick;
   - una viva cumple un tick (`FUN_0047e2e0`); con 32 (`PARTICLELIFE`) o fuera de la caja, renace si puede nacer y, si no, queda libre. Luego suma la gravedad y vuela (`FUN_0047c830`): su gravedad por `k`, la velocidad más eso, su punto más la velocidad; su punto en coma fija, truncado; su fase, una más, y su color, el de la tabla.

**Nacer** (`FUN_0047e0d0`): ángulo `−90 + (rand % (2·ANGRAND + 1) − ANGRAND)`; velocidad `4·k` en ese ángulo (`cos`, `sin`); en el punto del sistema más `rand % 3 − 1` en y y luego en x; 0 años; su color, el de su fase.

**Pintar** (`FUN_0047de20` → `FUN_004867b0`): si alguna vive y la caja se ve. Si no se movió en el último tick, las mata a todas. Con `DPIXEL` (tipo 4), cada viva es un cuadrado de 2 × 2 píxeles en su punto (`>> 8`), de su color; sin él (tipo 3), un píxel.

### 1.15 Los casos sueltos (obs.)

**`.VOLESTATICO`** (el `acExplotaCasa` de `RADIOEXP`): el ejecutable no tiene esa cadena, así que nadie la lee.

**`AcTransmiteImpacto`** (vtable `0x6efabc`; lector `FUN_005356b0`, mensajes `FUN_00535760`):

- `.CEREBRO` (`+0x28`) es el nombre del receptor.
- Con `MSGA_IMPACTO` o `MSGA_IMPACTO_SALVAJE`, la primera vez busca el bicho de ese nombre (`FUN_005ca5e0`) y lo guarda (`+0x4c`). Luego le pasa el mensaje tal cual, con su bicho como emisor.
- Sin receptor, escribe `Error AcTransmiteImpacto. No existe receptor` (`FUN_0062ebc0`: un mensaje de depuración, solo con `+0x110`) y no hace nada. Es el caso de **`DEPO_SUB`**, en la 2 (sin `.CEREBRO`): no hace nada con lo que le llega.

**`acCasaLogica`** (vtable `0x6ec2ec`; lector `FUN_004f0b50`, tick `FUN_004f0c00`, mensajes `FUN_004f0ce0`) une una casa del MIS, la de `acCasa` (donde entran los soldados), a lo que se destruye:

1. Su primer tick (estado 3), busca el bicho de `.TOKENCASA` (`+0x2c`) y le manda `MSGA_EXPLOTA_AVISAME_AL_EXPLOTAR` (§1.6). Pasa al estado 4.
2. Ese bicho, al empezar a destruirse (`FUN_00500750`), le manda `MSGA_EXPLOTA_AHORAEXPLOTO`.
3. Con él:
   - manda `MSGA_ARGG` a su bicho. Su `acCasa` (`FUN_004efd50` → `FUN_004eec60`) deja a 0 los soldados que regenera (`+0x78`) y a cada uno de los que tiene dentro (`+0x84`, la lista de `+0x9c`) le manda un impacto `BOMBA` de potencia 100, de sí mismo (`FUN_00587990`): mueren en el acto;
   - avisa a la misión con su propia casa (`0x4f0dab`: `ClassIntendencia`, evento 3, `FUN_00466650`, que la cuenta por su clase; [ruidos-eventos.md](ruidos-eventos.md#12-los-eventos-obs));
   - se manda `MSG_DESACTUAR`: `ClassBicho` (`FUN_0055b380`) destruye sus acciones (la lista de `bicho+0x164`), así que ya no hay `acCasa` y nadie entra ni sale;
   - sale de las listas de `FUN_00619940`, `FUN_006197b0`, `FUN_006197f0` y `FUN_00619810`.

En los datos:

- `MAPA0000`: `ALBERGUE01`, `02` y `03` (macro `CASA`), con `CASA01A`, `CASA02A` y `CASA03A`.
- `MAPA0001`: `ALBERGUE_CASETA` con `CASETA`; `ALBERGUE01`, `03`, `04` y `06` con `CASA01`, `CASA03`, `CASA04` y `CASA06A`; `CARCEL_EXT` y `CASA_CARCEL` con `CARCEL01`.
  - El `BUNKER` (macro `CUARTELG`) y `CARCEL_INT` (macro `CARCEL`) no dan `.AcCasaLogica`, y la acción de la macro queda como `$acCasaLogica`. **Inf.**: no es ninguna clase, así que no tienen.

**El boquete** de la bomba (`FUN_004e4c10`) y del barril (`FUN_004e3af0`): el gráfico del bicho pasa a `BOQUETET` (su método `+0x48`), con su volumen `(20, 10)` (§1.13), que entra en la lista de `FUN_006223d0`. **Inf.**: la de las marcas del suelo.

**`AcExplotaTilesBarrera`** (vtable `0x6ed614`; lector `FUN_00505cd0`, tick `FUN_00506010`, mensajes `FUN_005057e0`), la de la barrera de la 2. No tiene que ver con las explosiones:

- Su lector lee `.EXPLOSIONPOINT` (`+0x28`), `.VOLMAPA` y `.TILELIST`, y con `.NPARTICLES` prepara las teselas de esos nombres que saltarán (`FUN_005053d0`, hasta 10).
- Solo se pone en marcha con un `MSGA_IMPACTO` de tipo **3, `ATROPELLO`**, en su estado 1 (`+0x24`; **inf.**: armada): pasa al 2 y las lanza (`FUN_00505560`) hacia un lado u otro. El lado sale de comparar el `+8` del emisor (**inf.**: su x) con la x de `.EXPLOSIONPOINT`; sin emisor, el lado 1.
- Su tick mueve las teselas (`FUN_005057b0`) y, a los 100 ticks, manda `MSG_DESORGANIZAR`, `MSG_DESACTUAR` y `MSGA_ARGG` a su bicho.
- La otra acción de la barrera, `acBarrera` (vtable `0x6eb67c`, mensajes `FUN_004e2d90`), no atiende `MSGA_IMPACTO`. Así que una explosión no le hace nada a la barrera: la rompe el vehículo que la atraviesa.

## 2. Lo que hace el port

- **La explosión** (`explode`, con un `Blast`: punto, sector, tipo, radio, potencia y emisor).
  - A los **personajes** de la lista de la física (`inPhysics`: ni el que va en un vehículo, ni el camuflado, ni un cuerpo, ni el que está en una casa o lo llevan) y a los **objetos** de alrededor (sin el emisor ni lo que va dentro de otro) que alcanza `blastReachesBody` (§1.2):
    - un personaje con `acMuerte` recibe `World.impact` ([muerte.md](muerte.md));
    - la balsa a flote, `impactRaft`: lo reparte entre los de dentro y, vacía, se pincha ([vehiculos.md](vehiculos.md#la-balsa-pinchada-obs));
    - una bomba explota en su tick siguiente (`impactBomb`);
    - un barril se marca como tocado (`impactBarrel`);
    - un vehículo con `acExplotaVeh` cuenta el impacto (`hitWreck`, §1.10).
  - A los **destructibles** que `blastTouches` y `blastReachesVolume` (§1.4) les llega `hitRuin`. Si son la parte de otro (`forwardTo`), el impacto pasa a esa otra.
  - «Alrededor» es `blastAround`, la prueba de `FUN_0043e170` de §1.2: el cilindro de la explosión contra el del cuerpo, con su radio y su alto (los personajes, `UNIT_RADIUS` 10 y `UNIT_HEIGHT` 40; los objetos, los suyos), o contra su casco, en un vehículo.
    - **Inf.**: en el casco, el círculo contra el polígono de `FUN_0043db30` es el mismo que el de §1.4.
    - Una bomba de radio 200 mata a un personaje de pie en el suelo hasta a menos de 210 en horizontal.
  - **Nuestro**: no hay rejilla. El mundo mira a todos los personajes y objetos, con el mismo resultado.
- **El barril** (`barrelTick`): `BARREL_BLAST` = `{ tipo 2, radio 100, potencia 20000 }`, su boquete y `XPLO`. Lo revientan:
  - el tiro de pistola (`DISPARO`, desde `shotSink`) y el polvo de una bala de la metralleta del comando ([disparo.md §1.10](disparo.md#110-la-metralleta-del-comando-metralleta));
  - la bomba;
  - otro barril;
  - la explosión de lo que se destruye.
- **El camión** (`Wreck`, en [src/sim/wreck.ts](../../src/sim/wreck.ts); `wreckOf` lee su `acExplotaVeh` del MIS y de la macro). Es §1.10 tal cual:
  - lo revientan 30 tiros de pistola (`shotSink`) o balas de metralleta (su polvo), una bomba o una explosión menor (la de un barril);
  - al ceder (`hitVehicle`), su motor se para y se calla; ya no se sube nadie ni se conduce (`wrecked`). **Nuestro**: sigue siendo sólido donde quedó, y los que van dentro pueden bajar;
  - su tick (`stepWreck`): `XPLO` y su explosión (200, 180, `EXPLOTAVEH`), su secuencia `EXPLOTADO` a los 4 ticks, las llamas y el bucle `YAMA`, que baja al final;
  - cada llama es un `Flash` con `element`: dura su secuencia (11 ticks) y se pinta ordenado con el mapa y los personajes (`LiveEffects`), con su círculo de 40 × 40 (§1.13). **Nuestro**: sin la acción que la quita. La semilla es la de su nombre;
  - **nuestro**: los que van dentro están en su sitio, así que su explosión los alcanza (al conductor de la 2, si lo revientan mientras llega). Ver §1.10;
  - sus escombros, al enseñar los restos (§1.11), con sus chispas.
- **Lo que se destruye** (`Destructible`, en `destructible.ts`):
  - el receptor y el tick de §1.6, con los mismos pasos, contadores y números al azar;
  - **nuestro**: la semilla es `footprintSeed(nombre)`, determinista.
  - El mundo reacciona a lo que devuelve su tick (`stepRuin`):
    - al empezar, `.SONFIS` en su sitio, su explosión y sus escombros (`DestructibleInit.debris`, que `missionRuins` saca del `EXTRAINFO` de sus polígonos de `.CAMBIATILES`);
    - en el cambio de teselas, añade sus `.CAMBIATILES` a `World.tileSwaps`;
    - el bucle del fuego va en `sound`, como los demás sonidos unidos a algo.
  - Lo que empieza a destruirse en un tick tiene su primer tick en el siguiente.
- **Qué se destruye en cada misión** (`missionRuins`, en el motor y sin Pixi): §1.8 tal cual, a partir del VOL, de las entidades y de `houseExplosions` (`.AUTOEXPCASAS` y `.CASASFUERTES`, que lee `resolveHouseExplosions` de [src/formats/mis.ts](../../src/formats/mis.ts) y que el conversor deja en `mission.json`).
  - De los elementos del MIS: `.DETECTAEXPLOSION` con `acExplotaCasa`, o con `acExplotaEstatico` y su `.CAMBIATILES` o `.VOLTOKENLLAMAS`.
  - Con `AcTransmiteImpacto` y `.CEREBRO`, pasa sus impactos.
  - El volumen sale de su colisión, girado según su ángulo.
- **En el mapa** ([src/engine/scenes/mapViewer.ts](../../src/engine/scenes/mapViewer.ts), `swapTiles`): cada tesela guarda el sprite que enseña ahora (`TileRecord.current`).
  - El cambio de §1.7 cambia sus sprites. `NADA` los oculta. Otro nombre los vuelve a crear con su recorte.
  - Las `-R` se muestran: el atlas ya las trae con el guion.
  - Después reordena, vuelve a cocer el mapa e invalida los ocluyentes, que se clonan solo con lo visible.
- **Las llamas** (`FlameLayer`): cada tesela `-E` de `.VOLTOKENLLAMAS` pinta, sumado, el fotograma de `EXPL_SOLIDA2` que da `Destructible.flames`, en su centro menos el desplazamiento del fotograma 0.
  - Como son teselas de ese polígono, van donde va él en el orden del mapa: lo que el mapa cocido pinta después del polígono se pinta otra vez encima (recortado a las llamas, `OccluderOverlay`), y los personajes se ordenan con el polígono.
  - **Nuestro**: si el polígono no está entre lo cocido (todas sus teselas ocultas), decide la comparación de volúmenes, como con un personaje.
- **Los escombros** (`Debris`, en [src/sim/debris.ts](../../src/sim/debris.ts); `World.debris`): §1.11 tal cual, con su tabla de ANM ([src/formats/debris.ts](../../src/formats/debris.ts)), sus números, su gravedad, sus botes, la pared y el agua.
  - Se pintan como un elemento más (`LiveEffects`), ordenados con el mapa y los personajes con su círculo plano de radio 20 (`DEBRIS_SORT`, §1.13). Los de una casa (`Debris.late`) entran en el orden después de los demás.
  - **Nuestro**: el orden de lo vivo es el del port (`liveOrder`, sobre el mapa cocido), no la lista de `FUN_00622c50`; de ella, solo que los de una casa van al final.
  - Los SEC que miran: su sector en planta (`containsPoint`), el de debajo (`locate`, **nuestro** entre sectores que se solapan: el más cercano en z), su plano, el agua y las normales de `inwardNormal`.
  - **Nuestro**: el `rand` es el de MSVC con una semilla del mundo (`PSTExpl`), no el global. Los lanzados en un tick vuelan desde el siguiente. No chocan con nada que no sea el SEC.
  - **Nuestro**: sin la velocidad de su animación (todas sus secuencias son de un fotograma).
- **Las chispas** (`Sparks`, en [src/sim/sparks.ts](../../src/sim/sparks.ts); `Debris.sparks`, y las del polvo de los tiros, `Dust.sparks` con `dustSparks`: 16, del color del suelo, [disparo.md §1.10](disparo.md#110-la-metralleta-del-comando-metralleta)): §1.14 tal cual, con sus números al azar, sus factores, su caja, sus colores y su coma fija. El mundo las mueve después de su trozo, en su punto proyectado (`WorldOptions.project`); se apagan cuando el trozo para y se van con la última.
  - El motor (`LiveEffects`) pinta cada viva como un sprite de 2 × 2, de su color, debajo del sprite de su trozo y en su sitio del orden. Lo que va delante del trozo las tapa también (`LiveUnitView.under`, `underBounds`).
  - **Nuestro**: se mueven siempre, se vean o no (el original, solo si las pintó en el fotograma anterior). El contador global de las fases de color empieza en 0. La proyección es la del port ([projection.ts](../../src/engine/map/projection.ts)). Sin un `project`, no hay chispas.
- **La sacudida** (`Shake`, en [src/sim/shake.ts](../../src/sim/shake.ts); `World.shake`): la bomba la pone en marcha y el mundo cuenta sus ticks después de las pisadas. La curva, `shakeAmplitude`, es la de §1.12, tal como está en el código.
  - El motor, en cada fotograma, mueve el mapa entero `shakeOffset` píxeles del mapa (`rand · valor / 3`, truncado, en x y en y) con `GameSessionContext.shake`.
  - **Nuestro**: el mapa entero, no cada pieza por su cuenta; y nada en pausa.
- **Las casas del MIS que caen** (`HouseInit.falls`, de `missionHouses`; `houseFalls`): §1.15 tal cual. Cuando lo de su `.TOKENCASA` empieza a ceder (una casa o un árbol, `hitDestructible`; o un vehículo, `hitWreck`), los que están dentro reciben el impacto (`BOMBA`, 100, de sí mismos) y mueren dentro, sin que se les vea, y la casa ya no deja entrar ni salir a nadie (`linkEntry`, `linkEnter`, `linkLeave`).
  - **Nuestro**: el aviso es directo, sin la suscripción del primer tick ni la cola de mensajes. Después de los impactos, la casa manda su `dead` a la misión ([ruidos-eventos.md](ruidos-eventos.md)).
- **Quemar al que lo toca** (`DestructibleInit.burns`, de `.QUEMA` en `missionRuins`; `burnsOnContact`; `burnOnContact`): §1.6 tal cual. Mientras se destruye, desde el tick en que cede hasta que queda en ruinas, cada personaje de la lista de la física (`inPhysics`) que toca su volumen (`bodyTouches`: las alturas y los cilindros de `FUN_0043e170`) recibe `FUEGO` de esa potencia, cada tick. Solo lo lleva un elemento del MIS con `CHOC` en `.LISTAS` (`inPhysicsList`); en los demás, `burns` es 0. En las dos misiones no hay `.QUEMA`, así que no pasa nunca.
  - **Supuesto**: contra un polígono (`FUN_0043db30`, sin leer), el círculo del personaje y el polígono se solapan, como en la explosión. **Inf.**: el que está dentro de una casa no está en la lista.
  - **Nuestro**: el vehículo que revienta no quema (no hay `.QUEMA` en sus datos, y su casco no deja que nadie lo solape).
- **El volumen de la bomba y del barril que estallan** (`explosionSort`, `EXPLOSION_SORT`): el motor los ordena con su círculo de §1.13, `(20, 10)` la bomba y `(−1, 40)` el barril (`LiveUnitView.sortHeight`, `sortRadius`).
- **Lo que se pinta vivo** (`LiveUnitView`): un sprite con el bit 2 de los flags de su ANM se pinta sumado, como los fogonazos y las llamas. Solo lo llevan las ANM de efectos (explosiones, fuego, disparos, hélices), así que la explosión de la bomba y del barril también.
- **Conversor:** `tools/elements.ts` añade `EXPLOS1`, `BOQUETET` y `EXPLCASA` a toda misión con bomba o barril, y las ANM de escombros de los `EXTRAINFO` de su VOL (`debrisAnims`: de todos los polígonos que tienen, se destruyan o no).
- **Sonido:** `convert:audio` exporta `OLEAJE`, `DERRUMBE`, `MEGAEXPL` y `LLAMAS` ([src/audio/effects.ts](../../src/audio/effects.ts)).
- **Consecuencia inferida:** la explosión de una casa o de un árbol del VOL tiene potencia 0 (`.DANO` por defecto).
  - A un personaje no lo mata. Le hace la herida de daño 0: `HERIDO1` y `SD` o `HERI`.
    - **Obs.:** `FUN_00513210` no mira si la potencia es > 0. Con la energía por encima, la resta, pone el estado 5 (`TOCADO`) y toca `HERIDO1` (salvo con `bicho+0x138` o el bit `0x20000`) y la voz.
    - **Inf.:** que la potencia sea 0 es por el `.DANO` por defecto.
  - Sí revienta barriles y casas que no sean fuertes: `EXPLOTAVEH` y `EXPLOTACASA` cuentan.

## 3. Abierto

- El empujón (`FUN_005752c0`, §1.2): quién lo nota y cómo se integra.
- La inserción por niveles de `FUN_00622790` en la lista de dibujo (§1.13), y en qué método del mundo van las acciones de los bichos (§1.12).
- A qué lista saca `FUN_006197b0` a un trozo cuando acaban sus chispas.
- Contra un polígono, el contacto de la física (`FUN_0043db30`).
- (No es de las explosiones: la barrera de la 2, `AcExplotaTilesBarrera`, la rompe un `ATROPELLO`, §1.15. El port no tiene la barrera.)
- Del vehículo (§1.10):
  - la acción que quita cada llama (`FUN_0053bdd0(…, 0xca, 400, 0)`);
  - qué listas son las que deja al ceder (¿deja de ser sólido?);
  - qué hace `MSG_DESACTUAR` con su `acPilotaje` y con los que van dentro;
  - si su explosión los alcanza.
- Las otras animaciones de `acExplotaEstatico`, sin `.VOLTOKENLLAMAS`.
- Que los soldados oigan la explosión y reaccionen a ella.
