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

## Ficheros

- `convert-mission.ts`: el comando.
- `png.ts`: codificador PNG RGBA mínimo.
- `atlas.ts`: empaquetado en una página de 2048 px de ancho con 2 px de borde por imagen. El borde repite la textura en las BMP, para que el suelo en mosaico no tenga costuras, y repite el píxel de borde en las RLE.
- `spriteIndex.ts`: cruce de los nombres de los VOL con los del WAD.
- `elements.ts`: entidades (MIS + MAC) y sus gráficos (ANM + WAD de `ELEM`).
