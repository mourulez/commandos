# SEC: malla de navegación

`DATOS/MISIONES/MAPAxxxx.SEC`. Texto: números separados por espacios y saltos de línea, coordenadas de mundo con decimales.

Código: [src/formats/sec.ts](../../src/formats/sec.ts). El parser falla si el fichero se acaba antes de tiempo, si sobra algo al final o si un índice de vértice se sale de rango. Lee los 23 SEC del juego.

## Estructura — confirmado

```
nVértices
nVértices × (x y)
nSectores
nSectores × (nPuntos kx ky bz tipo altura offset flags)  seguido de nPuntos índices de vértice
nSectoresPuente
(mismo formato)
nÁreas
nÁreas × (nSectores nombre)  seguido de nSectores PARES (a índice)
nConexiones
nConexiones × (sector sector)
```

- MAPA0000: 841 vértices, 552 sectores, 0 puentes, 1 área (`CAMP`, sin sectores) y 0 conexiones.
- `z = kx·x + ky·y + bz` es el plano del sector. El juego calcula así la Z de una entidad sobre su sector (mensaje de depuración `SECTOR: Z=%g …`, ver [ejecutable.md](ejecutable.md)). Guarda los coeficientes en otro orden, así que el código no basta para fijar cuál va con x; lo fijan los datos: en los 18 SEC con sectores inclinados, `kx·x + ky·y` da muchos menos saltos de Z en los vértices compartidos que la fórmula con x e y cruzadas (374 116 frente a 828 729 en total). Los saltos que quedan son escalones reales entre plataformas.
- **Las referencias de las áreas a sus sectores son pares**, no índices sueltos. Como el área de MAPA0000 está vacía, no se notaba (y el sensor de la alarma de esa misión no salta nunca, [alarma.md](../motor/alarma.md#18-los-datos-de-las-misiones-1-y-2)); en los demás mapas, leerlas como índices sueltos desalinea el resto del fichero. Con pares, los 23 SEC se leen enteros. El primer número dice de qué lista es el índice: 0, de `sectores`; mayor que 0, de `sectoresPuente` (`FUN_00611f40`, observado).

### Tipo

| Valor | Significado | Nombre en el juego | MAPA0000 |
| --- | --- | --- | --- |
| 0 | tierra | `LAND` | 358 |
| 1 | agua poco profunda | `WATER` | 106 |
| 2 | nieve o arena | `SNOW` | 42 |
| 3 | agua profunda | `DEEPWATER` | 46 |
| 4 | cinta transportadora | `CONVEYOR` | 0 |

Los nombres de 0 a 3 salen del mensaje de depuración `SECTOR:` (`FUN_0055cf80`). `CONVEYOR` (y `LASTTYPE` para el resto) sale de otro `switch` sobre el tipo, en `0x64614b`.

Al cargar el SEC, los sectores de tipo 2 guardan en `sector+0x4c` el polígono `BASE*` del VOL que contiene su centroide; en los demás tipos vale 0. Es lo que permite pintar pisadas en ellos: [pisadas.md](../motor/pisadas.md).

### Flags (suma de bits)

| Bit | Significado | Nombre en el juego |
| --- | --- | --- |
| 1 | rampa o escalera | `INCLINADO` |
| 2 | puente (un sector encima de otro) | `SUPERPUESTO` |
| 4 | no transitable | `NOTRANSITABLE` |
| 16 | oclusor (no se ve a través) |
| 64 | pared escalable: el cargador marca sus bordes con desnivel ([escalar.md](../motor/escalar.md#2-los-bordes-escalables-obs)) |
| 128, 256 | desconocidos; 384 (128 + 256) es lo normal |

MAPA0000: 384 ×437, 276 ×92, 260 ×12, 4 ×8, 385 ×2, 448 ×1.

**Flags internos — confirmado (ejecutable).** El cargador (`FUN_006143c0`, en `0x61466b`) no guarda los flags tal cual en `sector+0x50`. Pone `1` si el plano tiene pendiente (`kx` o `ky` distintos de 0), sin mirar el bit 1 del fichero, y les suma los del fichero `& 0x3dc`. El `0x100` solo se queda si el sector tampoco es transitable (4). Lo usa el cono de visión: [vision.md](../motor/vision.md).

### Paso de un peatón — confirmado (ejecutable)

Un sector es transitable si no tiene el bit 4 y, si el personaje no bucea, su tipo no es 3 (agua profunda). Buceando, solo los tipos 1 y 3. En agua (tipos 1 y 3) el motor del comando va a la mitad de velocidad. El paso entre sectores se rechaza también por desnivel. Detalle en [ejecutable-gameplay.md](../motor/ejecutable-gameplay.md#5-reglas-de-paso-sobre-el-sec).

## Visor

Capa "Navmesh SEC": cada sector proyectado ([projection.ts](../../src/engine/map/projection.ts)) y coloreado por tipo; los no transitables (bit 4) en rojo. Encaja sobre orillas, islas, rocas y embarcaderos.

## Abierto

- El formato de las conexiones (solo hay 3 en todo el juego).
- `altura` y `offset` de cada sector, y los bits 128 y 256. Pistas en el ejecutable: hay una cadena `NOCAMINABLE` junto a los nombres de flags (no se usa en el mensaje de depuración) y claves `ALTURASECTORABIERTA` / `ALTURASECTORCERRADA`.
