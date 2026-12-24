# Navegación sobre el SEC

Código: [src/sim/nav/](../../src/sim/nav/). Clona la búsqueda de ruta del original (`FUN_0048d1c0`), leída en el ejecutable. Direcciones en [ejecutable.md](../formatos/ejecutable.md); los obstáculos CHOQ, en [obstaculos-choq.md](obstaculos-choq.md).

## Reglas de paso

Un personaje que no bucea **pisa** un sector si no tiene el flag 4 y su tipo no es 3 (agua profunda) (`FUN_00460d30`). Tierra (0), agua poco profunda (1), nieve o arena (2) y cinta (4) se pisan; en agua (tipos 1 y 3) se va a la mitad de velocidad.

**Buceando** (el traje de buzo, [verbos.md](verbos.md)) solo se pisan los sectores de agua, tipos 1 y 3, y nunca uno con el flag 4 (la misma `FUN_00460d30`, con su primer argumento). El agua no frena a quien bucea: el motor solo aplica la mitad cuando su `+0x98` está a 0 (`FUN_00442a60`, `FUN_00442780`). Aquí, `buildNavMesh(sec, true)` o `navMeshFor(malla, true)` dan el grafo del buceador: los mismos sectores, vecinos y rejilla, con otros `walkable`, `target` y portales. El mundo lo construye la primera vez que alguien bucea (`World.meshOf`). **Supuesto:** que el comprobador de ruta (`FUN_005b3610`) y el destino válido (`FUN_00570d60`) sigan para el buceador la misma regla del agua; no tienen un caso propio a la vista.

Una arista común se puede **cruzar** hacia el sector vecino (`FUN_005b3610`, el comprobador de ruta del peatón) si el vecino:

- no es agua profunda ni tiene el flag 4 ni el flag 8;
- no está más de **15** por encima ni más de **20** por debajo (`FUN_005b3250(15, 20)`). Si ninguno de los dos sectores es rampa (flag 1), se comparan las z de sus centros (`sector+0x10`); si alguno lo es, las de los dos sectores en cada extremo de la arista.

Son los mismos límites que el paso del `SimPeaton` (`+0xd0` = 15, `+0xcc` = 20, [ejecutable-gameplay.md §5](ejecutable-gameplay.md#5-reglas-de-paso-sobre-el-sec)). El desnivel no es simétrico: se puede bajar por donde no se puede subir.

Los troncos y obstáculos pequeños del `CHOQxxxx.VOL` no están en el SEC. El A* no los ve: se resuelven al andar ([obstaculos-choq.md](obstaculos-choq.md)).

## Grafo

[navMesh.ts](../../src/sim/nav/navMesh.ts), `buildNavMesh`:

- **Nodos:** los sectores del SEC y después los sectores puente. El **centro** de un sector es la media de sus vértices (`sector+8`, `+0xc`, `FUN_006143c0`) y su z es la del plano en ese punto (`+0x10`).
- **Vecinos:** el sector del otro lado de cada arista (`edge[6]` en el original), se pueda cruzar o no.
- **Portales:** cada arista que se puede cruzar, en el orden de las aristas del sector, con sus extremos `p` y `q` en ese orden. Todos los sectores de los SEC van en sentido antihorario (en MAPA0000, los 552), así que, mirando desde dentro, `q` queda a la izquierda de `p` en el sentido de los ángulos.
- **Holgura de cada extremo** (`FUN_005b3680`): **11** si hay una arista que no se puede cruzar (o sin vecino) a menos de 11 del extremo, y **4** si no. Se busca recorriendo en anchura los sectores que se alcanzan cruzando aristas desde el del portal, mirando las aristas cercanas por su lado interior (`FUN_00439510`, `FUN_005b2c50`).
- **Portal de ruta:** el que es más largo que la suma de sus dos holguras (`FUN_0048a860`). Un hueco de 22 o menos entre dos paredes no sirve para la ruta, aunque se pueda pasar andando.
- **Localizar** un punto: rejilla de 64 unidades con los sectores de cada celda y prueba de punto en polígono convexo. Si hay sectores superpuestos (puentes), gana el transitable con la z más cercana a la del personaje.

## Ruta

[path.ts](../../src/sim/nav/path.ts), `findPath`:

1. **Destino** (orden "ir a", `FUN_0041e7d0`): si no cae en ningún sector no hay ruta. Si cae en un sector donde una orden no puede acabar (flag 4, flag 8 o agua profunda, `FUN_00570d60`), se mueve (`correctDestination`, `FUN_00570ea0`; `exact: false`):
   - al punto más cercano al destino de las aristas que dan a un sector donde sí puede acabar (`FUN_00570db0`, punto más cercano del segmento; en empate, la primera arista);
   - si no hay ninguna, se recorren sectores desde el destino hacia el personaje: en cada uno, la primera arista con vecino que pasa la prueba lleva al sector siguiente, hasta llegar a uno válido. La prueba del original no es el corte de la recta con la arista: con `e` la arista y `d` la dirección usa `ex·dx − ey·dy` como denominador y productos igual de cruzados en los dos parámetros (leído del ensamblador; Ghidra da lo mismo). En la práctica casi nunca encuentra nada: una dirección horizontal o vertical da denominador 0 en todas las aristas de una rejilla;
   - el punto se desliza por la arista para quedar a 4 de sus extremos (a la mitad si mide menos de 8) y se mete 8 en el sector nuevo, contra la normal de la arista, partiendo el empuje a la mitad hasta que quede dentro (0 por debajo de 0,125).

   Si el destino no se puede alcanzar por portales de ruta, el A* falla y no hay ruta. El seguidor ya se ha vaciado al pedirla (`FUN_0048d1c0` → `FUN_0048b890`, `FUN_0048cd80`), así que el personaje deja también la orden anterior y se para.
2. **A\*** (`FUN_0048b2d0`) por portales de ruta:
   - el coste de un paso es la distancia entre los puntos medios de la arista por la que se entró en el sector (o la salida, en el primero) y la arista por la que se sale, por el factor del sector (`sector+0x1c`, 1,0 al cargar; no se ha visto que el agua lo cambie);
   - la estimación es la distancia del centro del sector al destino (`FUN_0048aba0`);
   - la lista abierta va ordenada por `g + h`, y un nodo nuevo se pone detrás de los que tienen el mismo valor (`FUN_0048a710`). Un camino mejor a un nodo ya visto lo actualiza ahí mismo, sin reordenarlo;
   - los vecinos se miran en el orden de las aristas del sector;
   - **termina en cuanto aparece el sector del destino** como vecino, sin esperar a sacarlo de la lista.
3. **Puntos de la ruta** (`FUN_0048c8b0`): cada portal se estrecha por cada extremo con su holgura (`FUN_0048bd50`) y un embudo con ángulos (`FUN_0048c0b0`) elige las esquinas. Hay un punto por portal y el destino al final:
   - desde el vértice (el inicio, luego cada esquina) se abre un **cono** con los ángulos, en grados, hacia los dos extremos estrechados del primer portal (`FUN_0062b6c0` → `FUN_0062b5b0`: `atan2`, apertura `q − p` llevada a [−180, 180), `FUN_004e5750`);
   - cada portal siguiente estrecha el cono (`FUN_0062b450`). Un extremo que queda dentro del cono (`FUN_0062b560` → `FUN_0062b360`) pasa a ser la esquina candidata de su lado;
   - si un portal queda fuera, el cono se cierra y la esquina es la candidata del otro lado: el lado `q` si lo último que se movió fue el lado `p`, y al revés. Con una apertura de exactamente 0, la esquina es `p` salvo que pasar por ella (vértice → `p` → mitad de ese portal) sea más corto que por `q`; el original se queda con `p` si es más largo o igual;
   - tras el último portal decide el destino: dentro del cono, el resto es recto; fuera, la candidata de su lado es la esquina;
   - los portales entre el vértice y la esquina reciben el punto donde la recta corta la arista entera (la mitad de la arista si casi son paralelas, `|d × e| < 0,1`), **1 unidad dentro del sector siguiente** (`FUN_0048bec0`: resta la normal interior de la arista). El portal de la esquina recibe la esquina tal cual.

En MAPA0000 construir la malla tarda unos 45 ms, sobre todo por las holguras.

## Andar la ruta

[route.ts](../../src/sim/world/walking/route.ts), `walk`. Cada tick, el seguidor de ruta le da al motor su punto (`FUN_0048e790` → `FUN_0048daa0`) y el motor conduce hasta él. Hay dos maneras:

- **Puntos de la ruta entre dos sectores** (`seekSector`): el seguidor los manda con el **método 22** del motor (`FUN_00443d70`). El motor solo lo acepta si el sector del comando tiene una arista que da al sector siguiente de la ruta; guarda esa arista y ese sector, toma como rumbo la dirección al punto desde donde está el comando y pasa al **subestado 3** (`FUN_00442780`). En él anda recto hacia el punto a su velocidad entera (la mitad en agua), **sin frenar en pasos iguales**, y el punto cuenta como alcanzado **en cuanto el comando está en el sector siguiente**: no hace falta llegar a él. El motor le dice al simulador cada tick a qué sector va (`sim+0xe8`, `FUN_004609f0`). **Nuestro:** un comando justo sobre la arista que comparte con ese sector cuenta como dentro de él; cómo trata la prueba de cruce del simulador un punto exactamente en la arista no se ha leído. Sin esto, un soldado parado sobre la arista (fue a mirar un cuerpo que estaba en ella), con la esquina del embudo en esa misma arista, anda a lo largo de ella sin entrar nunca. Ese tick avisa al seguidor (`MSGA_MOTOR_BUSCADORSECTORALCANZADO`) y no se mueve; el seguidor pasa al punto siguiente (`FUN_0048df40`).
- **El destino y las celdas de una rejilla** (`seekPoint`): el seguidor los manda con el **método 21** (`0x443f80` → método 20, `FUN_00443b30`), en el **subestado 2** (`FUN_00442a60`). El comando avanza recto hacia el punto; cuando le quedan menos de 4 pasos, los reparte en pasos iguales que acaban justo en él (`ceil` en `FUN_00440f70`), y en agua a la mitad de esos pasos (el reparto va antes que el agua). A menos de 1 está alcanzado: ese tick el motor no pide nada (`MSGA_MOTOR_PUNTOALCANZADO`), pero el simulador lo sigue llevando ([abajo](#el-paso-del-simulador-observado)).

En los dos casos la dirección del paso se recalcula cada tick (`FUN_0041efc0`) y el motor pide `(cos, sin) · velocidad` (`FUN_00461220` → `FUN_004354e0`). Al entrar en cada sector de la ruta y en cada celda, el motor pasa un tick sin pedir nada; el simulador conserva 0,44 de la velocidad, así que el personaje no llega a pararse del todo.

- la **orientación** va aparte. En el subestado 2 el seguidor vuelve a dar el punto cada tick (método 21 → método 20, `FUN_00443b30`), y con él el rumbo objetivo (`+0x5c`): la dirección al punto desde donde está el comando. La regla propia del motor (no tocar el rumbo a menos de `√1,5 · radio` del punto, `FUN_00442a60`) no llega a actuar con el seguidor. En el subestado 3 el rumbo es el que se tomó al recibir el punto (el método 22 no lo rehace si el punto no cambia). Cada tick la orientación gira hasta el rumbo objetivo: la diferencia entera llevada a [−180, 180) (`FUN_00441070` no limita el giro, solo normaliza), y en agua la mitad. Por eso, con un punto cercano, el personaje puede andar sin girarse;
- el reloj de la animación de andar avanza con el paso proyectado sobre la orientación (`FUN_00582d50`), así que andando de lado avanza menos, y hacia atrás retrocede;
- **si el motor no acepta el punto** (el comando no está donde el seguidor espera, por ejemplo tras una rejilla), el seguidor busca el sector del comando más adelante en la ruta y sigue por el punto que sale de él; si no lo encuentra y aún estaba en el primer tramo, busca una ruta nueva desde donde está (`FUN_0048d1c0`); si no, termina la orden. No se ha clonado el caso del primer tramo en que el comando ha salido del sector de partida sin entrar en el siguiente (`FUN_0048daa0` lo devuelve al punto de partida);
- el seguidor termina también la orden si el comando lleva más de 8 ticks justo encima del punto que tiene (`|d|² < 0,0001`, contador `[5]`, `FUN_0048e790`). El contador solo vuelve a cero con una ruta o una búsqueda local nuevas, y una celda alcanzada en pasos iguales se alcanza exactamente: cada celda cuenta una vez, así que una rejilla de 9 celdas o más termina la orden;
- los puntos de la ruta, el destino y las celdas se dan al motor **tal cual**, aunque el cuerpo no quepa en ellos;
- el paso pasa por la física de cada tick: el centro no cruza las paredes y los troncos se rodean. Mientras sigue la ruta, la [máscara de fases del motor](obstaculos-choq.md#la-máscara-de-fases-del-motor-observado) (`0xfb`) apaga la fase 4: **el cuerpo pisa las paredes**, y por eso llega a los puntos que quedan a menos de su radio de ellas. Al acabar la orden, la fase 4 vuelve, pero no actúa sobre la pared que el cuerpo ya está tocando. Con la orden directa de un soldado (`MSGO_MOTOR_GOTO`) la fase 4 sí actúa: el cuerpo se queda a su radio de las paredes (se desliza o rodea la esquina, [obstaculos-choq.md](obstaculos-choq.md#paredes-con-el-cuerpo-fase-4-observado));
- si el paso se queda en nada (contra un tronco o, con la orden directa, contra la pared junto a su punto), tras 17 ticks atascado el motor se rinde y el seguidor busca por la rejilla o termina la orden ([obstaculos-choq.md](obstaculos-choq.md#atasco-observado)).

## El paso del simulador (observado)

[walker.ts](../../src/sim/walker.ts), y `walkerStep` en [walkers.ts](../../src/sim/world/walking/walkers.ts). El motor no mueve al personaje: le pide un paso a su simulador (`SimPeaton`, vtable `0x6dffdc`), y es el simulador el que guarda una **velocidad** de un tick a otro. La primera pasada de la física (`FUN_004406a0`) llama a los métodos 9, 13, 15 y 14 del simulador y luego a `FUN_00440430`. El método 15 (`FUN_00461ae0`) calcula la velocidad del tick:

1. **La amortigua:** `v ·= 0,3` (`sim+0xc8`), y si `|v|² < 0,01`, la deja en 0. Una `v.z` positiva también se anula.
2. **La completa** hacia el paso pedido `m` (`FUN_00435110` → `FUN_00437d00`): si `|m|² > 0,0001` y `v·m < |m|²`, hace `v += (1 − v·m/|m|²)·m`. `m` (`sim+0x68`) es lo que pide el motor este tick, que lo **suma** (`FUN_004354e0`), más lo que pidieron los contactos del tick anterior: apartarse del que pasa y separarse de otro peatón quieto (métodos 22 y 21, [obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)). Después de integrar, el método 14 (`FUN_00435a80`) lo vacía. Antes, `FUN_00437d00` suma a `v` las fuerzas (`sim+0x3c`, `+0x4c`, `+0x5c`) divididas por la masa; en un peatón son la gravedad y las cintas del método 13, que no actúan en el plano.
3. **La mezcla** con la del tick anterior (`FUN_00434fb0`, con 0,8, solo si `sim+0xa0` = 0, como siempre en un peatón): `v = 0,8·v + 0,2·última`.
4. Si `|x| + |y| + |z| < 0,001`, la deja en 0.

Esa velocidad es el paso que prueban las fases, limitado al radio (método 16). El paso corregido que mueve al personaje se queda como su velocidad, y la segunda pasada (contactos con otros bichos) aún la puede corregir. El método 10 (`FUN_00461c90` → `FUN_00435d80` / `FUN_004350a0`) la guarda como la última (`sim+0x90`).

Así, andando recto va a la velocidad del motor; al arrancar, a 0,8, 0,96, 0,992… de ella; y, cuando el motor deja de pedir, conserva 0,44 por tick, unas 1,7 o 1,8 unidades con el paso de 2,5. **Nada la pone a 0 al llegar**: `FUN_00460980` solo cambia la máscara de fases y `FUN_004421c0`, el estado del motor. Solo la anulan `FUN_00461220` / `FUN_00461330` con su último argumento distinto de 0 (o con `sim+0xd4`), y entre los motores de peatón solo lo hace el de escalar (fases 9 y 10 de `FUN_00443400`). El giro es el del motor, limitado a ±45° por el método 16; por debajo de 0,001° no gira.

## Diferencias con el original

| | Original | Aquí |
| --- | --- | --- |
| Números | `float` de 32 bits | `double`: puede cambiar un empate exacto (una apertura de 0, una distancia igual) |
| Sector del destino | el que pasa la interfaz (bajo el cursor) | el de la superficie dibujada bajo el dedo (`groundPick`, abajo); si no hay una transitable, `locate` con la altura del personaje |
| Prueba de punto en sector al empujar el destino | `FUN_00610870` (cuadrantes) | punto en polígono convexo, bordes incluidos |
| Orden de los contactos | cada uno busca los suyos en el orden de la lista de la física; a los demás los encuentra por la rejilla (`FUN_00583e70`) | la misma lista (`physicsOrder`); a los demás, en ese orden, sin celdas ([obstaculos-choq.md](obstaculos-choq.md#en-el-port)) |
| Simulador del escalador | `SimPeaton`, con las máscaras del motor de escalar | **nuestro**: sin física, y el simulador queda en reposo |

## MAPA0000

Hay 6 componentes conexos y 10 portales que no sirven para la ruta por estrechos. El del comando (78 sectores) es la zona del sur y está cerrada por el bosque (sectores con flags 276 = 256 + 16 + 4). La única salida es un muro escalable: el sector 393, a z = 70, con el flag 64 (pared escalable), que el boina verde sube y baja con `auEscalar` (`ESCALAMUROS SI` en el MIS) tocando la cara del muro ([escalar.md](escalar.md)). Andando no sale de esa zona: una orden fuera de ella no tiene ruta y el comando se para (en una prueba con 150 destinos al azar en todo el mapa, 116).

## El punto de un toque (nuestro)

El original manda con el clic el punto y el sector que hay bajo el cursor: `FUN_0061c610`, con el píxel del mapa (`0x7b748c`, `0x7b7490`), busca el elemento que hay debajo y elige el mensaje (`MSG_BOTON1VIRTUAL`, `0x2d`, sin elemento; `MSG_BOTON1SELECCION`, `0x34`, con él). El interfaz del comando lo recibe en `FUN_005eb880` y lo pasa como `MSGA_ACTUASOBREPUNTO` (o `…ELEMENTO`) con una estructura de 10 palabras: `[0]` el elemento, `[1…3]` el punto, `[7…8]` el píxel (el de las caras de los muros, `FUN_005dffe0`) y `[9]` el sector. Quién rellena el punto y el sector no se ha encontrado: llegan por un puntero, no por la dirección.

En el port, `groundPick` ([src/engine/game/groundPick.ts](../../src/engine/game/groundPick.ts)): el píxel es una recta del mundo, y de los planos de los sectores que corta dentro de ellos, y de las caras verticales donde el suelo sube de un sector al vecino, se queda con lo que corta más alto, que es lo más cercano a la cámara y lo que se ve. En una cara da su pie, en el sector de abajo. Si eso es transitable, el `moveTo` lleva el punto y su sector; si no (un tejado, fuera del SEC), el punto se calcula como antes: a z = 0 y otra vez a la altura del sector que haya allí, sin sector. Antes se hacía siempre así, y en lo alto de un muro fallaba: a 70 de alto, el píxel cae 83 más al norte a z = 0, detrás del muro, y el comando que estaba arriba no podía andar por él.

## Qué hay bajo el toque (observado)

Antes que el punto, `FUN_0061c610` busca qué bicho hay bajo el píxel con `FUN_00618f60`: recorre la lista de selección del mundo (`mundo+0x230`, los que tienen `SELE` en `.LISTAS`; `+0x248` es la de `TIP`; [mis.md](../formatos/mis.md)) y se queda con los que tienen el píxel dentro de su caja de pantalla (`bicho+0xe8` x, `+0xec` y, `+0xf0` ancho, `+0xf4` alto: `x ≤ px < x + ancho`, `y ≤ py < y + alto`); de ellos, con el que está más delante, el de mayor `y` del mundo (`+0xc`). La caja la rehace `FUN_0055c370` (método 7 de `ClassBicho`) cuando el bicho se mueve: si su macro tiene `.BOXSELECCIONREL [ x y ancho alto ]` (lector `FUN_0055aa20`, que la guarda en `+0x148`…`+0x154` con `+0x144` = 1), es esa caja alrededor de su punto proyectado; si no, el rectángulo de su gráfico (`FUN_00404020`) alrededor del mismo punto. Solo traen caja los vehículos y los edificios (el camión, `[ -35 -35 70 60 ]`; las casas, los búnkeres, los nidos de ametralladora); los personajes, los barriles, la balsa y el señuelo se tocan por su sprite.

En el port, `unitAt` ([unitPick.ts](../../src/engine/game/unitPick.ts)) con la caja de cada uno tal como se ha dibujado (`LiveUnitView.pickBox`): la de `.BOXSELECCIONREL` (`selectionBoxOf`, del árbol de la entidad) alrededor de su punto en pantalla o el rectángulo de su sprite. Lo que no se dibuja no se toca. Así, el camión solo se toca en sus 70 × 60 de alrededor de su punto, que está hacia la cabina: la trasera de lona es suelo, como en el original. Las cajas de las casas no se usan aún (las casas no se tocan).

## Depuración

Capa "Ruta y sectores del comando": la ruta pendiente (polilínea y puntos), los sectores que recorre y el sector bajo el comando.

La X del destino marca `Unit.destination`: el destino de la orden, fijado al darla (el punto pedido, o donde se movió con `correctDestination`) y borrado al acabarla. No es el último punto de `path`, que durante una búsqueda local pasa a ser la meta de la rejilla.
