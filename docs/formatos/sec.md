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
- `z = kx·x + ky·y + bz` es el plano del sector.
- **Las referencias de las áreas a sus sectores son pares**, no índices sueltos. Como el área de MAPA0000 está vacía, no se notaba; en los demás mapas, leerlas como índices sueltos desalinea el resto del fichero. Con pares, los 23 SEC se leen enteros.

### Tipo

| Valor | Significado | MAPA0000 |
| --- | --- | --- |
| 0 | tierra | 358 |
| 1 | agua poco profunda | 106 |
| 2 | nieve o arena | 42 |
| 3 | agua profunda | 46 |
| 4 | cinta transportadora | 0 |

### Flags (suma de bits)

| Bit | Significado |
| --- | --- |
| 1 | rampa o escalera |
| 2 | puente |
| 4 | no transitable |
| 16 | oclusor (no se ve a través) |
| 64 | pared escalable |
| 128, 256 | desconocidos; 384 (128 + 256) es lo normal |

MAPA0000: 384 ×437, 276 ×92, 260 ×12, 4 ×8, 385 ×2, 448 ×1.

## Visor

Capa "Navmesh SEC": cada sector proyectado ([projection.ts](../../src/engine/map/projection.ts)) y coloreado por tipo; los no transitables (bit 4) en rojo. Encaja sobre orillas, islas, rocas y embarcaderos.

## Abierto

- El primer número de cada par de área: en los mapas del juego vale 0 o 1. Hipótesis: 0 = índice en `sectores`, 1 = índice en `sectoresPuente`.
- El formato de las conexiones (solo hay 3 en todo el juego).
- `altura` y `offset` de cada sector, y los bits 128 y 256.
