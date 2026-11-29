# Navegación sobre el SEC

Código: [src/sim/nav/](../../src/sim/nav/). Implementación propia; el buscador del original solo se ha localizado ([ejecutable-gameplay.md §6](ejecutable-gameplay.md#6-búsqueda-de-camino-original)).

## Reglas de paso

Del ejecutable (`FUN_00460d30`), para un personaje que no bucea:

- un sector es transitable si **no** tiene el flag 4 y su tipo **no** es 3 (agua profunda);
- tierra (0), agua poco profunda (1), nieve o arena (2) y cinta (4) se pisan;
- en agua (tipos 1 y 3) se va a la mitad de velocidad.

El original también rechaza un paso entre sectores por desnivel: si sube más de 15 unidades o baja más de 20 (`SimPeaton` `+0xd0` y `+0xcc`, valores por defecto del `MotorAliado`; ver [ejecutable-gameplay.md §5](ejecutable-gameplay.md#5-reglas-de-paso-sobre-el-sec)). Aquí todavía: **dos sectores no se conectan si sus planos difieren más de 10 unidades** en el punto medio de la arista común (`MAX_STEP`). En MAPA0000 da lo mismo: las únicas aristas con desnivel son las de dos plataformas a 70 unidades.

Los troncos y obstáculos pequeños del `CHOQxxxx.VOL` no están en el SEC. Como en el original, el A* no los ve: la ruta los rodea después y la colisión de cada tick no deja meterse en ellos ([obstaculos-choq.md](obstaculos-choq.md)).

## Grafo

[navMesh.ts](../../src/sim/nav/navMesh.ts), `buildNavMesh`:

- Nodos: los sectores del SEC y después los sectores puente.
- Aristas: dos sectores transitables son vecinos si comparten los mismos dos índices de vértice. En los SEC del juego basta: en MAPA0000 los 552 sectores son convexos, tienen el mismo sentido de giro y no hay uniones en T.
- Cada arista común es un **portal** con sus extremos izquierdo y derecho vistos desde el sector, y marca si cada extremo toca una pared (una arista sin vecino transitable).
- **Componentes conexos:** para mandar una orden imposible al punto alcanzable más cercano.
- **Localizar** un punto: rejilla de 64 unidades con los sectores de cada celda y prueba de punto en polígono convexo. Si hay sectores superpuestos (puentes), gana el transitable con la Z más cercana a la del personaje.
- **Z:** `z = kx·x + ky·y + bz` con el plano del sector.

## Ruta

[path.ts](../../src/sim/nav/path.ts), `findPath`:

1. **Destino:** si cae fuera de lo transitable (roca, agua profunda) o en otro componente, se cambia por el punto transitable más cercano del componente del personaje, metido medio punto dentro de su sector. La ruta lo indica con `exact: false`.
2. **A\*** entre sectores. Cada sector se alcanza en el punto medio del portal por el que se entra; el coste es la distancia entre esos puntos, **× 2 dentro del agua** porque se cruza a la mitad de velocidad. Heurística: distancia en línea recta al destino.
3. **Suavizado:** algoritmo del embudo (*string pulling*) por los portales. Sale el camino más corto dentro del pasillo de sectores, sin zigzag de centro a centro.
4. **Holgura:** antes del embudo, los extremos de portal que tocan una pared se acortan **8 unidades** (suposición: el radio de colisión del comando es 10). Así la ruta no roza rocas ni casas. Cada portal acortado achaflana la esquina, y la ruta puede tener un punto más en cada esquina.
5. **Obstáculos CHOQ:** cada tramo que pase a menos del radio del personaje de uno se cambia por un rodeo ([obstaculos-choq.md](obstaculos-choq.md#en-el-port)). Si el destino cae sobre un obstáculo, la ruta acaba justo fuera, con `exact: false`.

En MAPA0000 construir la malla tarda unos 17 ms y una ruta, alrededor de 1 ms.

## Diferencias con el original

| | Original | Aquí |
| --- | --- | --- |
| Búsqueda | sobre el grafo global, con dos funciones de coste según el tipo de personaje | A* con coste por distancia y agua × 2 |
| Suavizado | no se sabe; hay clases `SeekToPoint`, `SeekToNextSec`, `GridSeek…` | embudo con holgura en las esquinas |
| Destino no transitable | la búsqueda falla; la orden "ir a" corrige antes el destino (`FUN_00570ea0`) | punto transitable más cercano del mismo componente |
| Desnivel | sube ≤ 15, baja ≤ 20 (`SimPeaton` `+0xd0`, `+0xcc`) | 10 unidades en la arista común |
| Obstáculos CHOQ | fuera del A*: prueba de línea recta, rejilla local, choque y deslizamiento por tick ([obstaculos-choq.md](obstaculos-choq.md)) | fuera del A*: rodeo por octógonos con la prueba de línea recta, empuje hacia fuera por tick |
| Colisiones con otros personajes | `ParachoquesPeaton` | ninguna |

## MAPA0000

Hay 6 componentes conexos. El del comando (78 sectores) es la zona del sur y está cerrada por el bosque (sectores con flags 276 = 256 + 16 + 4). La única salida es un muro escalable: dos sectores a z = 70 con el flag 64 (pared escalable), que el comando sube con `auEscalar` (`ESCALAMUROS SI` en el MIS). Escalar queda fuera de esta fase, así que andando no puede salir de esa zona: una orden fuera de ella lleva al punto más cercano dentro.

## Depuración

Capa "Ruta y sectores del comando": la ruta pendiente (polilínea y esquinas), los sectores que recorre y el sector bajo el comando.
