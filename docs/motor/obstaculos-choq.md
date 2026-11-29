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
   - pide al simulador el desplazamiento del tick (método `+0x40`) y prueba la posición nueva con `FUN_00440270`; hasta 3 intentos;
   - si ninguno vale, se queda donde está y se lo dice al simulador (método `+0x30`).
3. Después, otra pasada con solo las colisiones entre bichos (bit `0x10`).

`FUN_00440270(…, flags)` valida un paso por fases. Los bits los da el simulador (método 4): `SimPeaton` devuelve `0xff`, y la física del tick usa `0xff & ~0x10`.

| Bit | Función | Qué comprueba |
| --- | --- | --- |
| 1 | `FUN_00439030` | (sin mirar) |
| 2 | `FUN_00439350` | (sin mirar) |
| 4 | `FUN_0043d3d0` | sectores (con el grafo SEC) |
| **8** | **`FUN_0043ec10`** | **elementos del quadtree del CHOQ** |
| `0x10` | `FUN_00440010` | otros bichos (`FUN_0043f4a0`) |

### Choque con un CHOQ (`FUN_0043ec10`)

Recorre el quadtree recursivamente. Para cada elemento:

1. **Filtro:** distancia en planta del elemento a la posición nueva `≤ radioElemento + radioBicho + 0,01`.
2. **Contacto exacto** con `FUN_0043e170` (forma contra forma, con la altura). Devuelve el tipo de contacto, el punto y la normal: tipo 5 = círculo (punto = centro, con su radio), 2 = lado del cuadrado, 3 y 4 en los casos de polígono.
3. `FUN_0043c560` mira si la línea entre los dos está tapada por el SEC (bit `0x100`) o por otro CHOQ (bit `0x200`). El peatón no lleva esos bits: para él nunca está tapada.
4. **Respuesta:** el parachoques del bicho (método 5; `ParachoquesPeaton` en `0x4607e0`) avisa al bicho (su método 20) y devuelve:
   - **3** (lo normal en el peatón): `FUN_0043e9d0` corrige el paso con el contacto. Que sea un **deslizamiento** a lo largo del obstáculo es inferido.
   - 2: `FUN_004356b0` (parar, inferido).
   - 0 si el bit 8 de `parachoques+0x24` está activo: no choca.

### El motor rodea el obstáculo (observado / inferido)

`MotorAliado` método 33 (`FUN_00446060`) recibe un contacto con el mismo formato que el de `FUN_0043e170` (tipo en `[0]`, normal en `[4],[5]`, punto en `[6],[7]`, radio en `[8]`):

- tipo 5 (círculo) → `FUN_00444790(cx, cy, r)`; tipo 3 → `FUN_00444790(x, y, 0)`;
- tipo 4 (arista) → `FUN_00444200`.

`FUN_00444790` calcula los dos lados por los que rodearlo, prueba cada uno con `FUN_00440270` y se queda con uno: guarda el lado en `motor+0xf8` y el ángulo de desvío en `motor+0xf4`. `MotorAndante`, `MotorPablo` y `MotorPerro` tienen el mismo par de métodos (33 y 34). Que el método 20 del bicho sea el que pasa el contacto al motor es inferido: no se ha seguido esa llamada.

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

Inferido: las clases `GridSeek` y `GridSeekAroundObstacles` hacen una búsqueda local en una rejilla de celdas, cuyas aristas valen solo si el tramo recto no cruza un CHOQ ni sale del SEC. Es como el original rodea los troncos que el A* sobre sectores no ve. No se ha medido el tamaño de celda.

## 4. Disparos (observado)

`FUN_005d04d0` también consulta el quadtree (`FUN_006206b0`). La llaman `ClassAUDisparar`, `ClassAcTorreta`, `ClassAcCanon` y `ClassAcTanque`. Inferido: los troncos paran las balas.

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

Código: [obstacles.ts](../../src/sim/nav/obstacles.ts), `segmentWalkable` en [navMesh.ts](../../src/sim/nav/navMesh.ts), [path.ts](../../src/sim/nav/path.ts) y [world.ts](../../src/sim/world.ts). Las mismas tres capas que el original, con algoritmos propios:

1. **Datos:** `obstaclesFromVol` convierte el CHOQ en obstáculos `{ x, y, z, altura, círculo | polígono convexo }`. El personaje es un cilindro: `.VOLCOLISION` de su entidad, o radio 10 y altura 40 (`UNIT_RADIUS`, `UNIT_HEIGHT`). Un obstáculo solo cuenta si su altura se cruza con la del personaje de pie en el suelo que hay bajo él. `ObstacleField` los indexa en una rejilla de 64 unidades.
2. **Ruta:** después del A* y del embudo, `avoid` comprueba cada tramo con la prueba de línea recta (`blocking`: el tramo pasa a menos del radio del personaje de un obstáculo). Si un tramo está bloqueado, lo sustituye por el camino más corto entre los vértices de octógonos dibujados alrededor de los obstáculos cercanos (radio del obstáculo + radio del personaje + 1, circunscrito). Cada tramo del rodeo se valida con `blocking` y con `segmentWalkable`: las dos mitades de `FUN_005b2f30`. Si no hay rodeo, el tramo se deja como estaba y lo resuelve la colisión. Un destino o una esquina dentro de un obstáculo se mueve justo fuera de él. Es el papel de la rejilla local del original (`GridSeek`), cuyo tamaño de celda no se conoce.
3. **Colisión en cada tick:** `pushOut` saca al personaje de los obstáculos por el camino más corto, y así lo desliza a lo largo de ellos (respuesta 3 de `ParachoquesPeaton`). Si eso lo dejara fuera del suelo transitable, se queda donde estaba. Si pasa `STUCK_TICKS` (10) ticks sin avanzar ni un cuarto de su paso, vuelve a buscar la ruta una vez; si vuelve a atascarse antes de llegar a la siguiente esquina, se para. Eso es nuestro: el original vuelve a buscar cuando el siguiente punto no se alcanza en línea recta (`FUN_0048daa0`) y su motor elige un lado para rodear (`FUN_00444790`).

En MAPA0000, de las 6006 rutas entre centros de sectores de la zona del comando, 939 cruzaban un obstáculo sin esto, y con esto ninguna. Una ruta tarda 0,3 ms de media.

La capa de depuración "Obstáculos CHOQ" los pinta, y "Ruta y sectores del comando" enseña los rodeos.

## Abierto

- Qué hacen exactamente `FUN_0043e9d0` (respuesta 3) y `FUN_004356b0` (respuesta 2).
- El tamaño de celda de `GridSeek` / `GridSeekAroundObstacles` y quién los crea.
- Las fases 1 y 2 de `FUN_00440270` (`FUN_00439030`, `FUN_00439350`).
- `ParachoquesPeaton` `+0x10` = 20 y `+0x14` = 15 (por defecto, los mismos valores que el desnivel del `SimPeaton`): no se ha visto dónde se usan.
- Los otros dos consumidores del quadtree: `FUN_005b6620` → `FUN_006201c0` (sin llamadores directos) y `FUN_004367d0` (solo lo publica).
