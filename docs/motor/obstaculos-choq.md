# Obstáculos CHOQ: cómo los usa el original

Qué hace `Commandos.exe` con `CHOQxxxx.VOL` (clave `.ESTATICODINAMICOS` del MIS) y cómo llevarlo al port. Método y herramientas en [ejecutable.md](../formatos/ejecutable.md); formato del fichero en [vol.md](../formatos/vol.md#choqxxxxvol).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce de lo observado y falta comprobarlo.

## Resumen

- Cada volumen del CHOQ se convierte en un **elemento sólido** del mapa (`ClassElementos`, el mismo tipo que los objetos de la misión), con su forma de colisión: círculo de `RADIO` o polígono de `POINT`s, y su altura.
- Los elementos van a un **quadtree** propio del mapa. El buscador de caminos sobre el SEC **no** lo consulta: el A* sigue siendo solo de sectores.
- Lo consultan tres cosas: la **física de cada tick** (choque y deslizamiento), la **prueba de "ir en línea recta de A a B"** que usan el seguidor de ruta y la búsqueda local en rejilla para rodear obstáculos, y los **disparos**.
- En MAPA0000 hay 34 volúmenes: 31 troncos (círculos de radio 5) y 3 polígonos de 4 puntos de unas 10 unidades. **9 están dentro de la zona por la que anda el comando** (su componente de 78 sectores).

## 1. Carga (observado)

| Paso | Dirección | Qué hace |
| --- | --- | --- |
| Nombres de fichero de la misión | `FUN_00592e50` | lee `.ESTATICODINAMICOS` del MIS |
| Carga del mapa | `FUN_00637d90` | llama a `FUN_0061a710` (VOL), `FUN_00617270` (SEC) y, para el CHOQ, `FUN_0061b660` |
| Cargador del CHOQ | `FUN_0061b660` | prepara el quadtree en `mapa+0x154` con el rectángulo del grafo SEC (`[mapa+0x150]+0x24…+0x30`), lee el fichero y reparte los elementos |
| Parser | `FUN_0061b440` | tabla propia: `MAPDIMXY` y `MAPTABPOLYS` (`FUN_0061b1b0`), distintos de los del `MAPAxxxx.VOL` |
| `POLY` | `FUN_0061a970` | crea un `ClassElementos` (`0xfc` bytes) llamado `STATICDINAMIC_<nombre><nº>` |
| Cierre del polígono | `FUN_0061a420` | posición `(cx, cy, cz)` en `+8…+0x10`; lo mete en la lista general de elementos (`mapa+0x1d0`) y en la de estáticos-dinámicos (`mapa+0x278`, bit `0x40` en `elemento+0x38`); si es polígono, calcula su forma (`FUN_0061df30`) |
| Quadtree | `FUN_006211a0`, `FUN_00620f00` | se llena con la lista `mapa+0x278`; un nodo (`0x34` bytes) se divide en 4 cuando tiene más de 4 elementos, hasta 10 niveles |

`mapa` es el objeto global `[0x7b72f0]`.

### Forma del elemento

| Campo | Valor |
| --- | --- |
| `+0x50` | tipo de forma: **2 = círculo** (`POLY` sin puntos, con `RADIO`), **4 = polígono** (con `POINT`s). `FUN_0061a970`: `2 + 2·(nVert ≠ 0)` |
| `+0x54` | radio |
| `+0x58` | altura (`POLY …,altura,…`) |
| `+0x60` | número de vértices |

La rutina de choque (`FUN_0043e170`) conoce además el tipo 1 (cuadrado alineado con los ejes, de semilado = radio). Las combinaciones que trata: cuadrado-cuadrado, círculo-círculo, cuadrado-círculo, polígono-polígono (`FUN_0043ac60`), cuadrado-polígono (convierte el cuadrado en polígono) y círculo-polígono (`FUN_0043db30`).

**Antes de comparar en planta, mira la altura:** dos formas solo chocan si sus intervalos `[z, z + altura]` se solapan.

### La forma del comando

El bicho también es un elemento con forma: `.VOLCOLISION [ CILINDRO [ .R 10 .H 40 ] ]` en su bloque del MIS. La lee el bicho (`FUN_0055e280`); `.RENDERVOL`, que el comando también trae con los mismos valores, la lee el gráfico (`FUN_0056c6d0`). En el lector de formas, `CILINDRO` pone el tipo 2 (`0x56c0ea`). **El comando es un círculo de radio 10 y altura 40.** Que `.R` y `.H` vayan a `+0x54` y `+0x58` es inferido (encaja con cómo los lee `FUN_0043e170`).

## 2. Física de cada tick (observado)

El método 3 de `ClassEngineJuego` (`FUN_005926a0`) es el paso de física:

1. `FUN_004367d0` fija el mundo de colisión: `DAT_00776fa8` = grafo SEC y `DAT_00776fac` = **quadtree del CHOQ**.
2. `FUN_004406a0` recorre los bichos (`mapa+0x218`) y, para cada uno, `FUN_00440430` mueve su simulador:
   - el paso del tick es un vector de velocidad `(dx, dy, dz, dÁngulo)` del simulador. En cada intento, el método 16 de `SimPeaton` (`0x460b70`) lo limita: si en planta mide más que el radio del bicho (`sim+0xc0` = radio²), lo acorta a esa longitud; el giro, a ±45° (`sim+0xc4`);
   - prueba la posición `actual + paso` con `FUN_00440270`. Si un choque la rechaza, la respuesta **corrige el paso** (no la posición), y el intento siguiente parte del paso corregido. Hasta 3 intentos;
   - si ninguno vale, **se queda donde está ese tick**: el método 12 de `SimPeaton` (`0x4355e0`) marca `sim+0xa8 = 1` (bloqueado) y no se reintenta más.
3. Después, otra pasada con solo las colisiones entre bichos (bit `0x10`).

`FUN_00440270(…, flags)` valida un paso por fases. Los bits los da el simulador (método 4): `SimPeaton` devuelve `0xff`, y la física del tick usa `0xff & ~0x10`. Que una fase corrija el paso lo decide además el parachoques, que tiene apagadas las respuestas que le marca el motor ([máscara de fases](#la-máscara-de-fases-del-motor-observado)).

| Bit | Función | Qué comprueba |
| --- | --- | --- |
| 1 | `FUN_00439030` | **cruce de sectores**: recorre de arista en arista (`FUN_00437450`) los sectores que atraviesa el paso y pregunta al simulador en cada cruce (método 17 de `SimPeaton`, `FUN_00461de0`: transitable y desnivel). Si no puede cruzar, recorta el paso hasta donde corta la arista (`FUN_00437540`) y le suma 0,01 en la dirección de la normal de la arista (`[2]`, `[3]` del registro). No resbala por la pared: se para en ella. Al cruzar de verdad avisa al simulador (método 18) |
| 2 | `FUN_00439350` | **altura**: si la posición nueva queda más de 0,01 por debajo del plano del sector, el parachoques (método 4; el peatón responde 3) sube el paso hasta el suelo |
| 4 | `FUN_0043d3d0` | **paredes con el cuerpo**: el cuerpo contra las aristas del SEC que no se pueden cruzar (abajo) |
| **8** | **`FUN_0043ec10`** | **elementos del quadtree del CHOQ** |
| `0x10` | `FUN_00440010` | otros bichos (`FUN_0043f4a0`) |

### Choque con un CHOQ (`FUN_0043ec10`)

Recorre el quadtree recursivamente. Para cada elemento:

1. **Filtro:** distancia en planta del elemento a la posición nueva `≤ radioElemento + radioBicho + 0,01`.
2. **Contacto exacto** con `FUN_0043e170` (forma contra forma, con la altura). Devuelve el tipo de contacto, el punto y la normal: tipo 5 = círculo (punto = centro, con su radio), 2 = lado del cuadrado, 3 y 4 en los casos de polígono.
3. `FUN_0043c560` mira si la línea entre los dos está tapada por el SEC (bit `0x100`) o por otro CHOQ (bit `0x200`). El peatón no lleva esos bits: para él nunca está tapada.
4. **Respuesta:** el parachoques del bicho (método 5; `ParachoquesPeaton` en `0x4607e0`) avisa al bicho (su método 20) y devuelve:
   - **3** (lo normal en el peatón): `FUN_0043e9d0` corrige el paso según el contacto (abajo) y la fase falla, así que se reintenta con el paso corregido.
   - 2: `FUN_004356b0` pone el paso a cero: el bicho se para.
   - 0 si el bit 8 de `parachoques+0x24` está activo: no choca.

Solo se trata **el primer contacto** de cada intento: tras corregir el paso, `FUN_0043ec10` devuelve "no vale" sin mirar más elementos.

### Corrección del paso (observado)

`FUN_0043e9d0` elige según el contacto del obstáculo, y después según la forma del bicho (el peatón es un círculo):

| Obstáculo | Función | Peatón (círculo de radio `r`) |
| --- | --- | --- |
| tipo 1 | `FUN_004356b0` | paso a cero |
| círculo (5) de radio `R` | `FUN_0043d110` → `FUN_0043cd70` | **órbita** alrededor del centro con radio `r + R + 0,01` |
| vértice de polígono (3) | `FUN_0043d110` → `FUN_0043cd70` | órbita alrededor del vértice con radio `r + 0,01` |
| arista de polígono (4) | `FUN_0043c720` | **deslizamiento** sobre la recta de la arista desplazada `r + 0,1` |

**Órbita** (`FUN_0043cd70`): el punto nuevo queda sobre la circunferencia de radio `ρ` (el de la tabla, como mínimo 1) alrededor del centro, a la **misma distancia de la posición actual que el paso original**. Es el corte de esa circunferencia con la de radio `|paso|` centrada en el bicho (ley de los cosenos sobre el ángulo en el centro), del lado hacia el que apuntaba el paso (signo del producto vectorial entre la dirección centro→bicho y el paso). Si el paso es tan corto que no llega a la circunferencia, el punto queda en la dirección centro→bicho, a distancia `ρ`. Si el bicho está justo en el centro (`d² < 0,0001`), se desempata con tres números del generador de la física (el de MSVC en `0x7772c8`, `FUN_005c0930`, de 0 a 32767; su semilla se repone al empezar cada paso de física con el hash de `"FISICA_SEED"`, `FUN_004367d0`): al paso, como mínimo 1, se le suma `r·0,5/32767 − 0,25`, y a cada componente de la dirección, `r·0,2/32767 − 0,1`. Así el bicho rodea el tronco sin perder velocidad.

**Deslizamiento en una arista** (`FUN_0043c720`): con la normal `n` de la arista, se mide la coordenada a lo largo de la arista de la posición actual y del destino. El avance a lo largo se limita a la longitud del paso (`FUN_0041d1f0`) y el punto nuevo se pone sobre la recta paralela a la arista a distancia `r + 0,1`. Si el avance a lo largo es menor de 0,1, el paso queda a cero.

El mismo par de funciones (`FUN_0043d110`, `FUN_0043c720`) lo usa la fase de sectores (`FUN_0043d3d0`) con las paredes del SEC.

### Paredes con el cuerpo (fase 4, observado)

`FUN_0043d3d0` prueba el cuerpo contra las aristas del SEC en la posición nueva:

1. **Qué aristas mira.** Recorre en anchura los sectores desde el de la posición nueva (cola de hasta 1023, marca de visita en `sector+0x70`). En cada uno mira las aristas en las que el centro está del lado de dentro y a no más de `radio + 0,01` de la recta (`x·n.x + y·n.y + c`, con la normal interior de `[2]`, `[3]` y `[4]`). El sector del otro lado de cada arista tocada entra en la cola.
2. **Contacto** (`FUN_0043a460`, cuerpo circular): con la **arista** si la distancia a la recta es menor que `radio + 0,01` y el centro cae estrictamente entre sus extremos; si no, con un **vértice** (primero `p`, luego `q`) a menos del radio. El registro de la arista lleva su primer vértice y su normal; el del vértice, el punto.
3. **Si frena** lo decide el método 3 del parachoques (`ParachoquesPeaton`, `FUN_00460de0`):
   - el vecino no existe o no se puede pisar (`FUN_00460d30`, flag 4 o agua profunda) → frena (3), salvo que el sector actual del bicho sea ese vecino (0);
   - el vecino se puede pisar: se comparan las alturas de los dos sectores en la proyección del centro sobre la recta de la arista. Frena si el vecino está más de **15** por encima (`parachoques+0x14`) o más de **20** por debajo (`+0x10`); una bajada no frena si el bicho está más de 21 por encima de los dos;
   - las cintas transportadoras (tipo 4) tienen excepciones en los dos sentidos (según la dirección de la cinta y la velocidad del bicho, `FUN_004368c0`).
4. **Respuesta** (3): arista → **deslizamiento** a `radio + 0,1` (`FUN_0043c720`); vértice → **órbita** con `ρ = radio + 0,01` (`FUN_0043d110` → `FUN_0043cd70`). La fase falla y se reintenta con el paso corregido. Solo se trata la primera arista que frena; las que no frenan no cambian nada.

Un cuerpo poligonal (la lancha) pasa por la misma fase: la búsqueda es la misma, el contacto es el de `FUN_0043a460` para un polígono (lado, vértice o arista dentro del casco) y la corrección, la de `FUN_0043c720` para esos casos. Detalle en [vehiculos.md](vehiculos.md#el-casco-contra-las-paredes-observado).

**Avisos.** En la primera pasada de cada tick (la que lleva paso), el parachoques avisa además:

- al simulador (`SimPeaton` método 19, `FUN_00461790` → `FUN_00435180`): si la arista da a una cinta y el sector desde el que se toca no lo es, empuja 8 unidades en la dirección de la cinta;
- al motor (`MotorAliado` método 32, `FUN_00445f20`): si la arista no frena, apunta el sector vecino en una lista de hasta 8 sin repetidos (`FUN_00440ff0`; la lee `MSGO_MOTOR_GETSECTORESPISADOS`, para bucear: [verbos.md §1.8](verbos.md#18-camuflarse-y-bucear-obs)); si frena y el motor no sigue una ruta (`+0xa4 = 0`), empieza a bordearla (`FUN_00444200`, el mismo bordeo que con un CHOQ);
- si frena, al bicho (`ClassBicho` método 9, `FUN_00558a40`), que manda `MSGA_COLISION_MURO`. La orden "ir a" pone el bit `0x10` (`FUN_0041dd30`) y su tick lo borra sin más (`FUN_0041e4e0`); también lo atienden el lanzallamas y el misil. **El seguidor de ruta no se entera.**

Una arista con el bit `0x100` que se toca sin frenar llama a `FUN_005f0d80` (sin leer).

### La máscara de fases del motor (observado)

Con la fase 4, el cuerpo (radio 10) no podría acercarse a menos de 10 de una pared que frena, y ni la ruta ni la rejilla tienen en cuenta el radio. En MAPA0000, 162 de los 2730 extremos de portal estrechados (las esquinas posibles de la ruta, a 11 del vértice **a lo largo** del portal) quedan a menos de 10 de una pared. El destino corregido queda a 8 de la pared (`FUN_00570ea0`) y las celdas de la rejilla solo se comprueban contra los troncos. Si el comando no se atasca en esos puntos es porque, **mientras sigue una ruta, el parachoques no responde a las paredes**:

- **El motor pone la máscara.** Cada cambio de estado del motor (`FUN_004421c0` en el del comando, `FUN_004474e0` en `MotorAndante`) llama a `FUN_00460980(máscara, 0)`. La máscara es **`0xfb`** (sin el bit 4) si el motor sigue una ruta (`motor+0xa4`): estado 3 con subestado 2 (el destino o una celda, método 21) o 3 (un punto entre sectores, método 22), o rodeando (4 o 5) desde uno de esos dos. En cualquier otro caso es `0xff`. La orden directa de un soldado (`MSGO_MOTOR_GOTO` → método 20 de `MotorAndante`, `0x448710`) deja el estado 3 con subestado 1, así que lleva `0xff`.
- **`FUN_00460980(m, 0)`** pone `sim+0xb4 = m`. En `sim+0xbc` deja los bits que se encienden (`m & ~antes & 0xe`) y conserva los que ya tenía y que `m` mantiene. Con el segundo argumento distinto de 0 (los constructores y reinicios de los motores, siempre con `0xff`) pone `+0xbc = 0`. `MSGO_MOTOR_SETTESTS`, el único mensaje que pasa otra máscara, no lo manda nadie.
- **Cada tick**, todos los estados del motor llaman a `FUN_00461220` (el 0 y el 2 con paso nulo, `FUN_00445d10`), que copia `+0xb4` en `+0xb8`. El método 9 del simulador (`FUN_00460c70`) le da al parachoques `+0x20 = sim+0xa4`, `+0x24 = ~sim+0xb8 | sim+0xbc` (las respuestas apagadas) y `+0x28 = 0`.
- **El método 3 del parachoques** (`FUN_00460de0`), si la pared frenaría, marca `parachoques+0x28 |= 4`. Si el bit 4 de `+0x24` está encendido, **responde 0**, y el cuerpo sigue contra la pared o se mete en ella. El centro no la cruza, porque eso lo controla la fase 1, que no depende del parachoques.
- **El método 10** (`FUN_00461c90`) deja en `+0xbc` solo los bits que están en `+0x28`.

Así, a lo largo de la ruta el cuerpo roza o pisa las paredes y solo el centro se queda fuera. Al llegar a un sector (subestado 3, `FUN_00442780`) el estado no cambia. Al llegar al destino, `FUN_00442a60` llama a `FUN_00460980(0xff, 0)` y pasa al estado 0, con lo que la fase 4 vuelve. Pero el bit 4 se queda en `+0xbc` mientras el cuerpo siga tocando una pared que frena, así que **no lo empuja fuera**; la fase 4 vuelve a actuar en el primer tick sin ese contacto. Con la orden directa de un soldado, el cuerpo se queda a su radio de las paredes, y un punto junto a una pared no se alcanza ([atasco](#atasco-observado)).

### Atasco (observado)

Cada tick, el método 10 del simulador (`FUN_00435d80`) cuenta los ticks **atascados** (`sim+0xac`) y los libres (`sim+0xb0`). Un tick está atascado si ningún intento del paso valió (método 12, `sim+0xa8 = 1`) o si el motor pidió moverse (`sim+0xa4`, `FUN_004354e0`) y el paso corregido quedó en nada: `|paso|² < 0,0001` y `|giro| < 0,01`. Con **más de 16** atascados, avisa al motor (método 30, `FUN_004441a0`), anula el paso y vuelve a contar; con más de 4 libres, vuelve a contar.

El motor, si no estaba bordeando, apunta el tick (`+0x150`), marca `+0xbc = 1` y pasa a estado 0 (`FUN_004421c0`): con un objetivo pendiente manda `MSGA_MOTOR_DESTINOINALCANZABLE`. El seguidor (`FUN_0048e890` / `FUN_0048e8d0`), si sigue la ruta de sectores, lanza la búsqueda local **sin obstáculo** (`FUN_0048e1b0(0)`) y termina la orden si falla (`FUN_0048d750`); si ya iba por las celdas de una rejilla, termina la orden. Sin obstáculo no se mira "el mismo obstáculo a menos de 8" y `SeekBackToPath` (`FUN_00488870`) no hace nada: en el sector del destino va derecha a él, y si no, prueba los puntos siguientes de la ruta.

Es lo que resuelve un punto que el cuerpo no puede alcanzar: el destino corregido 8 dentro de un sector junto a una pared (el cuerpo se queda a 10,1), una celda de rejilla o una esquina de la ruta pegadas a un muro.

### El motor rodea el obstáculo (observado)

`MotorAliado` método 33 (`FUN_00446060`) recibe el contacto (tipo en `[0]`, normal en `[4],[5]`, punto en `[6],[7]`, radio en `[8]`):

- tipo 5 (círculo) → `FUN_00444790(cx, cy, r)`; tipo 3 (vértice) → `FUN_00444790(x, y, 0)`;
- tipo 4 (arista) → `FUN_00444200`.

**Rodear un círculo o un vértice** (`FUN_00444790`, modo `motor+0xdc = 2`):

1. Si ya estaba rodeando ese mismo centro (o lo rodeó hace menos de 12 ticks: `FUN_00445d10` borra `+0xdc` pasado ese tiempo), se rinde (`FUN_00441af0`, abajo).
2. Guarda el centro (`+0xe8`, `+0xec`) y el radio de rodeo `ρ = radioBicho + r + 2` (`+0xf0`; el 2 es el double de `0x6de010`).
3. Calcula los **dos puntos de tangencia** desde el objetivo del motor (`+0xc8`, `+0xcc`) a la circunferencia de radio `ρ`: con `D` = distancia del centro al objetivo, `cos θ = ρ/D` (1 si el objetivo está dentro) y `sin θ = √(1 − cos²θ)` (`0x4448f8`).
4. Elige uno:
   - si el contacto es casi un punto (`r < 2`), el lado que ya tenía (`+0xf8` o `+0x100`) o, si no hay, el lado en que está el bicho respecto a la recta centro→objetivo;
   - si no, comprueba si el bicho podría estar en cada punto (`FUN_00440270` con la posición). Si solo vale uno, ese; si valen los dos, la misma preferencia; si no vale ninguno, se rinde.
5. Guarda el lado (`+0xf8`) y, como **ángulo de salida** (`+0xf4`), el ángulo polar del punto elegido visto desde el centro (`0x444b00`). Pasa al estado de rodeo (`FUN_004421c0(3, 4)`).

**Bordear una arista** (`FUN_00444200`, modo `motor+0xdc = 1`), con la arista `A–B`, su normal `n` y la tangente `t = (n.y, −n.x)`:

1. Holgura `c = radioBicho + 4`. Si el objetivo está del lado libre a más de `c` de la recta, no hace nada.
2. Mide a lo largo de la arista (coordenada sobre `t` desde `A`) el objetivo, el bicho y la longitud `L`.
3. Si el objetivo queda frente a la arista, el motor apunta a un objetivo intermedio frente a él a distancia `c` (`+0x60`, `+0x64`) y el final del bordeo es la coordenada del objetivo. Si no, el bordeo acaba pasado el extremo más cercano al objetivo: `L + c` o `−c`.
4. El lado (hacia `A` o hacia `B`) es el del final del bordeo, salvo que contradiga el lado anterior. Guarda la recta: punto base `A + c·n` (o `B + c·n`), dirección `±t` (`+0xf0`, `+0xf4`), final (`+0xf8`) y rumbo en grados (`+0xfc`).
5. Si el recorrido que queda es menor de 2,5, no bordea (`FUN_00441200(0)`, `FUN_004421c0(0, 0)`).

**Conducción en cada tick** (`FUN_00442f50`, desde el método 16 del motor, `FUN_00445d10`). La velocidad es la del motor (`+0x58`), a la mitad en agua:

- **Modo 1 (arista):** el punto siguiente está sobre la recta guardada, `velocidad` más adelante de la proyección del bicho. Gira hacia el rumbo `+0xfc`. Cuando la proyección pasa el final, vuelve al objetivo normal (`FUN_004421c0`).
- **Modo 2 (círculo):** suma o resta al ángulo polar del bicho `velocidad/ρ` (en grados), según el lado. El punto siguiente es el de la circunferencia con ese ángulo, y el bicho mira en la tangente (±90°). Cuando su ángulo polar cruza el ángulo de salida (menos de 90° de diferencia), vuelve al objetivo normal.

**Estados del motor** (`FUN_004421c0(estado, subestado)`, en `+0x90` y `+0x94`): al entrar en rodeo (estado 3 con subestado 4 o 5) guarda el estado anterior en `+0xe0`/`+0xe4`, y al salir del rodeo vuelve a él si el motor tiene objetivo (`+0xc4`) o a `(0, 0)`. Si pasa a estado 0 con un objetivo pendiente, manda `MSGA_MOTOR_DESTINOINALCANZABLE` al seguidor de ruta, que entonces lanza la búsqueda en rejilla (§3). Más de 11 entradas seguidas en el estado 1 lo hacen rendirse (`+0x160`). El método 16 del motor (`FUN_00445d10`) conduce según el estado.

**Conducción normal** (estado 3, subestados 1 y 2, `FUN_00442a60`): avanza hacia su objetivo inmediato (`+0x60`, `+0x64`) a su velocidad (la mitad en agua; en los 4 últimos pasos, en pasos iguales) y lo da por alcanzado cuando está más cerca que `√+0xb0` (subestado 1) o que **1** (subestado 2). Si era un punto normal, manda `MSGA_MOTOR_PUNTOALCANZADO`; si era un objetivo intermedio (`+0xbc = 1`), primero se gira en el sitio (estado 2) y luego pasa a estado 0, que manda `DESTINOINALCANZABLE`.

**Rendirse** (`FUN_00441af0`) es poner como objetivo intermedio la posición actual del bicho: lo alcanza al instante, se gira y avisa "destino inalcanzable".

**Con el seguidor de ruta el motor no rodea.** El seguidor manda los puntos entre sectores con el método 22 (`FUN_00443d70`, estado 3 con **subestado 3**) y el destino y las celdas con el método 21 (`0x443f80`, **subestado 2**); en los dos `+0xa4 = 1`: `FUN_00446060` no atiende los contactos y la [máscara de fases](#la-máscara-de-fases-del-motor-observado) es `0xfb`. Detalle en [navegacion.md](navegacion.md#andar-la-ruta). El rodeo del motor es para movimientos directos (subestado 1). Cuando el comando sigue una ruta, los troncos los resuelven la corrección del paso (arriba) y la búsqueda en rejilla del seguidor (§3).

`MotorAndante`, `MotorPablo` y `MotorPerro` tienen el mismo par de métodos (33 y 34). El contacto de la fase 8 llega al motor así: el método 5 de `ParachoquesPeaton` (`0x4607e0`) llama al método 20 del simulador (`SimPeaton`, `0x460b50`), que, si `sim+0xbc` no tiene el bit 8 (nunca lo tiene: las máscaras son `0xff` y `0xfb`), llama a `FUN_004351e0` → método 33 del motor, con 1 si el parachoques es el principal (`sim+0x24`) y el registro del obstáculo; luego marca `+0x28 |= 8` y responde 3.

### El motor de los soldados rodea lo que toca (`MotorAndante`, observado)

Los soldados andan con `MotorAndante` (vtable `0x6de47c`), sin seguidor de ruta: las patrullas, las formaciones y el cerebro le mandan `MSGO_MOTOR_GOTO` (método 20) con el punto. Su rodeo es distinto del del comando.

**La orden** (método 20, `FUN_00448710`): la velocidad vuelve a la suya (`+0x58 = +0x8c`; `MSGO_MOTOR_SETVEL`, si llega, la cambia después). El mismo punto (`+0xa0`) mientras anda hacia él o rodea por el camino (`+0x78` y no por ruta, `+0x74 = 0`) no cambia nada más: el rodeo sigue (solo suma `+0xf4`). Si no, un punto a menos de 2 (`+0x88` = 4, el float de `0x6de414`, al cuadrado) es `MSGA_MOTOR_PUNTOALCANZADO` en el acto y **el motor sigue como estaba**; uno más lejos es el objetivo y el destino inmediato (`+0xa0` y `+0x60`), `+0x94 = 0`, `+0x9c = 1`, el rumbo hacia él, y estado 3 con subestado 1. Un punto distinto del objetivo anterior borra el rodeo recordado (`+0xb4`).

**Cada tick** (método 16, `FUN_00449ed0`, estado 3): a menos de 2 del **objetivo**, `PUNTOALCANZADO` y estado 0. Si no, con el subestado 1, `FUN_00447cf0(+0x88)`: a 2 o más del **destino inmediato**, el paso recto hacia él a su velocidad (en pasos iguales en los últimos 4, `d / ⌈d/v⌉`; la mitad en agua, y la mitad del giro) y el giro hasta el rumbo, que se renueva a más de √1,5 radios. Más cerca: si el destino era el objetivo, `PUNTOALCANZADO` y estado 0; si era **intermedio** (`+0x94`), el motor mira según `+0x98` (0, como está; 1, al objetivo; 2, de espaldas) y, si el giro es de 4° o más (compara el giro, no su tamaño: uno negativo no cuenta), se gira en el sitio (estado 2) y acaba sin mensaje; si no, estado 0 con `MSGA_MOTOR_DESTINOINALCANZABLE`. Con el subestado 4 (rodeando) apunta el tick (`+0xf8`) y conduce el rodeo (`FUN_00448210`). Al final, en cualquier estado, si han pasado más de 11 ticks desde `+0xf8`, olvida el rodeo (`+0xb4 = 0`).

**Lo avisan** (los dos necesitan un objetivo pendiente, `+0x9c`, y no ir por ruta, `+0x74 = 0`; no miran si ya está rodeando):

- el **método 33** (`FUN_0044a2c0`), desde la fase 8 (arriba): tipo 5 → círculo `(cx, cy, r)`; tipo 3 → círculo `(x, y, 0)`; tipo 4 → arista;
- el **método 34** (`FUN_0044a370`), desde la segunda pasada de la física (`SimPeaton` método 21 → `FUN_00435af0`, tras una respuesta distinta de 0): si la prioridad del otro es mayor que 1 (5 sin simulador; [la tabla](#un-personaje-contra-un-vehículo-un-barril-o-un-nido-observado)) y el otro **no está en marcha**: le pregunta `MSGO_MOTOR_GETENMARCHA` a él (`FUN_0041d100`, a su receptor `bicho+0x208`), y la respuesta empieza en 0. El de un motor es `(motor+0x1c >> 1) & 1` (`0x45ac9b`), que el método 16 enciende en los estados 1 y 3; el de un vehículo, en 2 y 3 (adelante y atrás). El de un barril o un cepo (`MotorObjeto`, método 16 `FUN_0044bd90`) no lo enciende nunca: se rodean siempre. Después, por el tipo, como el 33; con el tipo 1 (el centro dentro del polígono), nada. Con dos cilindros (`FUN_0043e170`), el registro del otro es de tipo 5.

**Rodear un círculo** (`FUN_00449270(cx, cy, r)`):

1. Si recuerda un círculo (`+0xb4 = 2`) con ese mismo centro, se rinde (`FUN_004470d0`: el destino inmediato es donde está, intermedio, `+0x98 = 0`) **sin cambiar de estado**: si estaba rodeando, sigue rodeando.
2. `+0xb4 = 2`, centro (`+0xc0`, `+0xc4`) y `ρ = radioBicho + r + 2` (`+0xc8`).
3. Con `f` = objetivo − centro y `D = |f|`: `θ = acos(ρ/D)` en grados; 90 si `D² ≤ 1e-6`; y si `ρ/D ≥ 1` (el objetivo dentro), `θ = 0` y el destino inmediato pasa a ser `objetivo + (ρ/D)·f`, tal cual (no intermedio). `φ` es el ángulo polar de `f`.
4. El lado: con `r ≥ 2`, prueba el cuerpo (`FUN_00440270` con el punto, sin paso, y todas las fases del simulador) en `centro + ρ·(cos φ, −sin φ)` y en `centro − ρ·(cos φ, −sin φ)` (así, con el signo del seno cambiado: no son los puntos de los lados). Si solo vale el segundo, lado 1; si el segundo no vale, lado 0. Si valen los dos, o con `r < 2`, el lado recordado (el de la arista, `+0xd8`, o el del círculo, `+0xd0`) o, sin él, `cos φ·(y − cy) − sin φ·(x − cx) < 0` → lado 0, si no 1.
5. Lado 1: salida `φ + θ`; lado 0: `φ − θ` (`+0xcc`, lado en `+0xd0`). Estado 3, subestado 4.

**Ir a lo largo de una arista** (`FUN_00448d40(A, B, n, 1)`): A y B son los extremos que da el registro (`FUN_0043db30`, abajo: A el vértice posterior, B el anterior) y `n` la normal hacia fuera; `t = (n.y, −n.x)` va de A a B. Con `c = radioBicho + 2` y medidas a lo largo de `t` desde A: `s` del objetivo, `m` del bicho, `L` de B; `h = n·(objetivo − A)`.

- `h > c` (el objetivo, de este lado y lejos): nada.
- El objetivo frente a la arista (`0 ≤ s ≤ L`, `h < c`): el final es `s`, hacia B si `m < s` y hacia A si `s ≤ m` (cada uno solo si no va contra el lado recordado), y el destino inmediato es `A + s·t + c·n`, intermedio y mirando al objetivo al llegar (`FUN_00446ab0`). Con el objetivo detrás de una cara, el soldado va a ponerse frente a él y ahí **se rinde**.
- Si no: pasado el extremo más cercano, `L + c` hacia B o `−1,000001·c` hacia A (o `s`, si queda antes y el objetivo está a menos de `c` por detrás); el destino inmediato vuelve a ser el objetivo.
- `+0xb4 = 1`. La recta va a `c` de la arista desde A (hacia B, `+0xd8 = 1`) o desde B (hacia A, `+0xd8 = 0`, con el final como `L − final`), con su dirección (`+0xc8`, `+0xcc`) y el rumbo (`+0xd4`, el de `t`, o +180); si el final queda a menos de un radio de `m`, el rumbo es el ángulo del bicho.
- Si va contra el lado recordado, o `|final − m| < 2,5` (con `m` medida desde A también hacia A, como lo hace el juego), estado 0 y `MSGA_MOTOR_CRISIS` (`FUN_00446af0`); si no, estado 3, subestado 4.

**Conducir el rodeo** (`FUN_00448210`), a su velocidad (la mitad en agua; el giro no):

- Arista: `s` = la proyección del bicho sobre la recta; si pasa del final, vuelve al estado guardado (`+0xb8`, `+0xbc`: el 3 con subestado 1) o a 0 sin objetivo. El paso es al punto de la recta `s + velocidad`, y el giro, hasta el rumbo.
- Círculo: `a` = su ángulo polar; el siguiente, `a ∓ velocidad/ρ` (en grados; lado 1, restando). Si cruza la salida (antes de un lado, después del otro) y queda a menos de 90° de ella, vuelve al estado guardado. El paso es al punto de la circunferencia con el ángulo siguiente, mirando a lo largo (±90°).
- En los dos, el paso de ese tick se da aunque el rodeo acabe.

**Atascado** (método 30, `FUN_00448cf0`): rodeando (3, 4), vuelve a (3, 1); si no, `+0x94 = 1` y estado 0 (`DESTINOINALCANZABLE`).

`FUN_004474e0(estado, subestado)` guarda el estado anterior al entrar en rodeo desde uno que no lo es, pone la máscara de fases (`0xfb` solo por ruta) y, en el estado 0, borra `+0xf4` y el objetivo (`+0x9c`), con `DESTINOINALCANZABLE` si el destino era intermedio. Entrar más de 11 veces en el estado 1 lo hace rendirse (`FUN_004470d0`).

**El contacto círculo–polígono** (`FUN_0043db30`): recorre las aristas de la anterior a la siguiente, `e = siguiente − anterior`, `n = (e.y, −e.x)/|e|` (hacia fuera). Si el centro del círculo está a una distancia de la recta entre 0 y su radio y se proyecta dentro del tramo, es la arista: registro del polígono de tipo 4, con la siguiente en `[6],[7]`, la anterior en `[8],[9]` y `n`; el del círculo, tipo 5 con `−n`. Si no, el vértice más cercano, si está a menos del radio (tipo 3, normal del vértice al centro). Con el centro dentro y sin vértice a tiro, tipo 1.

### Un personaje contra un vehículo, un barril o un nido (observado)

Es la segunda pasada de la física ([abajo](#choque-entre-bichos-fase-0x10-observado)): el casco de un vehículo no está en el CHOQ, es el volumen de otro bicho. Para cualquier personaje, en este orden, si se tocan y ninguno es `FL_NOSOLIDO`:

1. **Corregir su velocidad** (respuesta 3 del parachoques: contra una prioridad de 2 o más, siempre). Círculo o vértice, órbita a los dos radios + 0,01 (vértice, su radio + 0,01); arista, deslizar a `radio + 0,1`; tipo 1 (dentro), velocidad cero.
2. **Avisar a su motor** (método 34). Solo el de los soldados con un `GOTO` directo y el otro parado: **rodea el casco** como un tronco, por la arista (`FUN_00448d40`) o el vértice (círculo de radio 0) que toca.
3. **El empujón** (`FUN_00435af0`, `FUN_00438c80`), esté parado o en marcha, y **también contra barriles y cepos**: si la prioridad del otro es mayor que la suya (método 27 del peatón, `FUN_00460ab0`).

**La prioridad** (`sim+0xc`, segundo argumento de `FUN_00436130` y `FUN_00436310`):

| Simulador | Prioridad | Quién |
| --- | --- | --- |
| `SimPeaton`, `SimSeguidor`, `SimEscalador`, `SimExplosion` | 1 (`0x461070`, `0x463320`, `0x45e090`, `0x45e2a0`) | los personajes |
| `SimAutoOrg` / `SimAuto` | 2 (`0x45c870` / `0x45c4e0`) | **los camiones** |
| `SimBalsa` | 2 (`0x45d820`) | **la balsa** |
| `SimObjeto` | 2 (`FUN_0044bc40`) | barril, bomba, cepo, señuelo, nido |
| `SimMisil` / `SimSub` / `SimLancha` | 2 / 3 / **4** (`0x45f470`, `0x463f90`, `0x45edc0`) | la lancha: 4 |
| sin simulador | 5 | |
| `SimTanque`, `SimPasivo`, `SimRail` | un parámetro del constructor, sin leer | no salen en la 1 ni en la 2 |

**Qué se hace con cada uno:**

| El otro | Volumen (`.VOLCOLISION`) | Parado | En marcha |
| --- | --- | --- | --- |
| Camión (`CAMION`, `CAMION_V`) | polígono (70, 30), (−90, 30), (−90, −30), (70, −30), altura 41, girado con él | se rodea y empuja | **solo empuja**: ni se rodea ni se le espera |
| Balsa desplegada (`ZODIAC`) | círculo de radio 30, altura 40 | se rodea (`ρ` = 42) y empuja | solo empuja |
| Lancha | polígono de 240 a −60 por ±40, altura 4 | igual | igual |
| Barril, cepo | círculo de radio 10 | se rodea y empuja | — |
| **Nido** (`NIDOMET`), su artillero, todas las casas del MIS de la 1 y la 2, bomba activa, señuelo | tienen, pero `.NOSOLIDO 1` | **se atraviesan**: solo se manda `MSGA_COLISION_DINAMICA` | — |
| Trípode (`METRBASE`) | no da `.LISTAS`: no está en la física | se atraviesa | — |
| Otro personaje (prioridad 1) | cilindro | ni rodeo ni empujón | igual |

Quién acepta el empujón lo dice su método 27. **El peatón exige una prioridad mayor** que la suya; los demás simuladores (`FUN_00435230`: `SimAutoOrg`, `SimLancha`, `SimObjeto`, `SimEscalador`) aceptan también **una igual**: un camión empuja un barril, y otro camión a él. Así, un personaje no mueve nunca el camión ni la lancha, **pero un comando sí empuja la balsa**: el de `SimBalsa` (`FUN_0045d6c0`) acepta además la prioridad 1 si el otro es un comando (tipo 2), salvo el que va a usarla (`FUN_0055ebe0`). Más, en [atropellos.md](atropellos.md#35-el-que-no-muere-observado).

**El empujón.** Es un desplazamiento que se suma al paso pedido del tick siguiente (`[sim+0x8c]+0x2c`, `+0x30`), junto al del motor. Con `v` el paso del otro en este tick (0 parado) y `r` el radio propio:

- círculo o vértice (`FUN_004381b0`): `R = r + r otro + 0,01` (`r otro` = 0 en un vértice), `c = centro + v`, `d = yo − c`. Si `|d| < R`, `out = d·(R/|d| − 1)`; si no, 0. Con `|d|² < 1e-4`, el cuerpo va a un punto al azar a 1 como mucho del centro en cada eje (uniforme en [−1, 1], `FUN_004363a0`);
- arista (`0x438381`): hasta `r + 0,01` de la recta de la arista movida `v`, sin cambiar la coordenada a lo largo: `out = (r + 0,01 − h)·n`, con `h` la distancia a la recta;
- tipo 1: como un círculo con el radio del polígono (94,87 en el camión, su vértice más lejano) y su centro;
- `out = 0` si va hacia el centro del otro (`(centro otro − yo)·out > 0`), y su largo es como mucho `|v| + 10`.

No se da si el otro es un personaje (bicho de tipo 1 o 2) cuyo método 22 responde distinto de 0.

**Quién rodea.** Depende de cómo va la orden, no de quién la da:

| Cómo va | Quién | Contra un casco parado |
| --- | --- | --- |
| `GOTO` directo (subestado 1) | todos los alemanes con `MotorAndante`: rutas de `acPatrulla` (sueltos y cabo), volver al sitio, `AcpAndar` recto (cabo y soldados) | rodeo del motor + empujón |
| Por ruta (subestados 2 y 3, `+0x74` = 1) | comandos (siempre) y alemanes con el buscador | el motor no hace nada: `MSGA_COLISION_DINAMICA` llega al seguidor, que lo trata como un CHOQ (búsqueda en rejilla), + empujón |

**En formación el rodeo no dura.** Con la referencia andando, el sitio cambia cada tick, y un `GOTO` a otro punto borra el rodeo (`+0xb4` = 0, subestado 1). El soldado resbala por el casco con la corrección y el empujón y replanea en cada contacto; solo rodea de verdad cuando su sitio se queda quieto. Un contacto con la proyección del sitio a menos de 2,5 de la suya es ya `MSGA_MOTOR_CRISIS` (abajo).

**El vehículo que toca a algo.** Su motor también tiene método 34: `FUN_00458a80` se rinde (destino = donde está) solo si el otro no tiene simulador (prioridad 5); el del camión (`FUN_00455b80`) además pierde la inercia si la prioridad del otro es 2 o más. Contra un personaje no hace nada. **Su parachoques** (método 6): el del camión (`0x45bcb0`) y el de la lancha (`0x45e830`) responden siempre 1, así que el contacto no les corrige el paso; el de la balsa (`0x45d7d0`) deja su paso en la mitad y responde 3. Ninguno responde 0: **el primero sólido que toca acaba sus contactos del tick**, y si es un personaje quieto le pide el paso de lado (método 22, [abajo](#choque-entre-bichos-fase-0x10-observado); [atropellos.md §3.2](atropellos.md#32-el-vehículo-aparta-al-que-está-quieto-observado)).

### Salidas de un atasco (observado)

**Cuándo falla el motor de los soldados:**

| Qué pasa | Mensaje |
| --- | --- |
| Arista: el final del bordeo queda a menos de 2,5, o va contra el lado recordado | **`MSGA_MOTOR_CRISIS`** (`FUN_00446af0`) |
| Llega a un destino intermedio (frente al objetivo, o rendido) y el giro es de menos de 4° | `DESTINOINALCANZABLE` |
| Igual, con giro de 4° o más | ninguno |
| Más de 16 ticks atascado (`FUN_00435d80`) sin rodear | `DESTINOINALCANZABLE`; rodeando, solo deja el rodeo. En los dos, la velocidad es 0 y lo que ya había pedido para el tick siguiente (el empujón) **cambia de signo** |
| Más de 11 entradas en el estado 1 | se rinde |
| Círculo que ya recuerda | se rinde sin dejar el rodeo: **si estaba rodeando, ninguno** |

El motor no busca camino ni espera. **La salida es de la acción que lo manda:**

**1. `AcpAndar` pasa al buscador** (tick `FUN_005419b0`, mensajes `FUN_00540ed0`). Es el que lleva a los soldados de una patrulla a su sitio (`MSGA_ANDAR_FOLLOW`) y a todos fuera de la ruta (`MSGA_ANDAR_IRA`). Sus modos (`+0x40`):

| Modo | Qué hace cada tick |
| --- | --- |
| 1 Ir a, recto | a menos de 10, llega; si no, `GOTO` y `SETVEL` (`FUN_005409b0`) |
| 2 Seguir, recto | `FUN_00540150` ([patrullas.md](patrullas.md)) |
| 3 Ir a, con el buscador | solo `SETVEL` a `2s`: anda el seguidor de ruta |
| 4 Seguir, con el buscador | igual, y **cada 64 ticks**, si la línea hasta su sitio está libre, pasa a 2 (`FUN_0053f960`) |
| 5 **Crisis** | `FUN_00540ba0` (abajo); el modo de antes queda en `+0x5c` |

`s` es la velocidad de la orden (`+0x2c`). «Línea libre» es `FUN_0053f1f0` → `FUN_005b3ab0` (SEC y CHOQ; **no ve los vehículos ni los barriles**).

- **`MSGA_ANDAR_IRA(punto, directo)`**: directo o con la línea libre, modo 1. Si no, el buscador: con camino, 3; **sin camino, también 1**, recto contra lo que haya. No hace nada si es el mismo punto y ya va en 3 (sin `directo`), o en crisis viniendo de 1.
- **`MSGA_ANDAR_FOLLOW`** (`FUN_0053fa50`), con cada orden del cabo: si la línea hasta el sitio está libre, modo 2. **Si no, el buscador hasta el sitio, modo 4**; si no lo encuentra, el buscador **hasta la propia referencia**; si tampoco, crisis (viniendo de 2) y `MSGA_ANDAR_BADFOLLOW`, que las patrullas no atienden. El sitio del modo 4 es el de ese momento, no se mueve: al llegar vuelve a decidir igual, con el sitio nuevo.
- **`MSGA_MOTOR_CRISIS`** en 1 o 2 (los rectos: `+0x54` = 1, que pone el cambio de modo, `0x53ee98`): **modo 5**. En 3 y 4 no hace nada: es cosa del seguidor. **`DESTINOINALCANZABLE` no lo atiende**: repite el `GOTO` en el tick siguiente.
- **`MSGA_BUSCADOR_CRISIS_POR_SABOTAJE_EN_SECTOR`** (el seguidor ha abandonado, `0x4e86e3`): en 3 o 4, modo 5; en 5, espera al siguiente intento.

**El modo 5**, con un contador (`+0x18`) que empieza en 0 y vuelve a 10:

1. En 0: si venía de seguir, recalcula el sitio. Si el buscador ya está andando, nada. Si no, `MSGA_BUSCADOR_IRA`:
   - **hay camino**: anda por él a `2s`. Al llegar (`MSGA_BUSCADOR_LLEGADA`, `FUN_005407d0`): viniendo de 1 o 2, vuelve a ese modo; de 3, ha llegado (`IRA_ALCANZADO`); de 4, decide otra vez cómo seguir, como con un `FOLLOW`;
   - no hay y la línea está libre: vuelve al modo de antes, recto;
   - ni lo uno ni lo otro: `MSGA_ANDAR_CRISIS`; el que seguía, si su sitio no ha cambiado, se queda mirando al rumbo de su sitio. **Lo reintenta 10 ticks después, sin límite.**
2. Entre medias, nada (si llega otra `MOTOR_CRISIS`, un intento recto de un tick).

**2. La ruta se invierte.** `MSGA_PATRULLA_INVERT_ROUTE` a `acPatrulla` (`FUN_00517cd0`, `0x51827d`): andando un tramo (estado 5) o en el punto (4), si no la ha invertido ya en este tramo (`+0x64`), cambia el sentido (`+0x3c`) y, andando, pasa al punto siguiente en ese sentido, o sea **el punto del que venía**. `+0x64` se borra al llegar a un punto (`0x517d6c`): **una inversión por tramo**; si tampoco puede volver, insiste sin fin. Lo mandan, con `MOTOR_CRISIS` **o** `DESTINOINALCANZABLE`:

- el cabo (`AcpSargento`): el mensaje, en cualquier estado, pone `+0x78` = 1 (`0x551464`), y el tick de marcha lo gasta **solo en el estado 2** (`0x54d033`). El final de cada tick del cabo (`FUN_00552740`) lo borra, sea cual sea el estado: lo que chocó en un conflicto no invierte después la ruta;
- el soldado suelto (`AcBap` y los suyos): `+0x170` = 1 (`0x4dd9ce`), gastado en el estado 4, en calma (`0x4debaf`), y borrado al final de cada tick (método 10, `FUN_004d9b90`).

**3. El soldado suelto que va a mirar algo** (`AcBuscador`, `FUN_004df890`): cualquiera de los tres fallos (`MOTOR_CRISIS`, `DESTINOINALCANZABLE`, `CRISIS_POR_SABOTAJE`) le da el camino por acabado, y pone además la bandera de fallo (`[1]`). Esa bandera solo la mira el estado 0x12 de `AcBap2` (`FUN_004e10a0`): vuelve a empezar 0x12, o sea otra ruta al mismo punto. Las otras máquinas la tratan como haber llegado.

**Cómo se entera la acción** (`FUN_004e85d0`): `AcBuscador` pregunta cada tick al seguidor; con la orden cumplida manda `MSGA_BUSCADOR_LLEGADA`, y acabada de otro modo, `CRISIS_POR_SABOTAJE_EN_SECTOR`. El radio que lleva `MSGA_BUSCADOR_IRA` (`+0x50`, `MSGA_ANDAR_SETRADIO`; por defecto, dos veces el del bicho) solo separa de las paredes los puntos de paso de la ruta (`FUN_0048b930`); no acerca ni aleja la meta.

**4. El cabo que espera** (`FUN_00549380`): solo a la primera fila, y 30 de cada 120 ticks ([patrullas.md](patrullas.md)). No espera a nadie más, ni busca al que se ha quedado atrás.

`MSGA_ESPERA_OBSTACULO` no es para los que van a pie: `acPatrulla` solo se para si va en un vehículo (`bicho+0x138`, `0x51833c`), y ningún motor la nombra. El contador del `GOTO` repetido (`+0xf4`) no lo lee nadie que se haya visto.

**Lo que esto da en los casos vistos** (las semillas son de la prueba al azar de SOL-04.1):

- **Objetivo detrás del camión aparcado.** El motor solo rodea si la proyección del objetivo cae fuera de la cara que toca. Si cae dentro, va a ponerse frente a él y al volver a tocar da `MOTOR_CRISIS`. **El original sale: con `AcpAndar`, por el buscador**; en su ruta, da media vuelta.
- **`BARRIL5` de la 1: el original también se atasca** (deducido de las reglas leídas; no visto en el juego). La pared está a 21,5 del centro del barril: quedan 11,5 y el soldado mide 20. Los dos puntos de prueba del círculo caben, porque no son los de los lados, así que elige el lado en que está, el de la pared. Rebota, vuelve a tocar el mismo círculo y se rinde sin dejar el rodeo: no hay ningún mensaje, y `AcpAndar` nunca se entera. El empujón no lo cambia. No hay que ponerle salida.
- **Otros dos atascos del original** (deducidos igual, y vistos en el port): [abajo](#los-atascos-que-quedan).
- **El soldado que no vuelve a su sitio** (20 y 157): en el port lo para una **pared del SEC**, porque va siempre recto. En las primeras órdenes de volver a formar la línea no está libre (seis seguidas en la 20, todas en la 157), así que en el original **va con el buscador** (modo 4) y no llega a ese punto.

### Choque entre bichos (fase `0x10`, observado)

`FUN_004406a0` tiene tres pasadas por la lista de bichos:

1. **Mover.** Cada bicho con simulador mueve con `FUN_00440430`, con los bits del simulador **menos `0x10`**. La posición se guarda en el momento, bicho a bicho. **Al moverse nadie mira a los demás bichos**: dos personajes pueden solaparse. Después, `FUN_0043eb40` actualiza al bicho en la rejilla dinámica del mapa, salvo los que tienen el bit `0x4000` de `+0x228`, que van a otra cola de 64.
2. **Contactos.** Con todos ya movidos, cada bicho **con simulador** (`bicho+0x208` → `+0x14`) llama a `FUN_00440270(1, posición, paso, simulador, bits & 0x10)`: **solo la fase `0x10`**, en la posición en que ha quedado. Los bits son los del método 4 del simulador; el de `SimPeaton` (`FUN_00460aa0`) da `0xff`, así que **un personaje mira sus contactos cada tick, se mueva o no**. `FUN_00440010` pide a la rejilla dinámica (`FUN_00583e70`) los bichos de un rectángulo alrededor y prueba cada uno con `FUN_0043f4a0`, saltándose a sí mismo y a los que tienen `+0x134 ≠ 0`. La comprobación `(flags & 0x4000) != 1` siempre es cierta, así que siempre se usa la rejilla.
3. **Cerrar el tick.** Método 10 del simulador (`FUN_00461c90`): el contador de atasco (`FUN_00435d80`) y limpieza.

**La lista de la física y su rejilla** (obs.):

- La lista es `[0x7b72f0]+0x218` (bit 2 de `bicho+0x38`): entra con `FUN_00619830`, en el primer hueco o al final, y sale con `FUN_00619940`, que deja un hueco. Al cargar, en el orden de `.ELEMENTOS`, y las patrullas al final.
- **Las pasadas van en el orden de la lista**, no en el de la rejilla: cada uno busca sus contactos cuando le toca, y de eso depende a quién arrastra un vehículo ([atropellos.md §3.3](atropellos.md#33-el-orden-de-la-lista-decide-observado)). La rejilla solo da el orden en que uno encuentra a los demás: por celdas de 256 (filas y columnas, `FUN_00583b70`) y, en cada una, el de la lista, que es como se llena.
- La rejilla `0x776fb8` se vacía al empezar el paso (`FUN_00583e10`) y la pasada 1 mete en ella a todos los de la lista, tengan simulador o no. La usan también la búsqueda local (`FUN_0043f300`) y la explosión ([explosiones.md §1.2](explosiones.md#12-la-explosión-obs)).
- El cargador de la misión (`FUN_005aa0f0`) lee `.LISTAS` y compara cada palabra con `lstrcmpiA` (sin distinguir mayúsculas): `EJEC` → `FUN_006195e0`, **`CHOC` → la de la física**, `SELE` → `FUN_00619710`, `VISI` → `FUN_00619980`, `TIP` → `FUN_00619760`. `.OCLU 1` también da `VISI`. Sin `.LISTAS`, a ninguna. (El editor de misiones escribe la misma clave, `FUN_004a5060`; `FUN_005690b0` hace lo mismo que el cargador pero nadie la llama.)
- En `MAPA0000` y `MAPA0001` dan `CHOC` los personajes, el camión, las casas del MIS (`acCasa`), la barrera, los barriles, las bombas y el cepo. La radio (`RADIOEXP`) y el depósito (`DEPOSITO`) no dan `.LISTAS`; `DEPO_SUB` la da vacía.
- Las casas y los árboles del VOL **no entran**: `FUN_00556d90` y `FUN_0056e9a0` solo los meten en la lista de nombres (`FUN_006199f0`) y en la de detectores de explosiones (`FUN_00619880`).
- **Quién busca contactos** (la pasada 2): solo los bichos con simulador cuyo método 4 da la fase `0x10`. `SimPeaton`, `SimObjeto`, `SimAutoOrg`, `SimLancha` y `SimBalsa` dan `0xff` (`0x435080` y `0x460aa0`). `SimObjeto` (vtable `0x6dfe34`, constructor `FUN_0045fc60`) lo crea el método 2 de `MotorObjeto` (`0x6de834`, `FUN_0044bc40`, puesto en `motor+0x14` por `FUN_0045a0a0`): lo tienen el barril, la bomba, el cepo y el señuelo. `SimBalsa`, el método 14 de `MotorBalsa`, sobre el agua.
- **El polvo de un tiro** entra en la lista (`FUN_00619830`) con un volumen de 5 × 5 y `FL_NOSOLIDO`, pero sin motor: no busca contactos, lo encuentran los que sí ([disparo.md §1.10](disparo.md#110-la-metralleta-del-comando-metralleta)). Su `MSGA_COLISION_DINAMICA` le hace mandar `MSGA_IMPACTO` al que lo toca.
- La dejan, entre otros: el que muere, cuando ya es cuerpo (`ClassAcMuerte`, estado 1, [muerte.md](muerte.md)); el que se camufla (`ClassAUCamuflarse`, [verbos.md](verbos.md)); el que sube a un vehículo (`FUN_005375c0`, [vehiculos.md](vehiculos.md)); lo que se destruye, cuando su fuego acaba (el método 4 de su receptor, `FUN_00501530` / `FUN_005018f0`, [explosiones.md §1.6](explosiones.md#16-lo-que-se-destruye-classacexplotabase-obs)); la bomba y el barril al estallar.

`FUN_0043f4a0` (un bicho contra otro):

- **El otro sin simulador** (o con el método 2 a −1): se usa su volumen, `bicho+0x50` (tipo, radio, alto), con un `ParachoquesNulo`. Así se tocan un personaje y un cepo, una bomba, un barril o una casa del MIS.
- **Filtro:** distancia en planta `≤ max(radios propios) + max(radios del otro) + 0,01`. Cada bicho tiene hasta dos volúmenes (el del parachoques y otro opcional).
- **Contacto:** `d² < (r propio + r otro)²`, `FUN_0043e170` forma contra forma y `FUN_0043c560` (línea tapada; el peatón no lleva esos bits).
- **`FUN_0043e170`** (el que pide el contacto primero; sus argumentos, el punto y el volumen de cada uno): las alturas se solapan si `z otro ≤ z + alto` y `z < z otro + alto otro`; después, una caja por ejes (`|dx| ≤ r₁ + r₂`, `|dy| < r₁ + r₂`) y, por los tipos de los dos volúmenes (1 caja, 2 cilindro, 4 polígono): dos cilindros, `d² < (r₁ + r₂)²`; cilindro y polígono, `FUN_0043db30`; dos polígonos, `FUN_0043ac60`; caja y cilindro, su propia prueba; caja y polígono, la caja como polígono de 4 puntos. Devuelve los dos contactos con su normal.
- **Aviso:** con el primer argumento a 1 (el de la segunda pasada), manda un mensaje al bicho y otro al otro, con el contacto y su normal. Es el `MSGA_COLISION_DINAMICA`.
- **Respuesta:** si ninguno de los dos tiene `FL_NOSOLIDO` (bit 1 de `+0x228`), pregunta al parachoques con su **método 6** (`ParachoquesPeaton`: `FUN_00460840`). Responde 3 (corregir el paso con `FUN_0043e9d0`, como con un tronco) y marca el bit `0x10` en `parachoques+0x28`, salvo en dos casos, en que responde 0: si `FUN_004365c0` dice que los dos van en el mismo objeto con el otro más abajo (mismos `+8` y `+0xc` menor: un vehículo y su ocupante, inferido; entre peatones, con grupo y rango 0, nunca), o si la prioridad del otro (`+4` del objeto del método 6 de su simulador) es 1 y `parachoques+0x20 ≠ 0` (el motor pidió moverse este tick: `sim+0xa4`, que copia el método 9). Con el bit `0x10` de `parachoques+0x24` también respondería 0, pero ese bit nunca se enciende en un peatón: las máscaras son `0xff` y `0xfb`, y `+0xbc` solo recibe bits `0xe`. La respuesta 2 invierte el paso (`FUN_004363f0`).
- **El otro se aparta** (método 22 de su simulador, `FUN_00461560`): en cuanto hay respuesta, antes de actuar según ella y responda lo que responda, `FUN_0043f4a0` llama al método 22 del simulador del otro con el contacto. Si el motor del otro no pidió moverse este tick (`sim+0xa4`), le pide un paso **de lado, de través al paso del que lo toca** (`v`, el `+0x24` del contacto): `t = (−vy, vx)`, multiplicado por `k = 1/(0,3·|v| + 1)` (`0x6dec48`). Si los dos centros (`+8` y `+0x14` del contacto, de `FUN_0043e170`) están a menos de 0,1, antes le suma ±0,1 a los dos ejes de `t` (−0,1 si el id del que lo toca, `bicho+4`, es menor; `|v|` es el de antes). Solo lo hace si lo que ya tiene pedido (`sim+0x68`, `+0x6c`) mide menos que `k`. El lado es el que se aleja de hacia dónde iba el otro: `t` se da la vuelta si va con `−(d·v)/(|d|² + dz²)·d` (`+0x18` del contacto; `d`, del que lo toca a él; el divisor es 1 si `|d|² ≤ 0,0001`). Así, el que está a un lado del camino del que pasa se aparta hacia ese lado.
- **Separarse de un peatón quieto** (método 21 del propio simulador, `FUN_00461910`): tras una respuesta distinta de 0, y con el primer argumento a 1. Primero `FUN_00435af0`, que avisa al motor (su método 34: `FUN_00446110` en el del comando, `FUN_0044a370` en `MotorAndante`) y, si el otro tiene más prioridad (método 27, `FUN_00460ab0`), lo empuja; entre peatones no hace nada. Después, si su motor no pidió moverse, su velocidad (ya corregida) mide menos de 0,1 (`|v|² < 0,01`) y el otro es de prioridad 1, se pide alejarse de él **7,5** (`0x6e0088`): `−7,5·d/|d|`, `d` del uno al otro; si `|dx| + |dy| < 0,01`, `d = (±0,1, ±0,1)` (−0,1 si su id es mayor que el del otro).
- Lo que piden los dos métodos va al paso pedido (`[sim+0x8c]+0x2c` = `sim+0x68`), que el método 14 ya vació en la primera pasada: el motor suma a ello su paso del tick siguiente y el método 15 completa la velocidad hacia los dos ([navegacion.md](navegacion.md#el-paso-del-simulador-observado)).
- `SimPeaton` tiene un solo parachoques: su constructor (`FUN_00461070`) crea un `ParachoquesPeaton` (vtable `0x6dff98`) sobre `bicho+0x50` y lo guarda en `sim+0x24` (`FUN_00434f80`), que es lo que devuelve el método 3; el método 2 (`sim+0x20`) da null. `FUN_00440010` solo prueba ese.
- La corrección cambia **la velocidad del simulador** (`sim+0x78`), no la posición, que ya está fijada. El método 10 la guarda como la última (`sim+0x90`, `FUN_004350a0`) y el método 15 del tick siguiente la mezcla con lo que pida el motor ([navegacion.md](navegacion.md#el-paso-del-simulador-observado)). Por eso los que se quedan uno encima de otro se separan, y el que anda aparta al que está quieto, que además se hace a un lado: al que anda no se le corrige contra otro peatón, porque responde 0 por `+0x20`. Una respuesta distinta de 0 termina los contactos de ese bicho (`FUN_00440010` devuelve 0).

**El seguidor de ruta** (`FUN_0048f250`) atiende `MSGA_COLISION_DINAMICA` solo si:

- tiene ruta: `[0x18] ≠ 0`, que pone a 1 `FUN_0048d1c0` al encontrarla;
- el otro bicho no es `FL_NOSOLIDO`;
- la prioridad del otro es mayor que 1. Es `+4` del objeto que devuelve el método 6 de **su simulador** (`0x435070`, el subobjeto `sim+8`), o sea `sim+0xc`; 5 si no tiene simulador. El constructor base (`FUN_00436130`) pone en `sim+0xc` un parámetro y deja a 0 el grupo (`+0x10`) y el rango (`+0x14`); `SimPeaton` le pasa **1** (`FUN_00436310`). **Así que un peatón nunca rodea a otro peatón: lo atraviesa.** Solo los bichos con otro simulador y prioridad mayor pueden provocar el rodeo;
- el otro está delante: con `d` = punto del seguidor − posición del bicho y `n` la normal del contacto, `d·n < 0` y `(d·n)² > 0,75·|d|²`, es decir, a menos de 30°.

Entonces lo trata **como un CHOQ** (`FUN_0048e940`): salta el punto o termina la orden si el otro está encima del punto al que va, y si no lanza la búsqueda local. La rejilla ya cuenta con los bichos de la zona como obstáculos (`FUN_0043f300`), filtrados por `FUN_0048a390`: se queda con los que no son `FL_NOSOLIDO` y no tienen simulador, o cuyo método 6 da null, o cuya prioridad (`FUN_00437410`) es mayor que 1. Los barriles y los cepos cuentan; los personajes, no.

## 3. Ir en línea recta de A a B (observado)

`FUN_005b2f30(comprobador, A, sectorA, B, &t)` responde si se puede andar en línea recta de A a B:

1. Recorre los sectores del SEC a lo largo del segmento (`FUN_005b2d50` da la arista por la que sale) y pregunta al comprobador si cada sector vecino vale. Si sale por una arista sin vecino o no transitable, no se puede.
2. **Siempre** consulta después el quadtree del CHOQ (`[0x7b72f0]+0x154`, `FUN_006206b0` con la caja del segmento, `FUN_0061f140`). Devuelve en `t` el primer impacto a lo largo del segmento. Si `t` es menor que el final del segmento, no se puede.

La usan:

| Quién | Dirección | Para qué |
| --- | --- | --- |
| `SeekToPoint` método 2 | `FUN_004880d0` | arista de una **búsqueda en rejilla**: pasa las dos celdas a coordenadas de mundo (`FUN_00489b20`), prueba el tramo **alargado un 8 %** (`B·1,08 − A·0,08`) y, si no se puede, marca la celda con `0xff` |
| `SeekBackToPath` método 2 | `FUN_00488c70` | igual, para volver a la ruta |
| Seguidor de ruta | `FUN_0048daa0` | desde "ir a" (`FUN_0041cf70` → `FUN_0048e790`) y `ClassAcBuscador`: si el siguiente punto no vale, prueba si se puede ir recto hasta un punto de la ruta; si no, **vuelve a buscar** (`FUN_0048d1c0`) y, si tampoco, abandona (`FUN_0048d750`) |
| `ClassAcpAndar` (alemanes) | `FUN_005b3ab0` | (sin mirar) |

### Búsqueda local en rejilla (observado)

Es como el original rodea lo que el A* sobre sectores no ve. `GridSeek` es la base abstracta, `GridSeekAroundObstacles` le añade una lista de obstáculos, y `SeekToPoint`, `SeekBackToPath` y `SeekToNextSec` aportan la prueba de meta (método 1) y la de arista (método 2).

**Cuándo se lanza.** El seguidor de ruta recibe mensajes en `FUN_0048f250` y llama a `FUN_0048e1b0` (a través de `0x48e890`, `0x48e8d0` y `0x48e940`) con:

- `MSGA_COLISION_DINAMICA_COSA`: **el bicho ha chocado con un elemento** (un CHOQ, por ejemplo);
- `MSGA_COLISION_DINAMICA`: ha chocado con otro bicho, solo si ese bicho no tiene el bit 1 de `+0x228`, su prioridad es mayor que 1 y está delante (a menos de 30° de la dirección al punto siguiente);
- `MSGA_MOTOR_DESTINOINALCANZABLE` y `MSGA_MOTOR_CRISIS`, que manda el motor.

**Al chocar con algo** (`FUN_0048e940`, solo si el seguidor está siguiendo una ruta):

- Si el obstáculo ocupa el punto al que va (prueba de formas con el bicho puesto en ese punto): si es el destino final, avisa a la acción (`FUN_0041cf10`) y da la orden por terminada o la abandona; si es un punto de la rejilla, lo salta.
- Si va por la ruta de sectores, lanza `FUN_0048e1b0`. Si no encuentra camino y ya está en el último tramo, abandona (`FUN_0048d750`).

**Qué busca** (`FUN_0048e1b0`):

- No lo intenta si el seguidor ha recibido menos de **20 mensajes** desde el último intento fallido (el contador `[2]` sube con cada mensaje, `FUN_0048f250`), ni si es contra el mismo obstáculo y el bicho está a menos de **8 unidades** de donde falló.
- Si el bicho ya está en el sector del destino: rejilla directa hasta el destino, sin los obstáculos que lo contienen (`FUN_00487ff0`).
- Si no, prueba primero a **volver a la ruta más adelante** (`SeekBackToPath`, `FUN_00488870`). Con el radio del obstáculo (20 si no tiene), elige hasta 16 de los sectores que quedan de ruta, a partir del que sigue al punto al que iba: los que tienen su **centro** a más de medio radio del obstáculo, y siempre el último. El centro (`sector+8`, `+0xc`) es la media de los vértices del sector (`FUN_006143c0`; la caja del sector va en `+0x54` a `+0x60`). La meta es cualquier celda cuyo centro caiga en uno de ellos a **5 unidades** o más de todas sus aristas (`FUN_00488810` → `FUN_00489e50`). Su prueba de arista (`FUN_00488c70`) es la de `SeekToPoint` sin el atajo de la meta. La rejilla (`FUN_00488720`) se centra **en el obstáculo**, con medio lado `2·radioObstáculo` (150 si no tiene forma) más una celda de 25 de borde: para un tronco de radio 5, ±35 unidades. Los obstáculos se reúnen en ese mismo cuadrado.
- Si eso falla, prueba con los siguientes puntos de la ruta, uno a uno. Al primero, si está a más de **250** unidades, apunta a **125** unidades en su dirección; los demás solo si están a menos de 250. Si la rejilla no llega a un punto, prueba el **punto medio** entre el bicho y ese punto.
- Si encuentra camino, el seguidor pasa a recorrer los centros de celda (estado `[0] = 1`, `[1] = 1`). Si no, apunta el tick, el obstáculo y la posición del fallo.

**La rejilla** (`FUN_004882c0` prepara, `FUN_00487dc0` sitúa, `FUN_00489430` busca, `FUN_0048a0c0` saca el camino):

| | Valor |
| --- | --- |
| Celda | **25** unidades (`0x6e263c`) |
| Zona | cuadrado centrado en el punto medio entre el bicho y la meta. Medio lado: **200** si están a menos de √200 ≈ 14 unidades; si no, **distancia + 100** |
| Rejilla | centrada en el punto de una red que pasa por la meta más cercano al punto medio; medio lado `25·⌈medioLado/25⌉` más una celda de borde (`FUN_00487dc0`). `FUN_00489b60` pone el origen una celda por debajo del borde y `⌊(x1 − x0 + 50)/25⌋ + 1` celdas por lado; de mundo a celda se trunca `(x − origen)/25` (`FUN_00489ae0`). Así **la meta cae en la esquina de su celda**, y el camino acaba en el centro de esa celda, a (+12,5, +12,5) de la meta |
| Obstáculos | **16 como mucho** (`FUN_0048a4d0` → `FUN_0043f410`): primero los otros bichos de la zona (`FUN_0043f300`, por la rejilla dinámica del mapa) y después los elementos del quadtree del CHOQ (`FUN_00439820`, sobre `DAT_00776fac`) |
| Celda libre (`FUN_00489f40`) | un círculo de radio `25 · 0,5 · 1,1 + 1` = **14,75** en el centro de la celda, de altura ilimitada, no toca ninguno de esos obstáculos |
| Arista (`SeekToPoint` método 2, `FUN_004880d0`) | entrar en la celda meta siempre vale; si no, la celda nueva tiene que estar libre (si no, se marca `0xff`) y el tramo recto entre los dos centros, **alargado un 8 %**, tiene que pasar `FUN_005b2f30` (SEC y CHOQ) |
| Meta (`SeekToPoint` método 1, `0x487fc0`) | la celda de la meta. Si la celda de la meta no está libre, no se busca. La celda de salida tiene que estar dentro de la rejilla (`FUN_00489be0`); no se mira si está libre |

**La búsqueda** (`FUN_00489430`) es una **onda en anchura** sobre un byte por celda: la de salida vale 1 y cada frente marca sus celdas nuevas con el número siguiente, hasta 255. De cada celda del frente se prueban primero los 4 vecinos rectos (arriba, abajo, izquierda, derecha) y luego las diagonales; una diagonal solo vale si está sin marcar y ninguna de las dos celdas rectas que la flanquean está bloqueada (`0xff`): no corta esquinas bloqueadas. Cada frente guarda hasta 64 celdas; si se llena, el siguiente recorre toda la rejilla buscando las del número que toca. La onda para en la primera celda que cumple la meta; si la meta es la salida, no hay camino.

**El camino** (`FUN_0048a0c0`) se reconstruye desde la meta bajando de número, con preferencia arriba, izquierda, abajo, derecha y después las diagonales. Son los centros de celda (`origen + (i + 0,5)·25`, `FUN_00489b20`) sin la de salida, acabando en la meta.

**Seguirlo y volver a la ruta** (`FUN_0048dfb0`, al recibir `MSGA_MOTOR_PUNTOALCANZADO`): con el camino de la rejilla, cada punto alcanzado pasa al siguiente centro de celda. Al acabarlo, el seguidor busca el sector en que está el bicho en la lista de sectores de la ruta (todos, también el último) y **sigue por el punto de la ruta que sale de él**, con los puntos que ya tenía (no recalcula el embudo). Si no lo encuentra, termina la orden (`FUN_0048d750`). Si no había lista de sectores, `FUN_0048d060` da la orden por terminada donde está el bicho: pone como destino su posición actual y reinicia el seguidor.

**Terminar la orden** (`FUN_0048d750`): avisa al motor y, si el bicho está a menos de **10** del destino, la da por cumplida; si no, la termina donde está (`FUN_0048d060`). En los dos casos se para.

**Los puntos de la ruta** (`FUN_0048c8b0`) son la salida, uno por portal y el destino. Los calcula un embudo con ángulos (`FUN_0048c0b0`): cada portal se estrecha por sus dos extremos con dos holguras de la propia ruta (`FUN_0048bd50`; si mide 1 o menos, se toma su mitad), y cada punto es una esquina del camino tensado o el corte de la recta tensada con el portal (`FUN_0048bec0`), **1 unidad dentro del sector siguiente** (le resta la normal interior de la arista, `[2]`, `[3]` de su registro). Detalle en [navegacion.md](navegacion.md#ruta).

Por la ruta de sectores, cada sector alcanzado (`MSGA_MOTOR_BUSCADORSECTORALCANZADO`, `FUN_0048df40`) avanza el índice (`[0x19]`) y el seguidor da al motor el punto siguiente en su tick (`FUN_0048daa0`); cuando se acaban, termina la orden (`FUN_0048d750`). El destino llega con `MSGA_MOTOR_PUNTOALCANZADO` y da la orden por cumplida (`FUN_0048dfb0`).

## 4. Disparos (observado)

`FUN_005d04d0`, la traza de los disparos, también consulta el quadtree (`FUN_0061f140` → `FUN_006206b0`): después de recorrer el SEC, busca el primer tronco a lo largo del segmento, en 3D. La llaman `ClassAUDisparar`, `ClassAcDisparar` (los soldados), `ClassAcTorreta`, `ClassAcCanon` y `ClassAcTanque`. **Los troncos paran las balas.**

En el port, `ObstacleField.segmentFirstHit(a, b)` ([obstacles.ts](../../src/sim/nav/obstacles.ts)): la primera fracción del segmento que pasa sobre la forma en planta (círculo, o polígono convexo con Cyrus–Beck) y, a la vez, entre su base y su tapa; los obstáculos dinámicos no cuentan. La usa `shotLine` ([disparo.md §2.1](disparo.md#2-lo-que-hace-el-port)).

## Lo que no hace

- El **A\*** sobre el grafo de sectores (`FUN_0048b2d0`) no mira el CHOQ. No está entre los que leen `mapa+0x154`, `DAT_00776fac` ni `FUN_005b2f30`.
- El CHOQ no se pinta: sus tiles repiten los del `MAPAxxxx.VOL`.

## MAPA0000

| | |
| --- | --- |
| Volúmenes | 34: 31 círculos de radio 5 (altura 120, 131 o 159) y 3 polígonos de 4 puntos (altura 125) |
| En sectores no transitables | 1 (en el bosque) |
| En la zona del comando | **9**: troncos en (883, 3615), (191, 3447), (513, 3713), (1381, 3704), (68, 3021), (776, 3389), (1170, 3573), (184, 2767) y el polígono de (286, 2986) |

Todos tienen `cz = 0` y alturas de 120 o más, así que con el comando (altura 40) siempre se solapan en altura.

Distancia mínima entre el centro del comando y el de un tronco: 10 + 5 = **15 unidades**.

## En el port

Código: [obstacles.ts](../../src/sim/nav/obstacles.ts) (formas, contacto y corrección del paso), [gridSeek.ts](../../src/sim/nav/gridSeek.ts) (búsqueda en rejilla), `traceSegment` en [navMesh.ts](../../src/sim/nav/navMesh.ts), [path.ts](../../src/sim/nav/path.ts) (puntos de la ruta) y [src/sim/world/walking/](../../src/sim/world/walking/) (paso, contactos, seguidor y motor de los soldados). Clona lo observado arriba:

1. **Datos:** `obstaclesFromVol` convierte el CHOQ en obstáculos `{ x, y, z, altura, círculo | polígono convexo }`. El personaje es un cilindro: `.VOLCOLISION` de su entidad, o radio 10 y altura 40. La ruta (A* y embudo) no los ve.
2. **Paso de cada tick** (`walkerStep` y `move`): el motor pide un paso hacia el punto siguiente y el simulador del peatón ([walker.ts](../../src/sim/walker.ts)) lo convierte en su velocidad, que se limita al radio del personaje y se prueba hasta 3 veces. Si el centro cruza una pared, se recorta donde la corta más 0,01 hacia dentro (fase 1). Si el cuerpo acaba contra una pared que frena (`walkerWall` en [navMesh.ts](../../src/sim/nav/navMesh.ts): la fase 4 de cualquier cuerpo, `bodyWallContact`, con el parachoques del peatón) y el parachoques responde (`answersWalls`: no a lo largo de una ruta ni, después, mientras la toque; `setPhaseMask`), se desliza a `radio + 0,1` o rodea la esquina a `radio + 0,01`. Si acaba tocando un obstáculo (centro a menos de los dos radios, o `polygonContact`, que es `FUN_0043db30`; alturas que se cruzan), se corrige: órbita alrededor de un círculo o un vértice, deslizamiento sobre una arista, paso a cero dentro de un polígono (fase 8). Sin intento válido, el personaje se queda quieto ese tick. Un paso corregido alcanza un punto si acaba a menos de 1 de él.
   - **Contactos** (`touchOthers`, la segunda pasada): con todos ya movidos, cada uno de la lista de la física con simulador, personaje o vehículo, contra los demás de ella: personajes, barriles y cepos tumbados y vehículos (`vehicleBodies` en [hulls.ts](../../src/sim/world/vehicles/hulls.ts): el casco girado del camión y de la lancha, y el círculo de la balsa desplegada). La lista es una sola, `World.physicsOrder` ([physicsList.ts](../../src/sim/world/physicsList.ts)): los ids en el orden de `.ELEMENTOS`, con los huecos de los que han salido. Un vehículo pide el paso de lado (`makeWay`) al primero sólido que toca, si es un peatón, y ahí acaba (`vehicleContacts`). Un personaje (`characterContacts`) avisa al seguidor, pide al otro peatón que se aparte (`makeWay`, método 22) y, si el parachoques responde 3, corrige su velocidad con la órbita (`pushOff`) desde donde estaba antes del paso y, contra un peatón, se pide separarse de él (`standOff`, método 21). Contra lo que tiene más prioridad (barril, cepo o vehículo, `bumpInto`), avisa a su motor si el otro no está en marcha (`gotoContact`) y recibe el empujón (`shove` en [walker.ts](../../src/sim/walker.ts)), sea comando o soldado, esté quieto o en marcha. Lo pedido (`WalkerSim.pushX`, `pushY`) se suma al paso del motor en el tick siguiente (`integrateWalker`).
   - **Atasco** (`closePhysics` → `countStall`): más de 16 ticks atascados (con no más de 4 libres entre medias) dejan la velocidad a cero, cambian de signo lo pedido para el tick siguiente y son `DESTINOINALCANZABLE`: búsqueda local sin obstáculo por la ruta, o fin de la orden.
3. **Seguidor** (`bumped`, `localSearch`, `backToRoute`): cada contacto es un mensaje al seguidor. Si el obstáculo ocupa el punto al que va, termina la orden (destino) o salta el punto (celda). Si no, lanza la búsqueda: en el sector del destino, `seekToPoint` hasta él; si no, `seekBackToPath` y luego los puntos siguientes de la ruta, con las mismas distancias, esperas y orden que el original. Al acabar las celdas retoma la ruta desde el sector en que esté, rehaciendo el embudo desde ahí; si ese sector no está en la ruta, termina la orden.
4. **El motor de los soldados** ([goRound.ts](../../src/sim/goRound.ts); `gotoOrder`, `seekGoto`, `gotoContact`, `gotoStalled`): la orden directa (`MSGO_MOTOR_GOTO`) es la de `MotorAndante`, con su objetivo, su destino inmediato y su rodeo (`Unit.goto`). Cada contacto con un tronco del CHOQ es su método 33, y cada contacto con un barril, un cepo tumbado o un vehículo parado, en la segunda pasada, su método 34: rodea el círculo (`planCircle`) o va a lo largo de la arista (`planEdge`) y conduce el rodeo (`driveRound`), como arriba. `World.arrivedAt` (lo que pregunta la patrulla) es el último punto que el motor dio por alcanzado.
5. **Rejilla** (`gridSeek.ts`): celda de 25, zona y alineación de `FUN_00487dc0` y `FUN_00489b60`, obstáculos de la zona (16 como mucho; los del CHOQ y, donde están en ese momento, los barriles, los cepos y los vehículos), celda libre a 14,75, aristas con el tramo alargado un 8 % (SEC y CHOQ a z = 0), onda con los mismos órdenes de vecinos, diagonales y límite de 64 por frente, y camino de vuelta igual.

**Lo que no es igual:**

| | Original | Port |
| --- | --- | --- |
| Orden de los contactos | recorrido del quadtree | por índice |
| Contador de mensajes | todos los mensajes del seguidor | contactos y puntos alcanzados |
| Fase `0x10`: quién entra y en qué orden | la lista de la física, con sus huecos; cada uno encuentra a los demás por la rejilla (`FUN_00583e70`) | la misma lista y los mismos huecos. **Nuestro**: las entradas y salidas de un tick se hacen juntas, justo antes de la pasada (primero las salidas), y cada uno encuentra a los demás en el orden de la lista, sin celdas. No están los `FL_NOSOLIDO` (bombas, señuelo, nidos, casas), que también ocupan sitio, ni la barrera de la 2 (polígono sólido con `CHOC`), que aún no es un objeto del port. **Inferido**: el que empieza dentro de un vehículo deja su hueco |
| Prioridad del otro bicho en `MSGA_COLISION_DINAMICA` | `sim+0xc`: 1 en los peatones (`SimPeaton`), [la tabla](#un-personaje-contra-un-vehículo-un-barril-o-un-nido-observado) en lo demás | igual: `Unit.priority`, 1 en todos los personajes; 2 en barriles, cepos, camión y balsa; 4 en la lancha |
| Desempate de los métodos 21 y 22 en el mismo sitio | el id del bicho (`bicho+4`, su sitio en el registro de objetos) | **nuestro**: el orden de las unidades |
| Métodos 21 y 22 con quien no es un peatón andando este tick (el escalador, el que va en un vehículo) | con su paso y su simulador | no se llaman |
| Un vehículo que toca a algo | el paso de lado al personaje; su parachoques y su método 34 (la balsa pierde la mitad del paso); atropella | busca sus contactos y pide el paso de lado. Atropella a los personajes ([atropellos.md](atropellos.md#71-cómo-está)). Su paso no cambia y a los objetos no los atropella: VEH-01.3 |
| Empujar la balsa (un comando) y entre vehículos y objetos (prioridad igual) | sí | **falta**: no se mueven; tampoco se miran los contactos entre dos vehículos |
| El casco de un camión reventado | sin leer si sigue en la física | **nuestro**: sigue siendo sólido, parado |
| Dónde cabe el cuerpo, para elegir el lado del círculo | `FUN_00440270` con el punto, sin paso y con todas las fases | **inferido**: un sector por el que se anda, sin pared que lo frene, sin tronco del CHOQ ni barril, cepo o vehículo (no los peatones) |
| Mensajes del motor de los soldados | `PUNTOALCANZADO`, `DESTINOINALCANZABLE`, `CRISIS` | **nuestro**: se guarda el último punto alcanzado (`GotoMotor.reached`) y los dos fallos son una llamada (`motorFailed`), al cerebro del suelto y a `Behaviour.motorFailed` |
| Mensajes de `AcpAndar` al cabo (`IRA_ALCANZADO`, `ANDAR_CRISIS`, `FARGOTO`) | en el momento | **nuestro**: quedan en `WalkMemory.news` y el cabo los lee en su tick, el mismo; la orden que da entonces llega al motor en el siguiente |
| `MSGA_ANDAR_STOP` | el motor se para en el tick siguiente de `AcpAndar` | **nuestro**: en el momento |
| Bichos que no chocan (`FUN_004365c0`, `FL_NOSOLIDO`) | mismo grupo (`sim+0x10`) y rango (`sim+0x14`) menor; en los peatones los dos valen 0 | no se usa |
| Cintas transportadoras en la fase 4 | excepciones del parachoques y empuje de 8 (`FUN_00460de0`, `FUN_00461790`) | no hay cintas |
| Lista de sectores tocados del motor | `FUN_00440ff0`, sin uso conocido | no se guarda |
| Bordeo de una pared por el motor del comando | `FUN_00445f20` → `FUN_00444200`, solo sin ruta (`+0xa4 = 0`) | no hay: el comando solo se mueve por ruta |
| `MSGA_COLISION_MURO` | lo manda el bicho; "ir a" lo ignora, lo usan el lanzallamas y el misil | no se manda |
| Arista con bit `0x100` tocada | `FUN_005f0d80`, sin leer | nada |
| Cola de sectores de la fase 4 | 1023 como mucho | sin límite |
| Segundo volumen del parachoques (`ctx[8…10]`) | se prueba igual que el primero | solo el cilindro del personaje |
| Rodeo del motor al rendirse en estado de bordeo | vuelve al estado anterior (`FUN_004441a0`; `FUN_00448cf0` en el de los soldados) | el de los soldados, igual (`gotoStalled`); el del comando no rodea |
| Empuje hacia la arista buena (`SimPeaton` método 17, `FUN_00461de0`) | si el paso va a cruzar a un sector que no es el del punto (`sim+0xe8`, `FUN_004609f0`), suma al paso un empuje hacia la mitad de la arista que lleva a él | no hay |
| Motor en modo "rodear" | solo en movimientos directos (subestado 1) | el de los soldados, igual; el del comando no: siempre va por ruta |

**Medido antes** de clonar el simulador del peatón y la máscara de fases, cuando los puntos se apartaban de las paredes con un ajuste propio (`fitBody`, ya quitado); hay que repetirlo. **Con MAPA0000** (300 toques al azar sobre la zona del comando, desde su posición del MIS, con troncos y paredes): 148 caen donde no hay ruta y el comando no se mueve. De los 125 destinos exactos en suelo abierto, 119 llegan, 3 acaban a menos de 20 y 3 lejos; de los 27 pegados a una pared o corregidos, todos acaban junto a ella, salvo uno. Ninguno se queda congelado. Los 4 que acaban lejos empiezan con un choque con un tronco: o la rejilla acaba en un sector que no está en la ruta y la orden termina (`FUN_0048dfb0`), o la rejilla tiene más de 8 celdas y el seguro del seguidor la termina (`[5]`). Las dos cosas son lo que dice el código; no se han comprobado en el juego.

### Las salidas de un atasco, en el port

- **El motor dice cómo ha fallado.** `motorFailed(u, 'crisis' | 'unreachable')` ([motor.ts](../../src/sim/world/walking/motor.ts)), desde `gotoContact` (`planEdge` da `'stop'`), `gotoStalled`, `seekGoto` (llegar a un destino intermedio con menos de 4° de giro) y, por la ruta, `unreachable` ([route.ts](../../src/sim/world/walking/route.ts)).
- **La ruta se invierte.** `RouteMemory.inverted` y `invert()` en [patrol.ts](../../src/sim/patrol.ts): una vez por tramo. El cabo la pide en el estado 2 con `CorporalMemory.blocked`, que se borra al final de cada tick suyo; el suelto, en calma, con `SoldierBrain.blocked`.
- **`AcpAndar`** es [walkOrder.ts](../../src/sim/walkOrder.ts), puro: los cinco modos (`WALK_MODE`), las órdenes (`walkGo`, `walkFollow`, `walkStop`, `walkPause`), la crisis y las noticias al cabo (`takeNews`). Su memoria, `WalkMemory`, está en la del cabo y en la de cada soldado (`walk`). Lo que pide al mundo es `WalkHost` ([walkHost.ts](../../src/sim/world/soldiers/walkHost.ts)): la línea libre (SEC y CHOQ), la ruta y su longitud, y el motor.
- **El soldado suelto** que va a mirar algo da el camino por acabado con cualquiera de los tres fallos, y desde 0x12 vuelve a pedirlo.

### Los atascos que quedan

Con las reglas leídas, el original se atasca también en el 1 y en el 3 (deducido; no visto en el juego). El 2, con comandos dentro del camión, es **nuestro**, hasta SOL-04.7. Ninguno tiene una salida inventada.

1. **`BARRIL5`** de la 0000 ([arriba](#salidas-de-un-atasco-observado)): alrededor de (533, 242).
2. **El último sitio donde el cabo solo vio a un comando está bajo el camión o pegado a él.** Pasa cuando el comando se subió al camión o este acabó aparcado encima. En `0x11` el blanco se olvida solo al llegar, y `ANDAR_CRISIS` no hace nada. `AcpAndar` encuentra una ruta (el A\* no ve el camión), el seguidor toca el casco, y su rejilla no arranca porque la celda de la meta no está libre: hace falta que su centro quede a más de 14,75 del casco (`FUN_00489f40`, en `FUN_00487dc0`). La orden acaba, vuelve la crisis y 10 ticks después lo intenta otra vez, sin fin, hasta que alguien se deje ver o el camión se vaya. Al soldado que va a por el blanco (modo 6) le puede pasar igual: también lo da por perdido solo al llegar, o con `ANDAR_CRISIS`; no se ha visto en la prueba.
   - **Con el camión neutral** (nadie ha subido), al original le pasa igual (deducido).
   - **Con un comando dentro, no** (observado): la patrulla ve los vehículos enemigos. El camión de la 0000 es `NEUTRAL` y al cargar lleva `FL_VIS_OBJETO` (`0x5ab5b5`), que la máscara de los soldados deja ver; con un comando dentro es del bando 2, y el vigía manda `MSGA_VEHICENEMIGO_VISTO` (`0x53c3a3`–`0x53c458`). El cabo (`FUN_005511a0`, `0x551dea`) y el soldado (`0x544be7`) lo hacen blanco de modo 4, que se ataca sin aviso (`0x54f297`). El cabo solo va a por el más cercano entre los que ve en modo 3 o 4 y los perdidos en modo 3 (`FUN_005506d0`), y si lo ve él, se para y dispara (`FUN_0054ba70`). En el port, los blancos de modo 4 son de SOL-04.7.
3. **Entre un tronco y una pared a menos de 20 de él**, en línea recta. Para elegir el lado, el motor prueba si el cuerpo cabe en `centro ± ρ·(cos φ, −sin φ)`, que no son los puntos de los lados ([arriba](#el-motor-de-los-soldados-rodea-lo-que-toca-motorandante-observado)), así que puede mandarlo por el hueco estrecho. Ahí toca otra vez el mismo tronco, se rinde (`DESTINOINALCANZABLE`, que `AcpAndar` no atiende) y vuelve a empezar. Visto en la 0000 con el tronco de (1400, 3053) y la pared (1366,7, 3061,3)–(1395,4, 3028,1): se queda en (1400,3, 3037,8).

### El plan de VEH-08

Cuatro partes, **hechas**: la 1 y la 2 en VEH-08.1; la 3 y la 4 en VEH-08.2. Los nombres del código, [arriba](#las-salidas-de-un-atasco-en-el-port).

1. **El casco en la segunda pasada** (`contacts.ts`). `touchOthers` recorre también los vehículos de la física, tras los barriles: camión y lancha (`hullOf`) y balsa desplegada (círculo de radio 30). El primer contacto respondido acaba los del personaje. Hace falta el contacto círculo–polígono de `FUN_0043db30` tal cual (con el tipo 1, que `polygonContact` da hoy como arista), y sirve también para el CHOQ. Después: `followerContact` con prioridad 2, corregir (`orbit` o `slide`), `gotoContact` si no está en marcha y el empujón. En `NO_SIMULATOR_PRIORITY`, 2 en lugar de 5 (no cambia nada).
   - Los cascos dejan de ser obstáculos de la fase 8 (`w.obstacles`) para los que andan, pero **siguen en la rejilla del seguidor**, como en el original (`FUN_0043f300`).
2. **El empujón** (`walker.ts`, junto a `standOff`): función pura que suma a `pushX`, `pushY`. Contra todo lo de prioridad mayor, para comandos y alemanes, también barriles y cepos. Con su cambio de signo en `countStall`.
3. **Los fallos del motor.** `GotoMotor` guarda el del tick: `failed: null | 'crisis' | 'unreachable'`. `planEdge` ya devuelve `'stop'` en la crisis.
   - `patrol.ts`: `invert()` y un campo `inverted` en la memoria de la ruta. Lo llaman `squad.ts` (estado 2) y `brain.ts` (estado 4).
   - `CorporalMemory`: `blocked` (`+0x78`).
4. **`AcpAndar`**, un módulo nuevo (`src/sim/walkOrder.ts`) para el cabo y los soldados, con su memoria: `mode` (1 a 5), `before` (`+0x5c`), `direct` (`+0x54`), `searching` (`+0x58`), `wait` (`+0x18`), `checks` (`+0x3c`) y el punto. Sustituye al `goal` de `squadBrain.ts`, a `host.walk` y al `moveTo` directo de `squad.ts`.

Campos nuevos que guardar: los de 3 y 4; los cascos y el empujón no añaden ninguno. Hay que subir `SAVE_VERSION`.

### Ejemplos para los tests

Los cálculos salen de las fórmulas de arriba. Los recorridos, de un prototipo de las partes 1 y 2 sobre el port (sin 3 ni 4), así que los ticks son orientativos.

El **camión de `MAPA0000`**, en su sitio (1140, 3005), a 220°: vértices (1105,661, 2937,024), (1228,228, 3039,870), (1189,660, 3085,832) y (1067,093, 2982,986). Soldado de radio 10, a 2,5.

1. **Detrás de la cara: crisis.** De (1040, 2925) a (1287, 3140), línea libre. Toca la cara trasera en (1077,24, 2957,42): A = (1105,661, 2937,024), B = (1067,093, 2982,986), `n` = (−0,766, −0,643), `L` = 60, `c` = 12. Entonces `s` = 38,9 y `m` = 33,9: bordea hacia B, con destino intermedio (1071,47, 2959,09). Empujón: `h` = 8,66, `out` = (−1,034, −0,867). Vuelve a tocar en (1073,93, 2959,45): `m` = 37,6, `|s − m|` = 1,3 < 2,5 → **`MSGA_MOTOR_CRISIS`** (en el prototipo, 9 ticks después). Con `AcpAndar`, de ahí al buscador, y llega.
2. **Fuera de la cara: rodeo.** De (1085, 2880) a (1200, 3110), línea libre: toca el vértice (1105,661, 2937,024) (círculo de radio 0, `ρ` = 12) en (1109,3, 2928,6), luego la cara larga en (1118,65, 2935,74), y llega sin crisis (126 ticks). También, de (1100, 2900) a (1287, 3140) y a (1180, 3110), y de (1200, 3110) a (1085, 2880).
3. **El empujón de un barril:** en (500,9, 245) contra `BARRIL5` (517, 255): `|d|` = 18,95, `R` = 20,01, `out` = (−0,90, −0,56).
4. **`BARRIL5`: atasco del original.** De (470, 260) a (626, 217), línea libre: se queda alrededor de (497, 244), con y sin empujón. De (626, 217) a (470, 235), alrededor de (532,6, 242,4), pero esa línea no está libre y `AcpAndar` iría con el buscador.
5. **Volver a formar con pared por medio** (modo 4). Líneas tapadas por el SEC: (1428,3, 2881,5) → (1380,7, 3090), del soldado de `pat_cond0`, que hoy se para en (1400,1, 3038); y (956,1, 476,8) → (432,8, 638), de `PATR_NORTE`, que se para en (780,9, 503,3). Con `AcpAndar`, los dos vuelven a su sitio detrás del cabo, que sigue andando. El primero, con el sitio **quieto** en (1380,7, 3090), no: a los 64 ticks la línea ya está libre, sigue recto y cae en el hueco del tronco ([los atascos que quedan](#los-atascos-que-quedan), 3).
6. **La ruta se invierte.** Con el camión aparcado en (1005, 3031) y la cara (966,3, 3096,3)–(1095,6, 3002) delante, `pat_cond0` va hacia (862, 2938), toca en (978,3, 3098,3) y se rinde frente a él, en (980,7, 3100,7). Vuelve hacia el otro punto de su ruta.

Con el prototipo, de las 6 semillas del camión, 4 acaban bien (73, 119, 143 y 145). Las otras dos son los ejemplos 1 (134: le falta la crisis de `AcpAndar`) y 6 (88: la inversión). Las dos de `BARRIL5` (25 y 130) se atascan igual.

**En el port:** los seis ejemplos son tests (`missionHulls.spec.ts`, `walker.spec.ts`; las reglas de `AcpAndar`, en `walkOrder.spec.ts`). De las semillas, vuelven a su ruta 73, 88, 119, 134 y 145, y los soldados de 20 y 157, a su sitio. **La 143 no**: el cabo va solo a donde vio al comando antes de que subiera al camión, (1060, 2991,4), a 11 del vértice (1067,1, 2983) del casco. Es el atasco 2 de los que quedan, con el camión del bando 2 y el comando dentro, a 80,2 del cabo: en el original le dispararía si lo ve (sin comprobar que su cono llegue). El prototipo la pasaba porque el comando había quedado en otro sitio.

De las 220 semillas de la prueba (la patrulla y un rato de comandos al azar, y 4000 ticks después), siguen atascadas 25, 53, 130, 133 y 205 (`BARRIL5`; en la 25, un soldado que va a por su blanco), 143 y 167 (el sitio bajo el camión; las dos con comandos dentro, pendientes de SOL-04.7. En la 167 el camión está a 40–48 y de frente, y el cabo se queda en el modo 1, recto, no en la crisis) y 150 (el tronco y la pared). La 78, la 114 y la 220 no son atascos: siguen disparando a los comandos, a los que la prueba hace inmortales y deja a la vista.

La capa de depuración "Obstáculos CHOQ" los pinta, y "Ruta y sectores del comando" enseña el camino de la rejilla mientras se recorre.

## Abierto

- `FUN_00440270` con un punto y sin paso (el lado del rodeo de un círculo de los soldados). Leído: la fase 1 (`FUN_00439030`) recorre los sectores **desde el bicho hasta el punto**; la 2 (`FUN_00439350`) lo rechaza si queda más de 0,01 por debajo del suelo y el parachoques responde; la 4 y la `0x10` prueban en el punto. En el final de la 1, ante una arista que no puede cruzar, lo rechaza (`0x4391dc`). En el port falta mirar ese recorrido, las alturas y a los peatones; no cambia ni la semilla 150 ni el ejemplo 5 (probado).
- **En el juego:** que un soldado con el camión en medio de su ruta da media vuelta, que `BARRIL5` atasca a `PATR_NORTE` y que un cabo solo no se va del camión vacío que ha tapado a su blanco.
- La marca `+0x10` del seguidor en el punto final (`0x48e3a5`, `0x48e51f`): el port la da siempre por activa; no se ha mirado si el original la apaga alguna vez.
- El orden entre el contacto (la física) y el borrado de `AcBap+0x170` y de `AcpSargento+0x78`, al final de su tick: si la marca dura hasta el tick siguiente (en el port, sí).
- La prioridad de `SimTanque`, `SimPasivo` y `SimRail`, y qué hace un vehículo que toca a otro, tras la respuesta de su parachoques ([arriba](#un-personaje-contra-un-vehículo-un-barril-o-un-nido-observado)).
- Para qué usa el motor la lista de sectores tocados (`FUN_00440ff0`) y qué hace `FUN_005f0d80` con las aristas de bit `0x100`.
- **En el juego:** cuánto apartan los soldados de una patrulla a su cabo al reunirse. La creación los pone delante de él y su sitio de salida está detrás, cruzados ([patrullas.md](patrullas.md)): pasan por donde está. El cabo, parado, corrige su velocidad contra ellos y se hace a un lado (método 22); aquí acaba a unas 40 de su sitio en `PATR_BUNKER` (`MAPA0001`) y en `PATR_NORTE` (`MAPA0000`), y en 3000 ticks nadie se atasca.
- **En el juego:** si una rejilla larga (9 celdas o más, tras chocar con un tronco) termina la orden, y si el comando rebota cuando su punto queda justo tras la esquina de una pared.
- El significado del resto de estados y subestados del motor (se han leído el 0, el 2 y el 3 con subestados 1, 2, 4 y 5).
- `ParachoquesPeaton` `+0x10` = 20 y `+0x14` = 15 (por defecto, los mismos valores que el desnivel del `SimPeaton`): no se ha visto dónde se usan.
- Los otros dos consumidores del quadtree: `FUN_005b6620` → `FUN_006201c0` (sin llamadores directos) y `FUN_004367d0` (solo lo publica).
- Comprobar en el juego que una orden se termina lejos del destino cuando la rejilla acaba fuera de la ruta.
