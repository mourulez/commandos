# WAD: gráficos de un mapa

`DATOS/RECURSOS/BMPS/MAP/FASExxxx.WAD`. Binario, little-endian. Paletas + imágenes de 8 bits.

Código: [src/formats/wad.ts](../../src/formats/wad.ts), puerto de `source-data/verificacion/wad_referencia.py`.

## Estructura — confirmado

| Campo | Tamaño | Notas |
| --- | --- | --- |
| cabecera | 400 bytes | se ignora |
| nPaletas | u32 | |
| paletas | nPaletas × 525 | 256 colores u16 RGB565 (`rrrrrggg gggbbbbb`) + 13 bytes que se ignoran |
| nImagenes | u32 | |
| imágenes | variable | una tras otra, ver abajo |

Cada imagen:

| Campo | Tamaño | Notas |
| --- | --- | --- |
| nombre | 32 bytes | ASCII terminado en `\0` |
| tamDatos | u64 | bytes de píxeles |
| desconocido 1 | u32 | vale 3 en las RLE; basura en las BMP |
| desconocido 2 | u32 | |
| alto | u32 | **el alto va primero** |
| ancho | u32 | |
| bpp | u16 | 8 |
| — | 3 × u16 | se ignoran |
| píxeles | tamDatos | |
| tabla de filas | solo RLE | u32 `tamBloque` (cuenta desde el campo nombre), 4 bytes con el nombre en minúsculas, u32 ancho, u32 alto, `alto` × u32 con el inicio de cada fila dentro de los píxeles |
| idPaleta | u32 | índice 0-based de la paleta del WAD |

El tipo de imagen se distingue por la extensión del nombre (`.RLE` / `.BMP`). El nombre puede empezar por `-` (sprites de estado tras una destrucción, p. ej. `-RUINA07.RLE`): el guion es parte del nombre.

### BMP (texturas opacas)

Cada fila ocupa `ancho + 2` bytes, porque repite los 2 primeros píxeles al final, y hay 1 byte extra tras la última fila. Se toman solo los `ancho` primeros de cada fila.

### RLE (sprites)

Cada fila es una secuencia de códigos:

- `FF n` → n píxeles transparentes.
- `FE n i₁…iₙ` → n píxeles semitransparentes. Se pintan con alfa 128 (como el decodificador de referencia; el tutorial los marca con gris 127 en la máscara).
- `n i₁…iₙ` (n < `FE`) → n píxeles opacos.

### Color

RGB565 a 8 bits con redondeo entero hacia abajo: `r·255/31`, `g·255/63`, `b·255/31`.

## Verificación

- `FASE0000.WAD`: 1.200.656 bytes, 30 paletas, 152 imágenes (100 RLE, 52 BMP). El parser lo recorre entero sin que sobre ni falte un byte.
- [wad.reference.spec.ts](../../src/formats/__tests__/wad.reference.spec.ts) compara las 152 imágenes con `wad_referencia.py` (dimensiones y SHA-1 de los bytes RGBA, así que color y alfa). Solo corre donde existen `source-data/`, Python y Pillow; en CI se salta.
- Según el material de referencia, `ARB20000.RLE` coincide píxel a píxel (color y máscara) con el BMP del tutorial.

## Abierto

- Qué son los dos u32 desconocidos de la cabecera de imagen y los 13 bytes de cola de cada paleta.
- Qué contienen los 400 bytes de cabecera.
