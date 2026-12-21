# tools/

Scripts Node/TypeScript que se ejecutan **offline** (no forman parte del bundle del juego): conversión de `source-data/` a `assets/`.

Se ejecutan con Node directamente (`node tools/x.ts`, *type stripping*). Por eso los imports relativos llevan la extensión `.ts` y solo se usa sintaxis borrable (nada de `enum` ni de propiedades en parámetros del constructor). Los comprueba [tsconfig.tools.json](../tsconfig.tools.json).

## `pnpm convert:mission <id>`

```sh
pnpm convert:mission 0000
```

Lee `source-data/original/DATOS` y regenera `assets/missions/<id>/` entero:

| Fichero | Contenido |
| --- | --- |
| `mission.json` | ficheros enlazados por el MIS, WAD usado, tamaño del mapa, agua animada (`water`, ver [agua.md](../docs/motor/agua.md)), recuentos |
| `mis.json` | el MIS como árbol genérico |
| `vol.json`, `choq.json` | volúmenes del mapa y obstáculos CHOQ |
| `sec.json` | navmesh |
| `sprites.json` | índice: imágenes del WAD ⇄ nombres usados en los VOL |
| `atlas.json` + `atlas.png` | atlas de Pixi; las claves son los nombres originales del WAD |
| `sprites/*.png` | una PNG RGBA por imagen del WAD |
| `entities.json` | entidades del MIS (`.ELEMENTOS` y `.PATRULLAS`) con las macros expandidas y la pose inicial ([entidades.md](../docs/formatos/entidades.md)) |
| `anims.json` | los ANM de `ELEM` que usan esas entidades |
| `elem-atlas.json` + `elem-atlas.png` | sus sprites; las claves son `ANM/SPRITE` |

Falla antes de escribir nada si un tile visible usa un sprite que no está en el WAD. Los que faltan en tiles ocultos (`-`) o en CHOQ solo se avisan, porque no se pintan. En las entidades, las macros, ANM, WAD o sprites que faltan se avisan con `MISSING:`, y las variables de macro sin valor, con `warning:`. La salida es determinista: regenerar sin cambios en el origen no produce diff.

Los parsers están en [src/formats/](../src/formats/), sin dependencias, para que el visor use los mismos tipos. Los formatos están documentados en [docs/formatos/](../docs/formatos/).

## `pnpm convert:ui`

Regenera `assets/ui/` entero con los gráficos de la interfaz, comunes a todas las misiones ([comandos.md](../docs/motor/comandos.md)):

| Fichero | Contenido |
| --- | --- |
| `portraits/<NOMBRE>.png` | tira de los 10 retratos de 38×38 de cada comando (`SYSTEM/CARAS/*.WAD`): 9 de la animación de selección y el de muerto |
| `sangre.png` | `SANGRE.BMP` de `SYSTEM/GLOBAL/GLOBAL.WAD`: la barra de energía (9×37) |
| `marco.png` | `MARC0000.RLE` de `GLOBAL.WAD`, el marco de un retrato, con su franja de abajo en espejo en lugar de su fila de arriba (62×48, simétrico) |
| `marco-verbo.png` | el marco de un verbo (50×48): las columnas 0–43 de `marco.png` y su borde izquierdo en espejo a la derecha; ventana de 38×38 en (6, 5) |
| `verbs/<IT>-<ancho>.png` | el icono de cada verbo, cuadrado y sobre negro, a 38, 76 y 114 px como mucho, sacado de su imagen de `SYSTEM/OPCIONES/*.WAD` (la postura, de `GLOBAL.WAD`; la casa, `IT_CASA`, de las piezas de `CASA03` en `BMPS/MAP/FASE0000.WAD`, compuestas con las `parts` de su receta; el nido, `IT_NIDO`, de `METR0000` de `ELEM/METRBASE` con el conductor y el arma, `MTRS0003` de `ELEM/MECANIC` y `METR0004` de `ELEM/METRALLA`, cada pieza con su `wad`) con su receta de [verb-icons.json](verb-icons.json); copias por bloques ×2 y ×3 si el mayor no llega a 60 px ([verbos.md](../docs/motor/verbos.md)) |
| `cursors/<C_…>.png` | los cursores con los que el mapa marca un toque: de momento `C_PICO.png`, el piolet (`C_PICO.RLE` de `SYSTEM/GLOBAL/CURSORES.WAD`, `CUR_PIOLET` del juego), que sale al escalar ([escalar.md](../docs/motor/escalar.md)) |
| `ui.json` | geometría del marco (ventana del retrato, comprobada en los datos, y hueco de la barra, el del ejecutable), tamaño de la barra, secuencia de la animación y tira de cada comando; marco de los verbos y ficheros de cada icono por ancho; cada cursor con su punto caliente, el de la tabla de cursores del ejecutable (el WAD no lo guarda) |

## `pnpm convert:audio`

Regenera `assets/audio/voices/` con las voces de los comandos ([voces.md](../docs/motor/voces.md)): copia tal cual, como `<NOMBRE>.wav`, los WAV de `DATOS/RECURSOS/SONIDO/WAVE/ESA/` que están en la tabla de frases del juego (136, de la tabla de [src/audio/voices.ts](../src/audio/voices.ts)). Comprueba que son PCM sin comprimir y falla si falta alguno. Los que hay en la carpeta y no están en la tabla (`SNMV04`) se avisan y se dejan fuera.

Copia las cinco piezas de inicio de misión, `TENS01.WAV` a `TENS05.WAV`, desde esa misma carpeta `ESA/` a `assets/audio/music/`. Conserva `menu.wav`.

También regenera `assets/audio/effects/` con los efectos que usa el port ([src/audio/effects.ts](../src/audio/effects.ts)): de momento `BUZO.wav`, el sonido del buzo, `SEGNUELO.wav`, el del señuelo encendido, y `CAMION.wav`, el del motor de los vehículos, copiados de `DATOS/RECURSOS/SONIDO/WAVE/`.

## Ficheros

- `convert-mission.ts`: el comando.
- `png.ts`: codificador PNG RGBA mínimo.
- `atlas.ts`: empaquetado en una página de 2048 px de ancho (y como mucho 2048 de alto; la de los elementos, 4096, porque los de `MAPA0001` con la explosión de la bomba no caben) con 2 px de borde por imagen. El borde repite la textura en las BMP, para que el suelo en mosaico no tenga costuras, y repite el píxel de borde en las RLE.
- `spriteIndex.ts`: cruce de los nombres de los VOL con los del WAD.
- `elements.ts`: entidades (MIS + MAC) y sus gráficos (ANM + WAD de `ELEM`).
- `convert-ui.ts`: el comando `convert:ui`; `frame.ts`: la franja de arriba del marco y el marco de los verbos; `verbIcons.ts`: recorte, giro, supermuestreo y prolongaciones de los iconos, con sus recetas en `verb-icons.json`.
- `convert-audio.ts`: el comando `convert:audio`.
