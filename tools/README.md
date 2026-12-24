# tools/

Scripts Node/TypeScript que se ejecutan **offline** (no forman parte del bundle del juego): conversión de `source-data/` a `assets/`.

Se ejecutan con Node directamente (`node tools/x.ts`, *type stripping*). Por eso los imports relativos llevan la extensión `.ts` y solo se usa sintaxis borrable (nada de `enum` ni de propiedades en parámetros del constructor). Los comprueba [tsconfig.tools.json](../tsconfig.tools.json).

## `pnpm convert:mission <id>`

```sh
pnpm convert:mission 0000
```

Lee `source-data/original/DATOS` (o `DATOS` dentro de la carpeta que diga `COMMANDOS_ORIGINAL`, igual que `convert:ui`) y regenera `assets/missions/<id>/` entero:

| Fichero | Contenido |
| --- | --- |
| `texts.json` | título, fecha, lugar y pistas (`MBnn.STR`), objetivos y huida ([objectives-es.json](objectives-es.json)) y mensajes de final ([str.md](../docs/formatos/str.md)) |
| `minimap.webp` | el mapa entero reducido (lado mayor de 1024 px como mucho), compuesto con los tiles visibles del VOL en su orden de dibujado, para la pantalla «Mapa y objetivos» ([minimap.ts](minimap.ts)). WebP con pérdida a calidad 100, como el fondo de los menús ([webp.ts](webp.ts)); **necesita FFmpeg con `libwebp`**, que se busca como para el audio (`FFMPEG_PATH`, `node_modules/.cache/audio-preview/ffmpeg.exe` o el `PATH`) |
| `briefing.png` | la ilustración de la misión para el carrusel «Jugar misión»: el recorte de 377 × 282 px desde `(13, 30)` de `BRIEFING/BRnn_RE.BMP`, sin sus rótulos; `nn` es el del guion (`.INTROSCRIPT`), no el del mapa |
| `mission.json` | ficheros enlazados por el MIS, WAD usado, tamaño del mapa, agua animada (`water`, ver [agua.md](../docs/motor/agua.md)), lo que pide la misión (`goals`: objetivos, vehículo y punto de huida y tiempo de referencia, ver [mision.md](../docs/motor/mision.md)), recuentos |
| `mis.json` | el MIS como árbol genérico |
| `vol.json`, `choq.json` | volúmenes del mapa y obstáculos CHOQ (`choq.json`, sin polígonos si el MIS no enlaza ninguno: el juego lo carga igual) |
| `sec.json` | navmesh |
| `sprites.json` | índice: imágenes del WAD ⇄ nombres usados en los VOL |
| `atlas.json` + `atlas.png` | atlas de Pixi; las claves son los nombres originales del WAD |
| `sprites/*.png` | una PNG RGBA por imagen del WAD |
| `entities.json` | entidades del MIS (`.ELEMENTOS` y `.PATRULLAS`) con las macros expandidas y la pose inicial ([entidades.md](../docs/formatos/entidades.md)) |
| `anims.json` | los ANM de `ELEM` que usan esas entidades |
| `elem-atlas.json` + `elem-atlas.png` | sus sprites; las claves son `ANM/SPRITE` |

Falla antes de borrar o escribir nada si la misión tiene entrada en `objectives-es.json` y a un `.OBJETIVO` del MIS le falta su frase o sobra una (y dice cuál) o falta `escape`, si un tile visible usa un sprite que no está en el WAD o si un atlas no cabe: la carpeta de la misión queda como estaba. También falla si el MIS no enlaza sus textos (`.BRIEFING .TEXTOS`): es el caso de los mapas de entrenamiento, del 0021 al 0026, que están fuera de alcance. Los que faltan en tiles ocultos (`-`) o en CHOQ solo se avisan, porque no se pintan. En las entidades, las macros, ANM, WAD o sprites que faltan se avisan con `MISSING:`, y las variables de macro sin valor, con `warning:`. Una misión sin entrada en `objectives-es.json` se convierte igual y avisa con `MISSING TEXT:`; en su `texts.json` los objetivos quedan con el texto a `null`. La salida es determinista: regenerar sin cambios en el origen no produce diff.

Al final avisa de las acciones del MIS que el port no modela (`not modelled:`), cada una con cuántas entidades la llevan y la tarea de [to-do.md](../to-do.md) que la cubre, y aparte, destacadas (`UNKNOWN ACTIONS`), de las que no están en ninguna de las dos listas de [src/formats/actions.ts](../src/formats/actions.ts). Las que se modelan solo en parte no se avisan: lo que les falta está en `MODELLED_ACTIONS`.

### Añadir un mapa

1. Conviértelo: `pnpm convert:mission <id>`. No debe quedar ningún `MISSING:`. El aviso `MISSING TEXT:` no impide probarlo.
2. Antes de ponerlo en `LEVELS`, escribe en [objectives-es.json](objectives-es.json), con el número del mapa, una frase por cada `.OBJETIVO` de su MIS (por su nombre) y la de la huida (`escape`, o `null` si no la tiene). Una misión sin `.OBJETIVOS` lleva sus frases en `loose`. Las frases salen de su briefing y de su `MBnn.STR`: cortas, en imperativo y sin detalles inventados. Después, vuelve a convertirlo.
3. Ponlo en `LEVELS` ([src/engine/map/missionAssets.ts](../src/engine/map/missionAssets.ts)), con su número de nivel, y abre el juego con `?nivel=<n>`.
4. Mira qué le falta:
   - el aviso de acciones de la conversión, para las mecánicas que no hace;
   - `pnpm test:unit --run allMissions`, que recorre las carpetas de `assets/missions/` y falla si a una le falta un fichero que el juego carga, si tiene una acción desconocida o si su mundo no se crea o no avanza 3000 ticks. Si a la misión le falta en el mundo un objetivo o el vehículo de huida, se juega sin final y lo dice un aviso en la consola;
   - `pnpm test:unit --run missionWorld`, que pide escribir en `EXPECTED` los comandos, objetos y decorado de cada nivel de `LEVELS`, y comprueba que no falte la energía, la voz, el retrato ni los iconos de sus comandos;
   - `pnpm test:unit --run missionGoals`, que exige que los objetivos y los vehículos de huida de cada nivel de `LEVELS` estén en su mundo.

Si sale una acción desconocida, averigua qué es y añádela a una de las dos listas. El resto de los pasos de un mapa (guion, briefing) está en la sección «MAP» de to-do.md.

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
| `cursors/<C_…>.png` | los cursores con los que el mapa marca un toque: de momento `C_PICO.png`, el piolet (`C_PICO.RLE` de `SYSTEM/GLOBAL/CURSORES.WAD`, `CUR_PIOLET` del juego), que sale al escalar ([escalar.md](../docs/motor/escalar.md)); y `C_MIRILL.png`, la retícula de la mirilla (`C_MIRILL.RLE` de `SYSTEM/OPCIONES/MIRILLA.WAD`, [mirilla.md](../docs/motor/mirilla.md)) |
| `ui.json` | geometría del marco (ventana del retrato, comprobada en los datos, y hueco de la barra, el del ejecutable), tamaño de la barra, secuencia de la animación y tira de cada comando; marco de los verbos y ficheros de cada icono por ancho; cada cursor con su punto caliente, el de la tabla de cursores del ejecutable (el WAD no lo guarda); la retícula (`reticle`), con el suyo |

## `pnpm convert:audio`

Quien añade o sustituye un WAV se encarga de registrarlo, restaurarlo y probarlo en su rama. Los cambios de volumen o del momento de reproducción de un sonido ya incluido no requieren regenerar los WAV.

### 1. Registrar el sonido

Localiza el WAV original en `source-data/original/DATOS/`. El conversor admite PCM sin comprimir a 11.025 o 22.050 Hz, mono o estéreo, y conserva la frecuencia del original. Registra el nombre sin extensión y conecta la reproducción a la acción correspondiente.

| Tipo | Origen dentro de `DATOS/` | Dónde registrarlo |
| --- | --- | --- |
| Efecto | `RECURSOS/SONIDO/WAVE/` | Añade el código y el nombre del archivo a [EFFECTS](../src/audio/effects.ts). Por ejemplo, `PIPA` usa `file: 'PISTOLA'` para `PISTOLA.WAV`. Toda la tabla está ya convertida: lo que aún no suena está en `PENDING_EFFECTS`, y conectarlo es pasar su entrada a `EFFECTS`. |
| Voz de comando | `RECURSOS/SONIDO/WAVE/ESA/` | Comprueba la tabla del juego y actualiza `TABLE` en [voices.ts](../src/audio/voices.ts), que genera `VOICES`. Las frases fuera de la tabla, como `SNMV04`, se omiten. |
| Música | `MUSICA/menu.wav` para el menú, `MUSICA/fracaso1.wav` a `fracaso3.wav` para los avisos y las derrotas, `MUSICA/feliz1.wav` a `feliz3.wav` para la victoria, y `RECURSOS/SONIDO/WAVE/ESA/TENS01.WAV` a `TENS05.WAV` para las misiones | Actualiza `audioNames.music` en [convert-audio.ts](convert-audio.ts) y la importación y reproducción en [music.ts](../src/components/music.ts). Si cambia la ubicación, adapta también `originalAudio` en [audio-processing.ts](audio-processing.ts). |

Actualiza las pruebas que fijan el catálogo cuando cambie la tabla original. [effects.spec.ts](../src/audio/__tests__/effects.spec.ts) comprueba cada asociación entre código y archivo, [voices.spec.ts](../src/audio/__tests__/voices.spec.ts) comprueba las frases y su número, y [GameMenu.spec.ts](../src/components/__tests__/GameMenu.spec.ts) verifica la secuencia musical.

### 2. Restaurar desde los originales

Desde la raíz del worktree en el que haces el cambio, revisa `git status --short -- assets/audio`. El conversor regenera el catálogo completo y elimina los WAV que ya no están registrados. Conserva cualquier trabajo pendiente antes de ejecutarlo.

Se necesita FFmpeg con `afftdn` y la opción `gs`. Las herramientas buscan el ejecutable en `FFMPEG_PATH`, después en `node_modules/.cache/audio-preview/ffmpeg.exe` y finalmente en el `PATH`. Define `COMMANDOS_ORIGINAL` en la misma sesión de PowerShell para que las pruebas también lean los originales. La ruta apunta a la carpeta que contiene `DATOS`.

```powershell
$env:COMMANDOS_ORIGINAL = 'C:\dev\commandos\source-data\original'
pnpm convert:audio
```

El comando lee los originales, procesa todas las pistas en memoria y escribe los WAV directamente en `assets/audio/voices/`, `effects/` y `music/`. `pnpm audio:restore` es un alias. Si falta un original o FFmpeg, corrige la ruta y repite la conversión. Usar un WAV de `assets/audio/` como fuente acumularía filtros.

El juego usa el perfil **Restaurada (2)**. El conversor aplica automáticamente los ajustes de [audio-processing.ts](audio-processing.ts). Mantén esos parámetros al incorporar sonidos. El perfil **Remasterizada (3)** del [comparador](../README.md#comparar-el-audio-con-ffmpeg) añade ecualización y compresión solo para la prueba de escucha.

- Reducción de ruido con `afftdn`, `nr=21`, `gs=4` y `nf=-35` para voces y efectos o `nf=-43` para música.
- Compensación del retardo medido en FFmpeg y conservación de las muestras por canal, los canales y la frecuencia de cada original (11.025 o 22.050 Hz).
- Ajuste al nivel RMS del original con un límite de pico de 0,95 y la misma ganancia en ambos canales. Salida WAV PCM de 16 bits.

### 3. Verificar el resultado

```powershell
pnpm test:unit --run tools/__tests__/convertAudio.spec.ts tools/__tests__/restoredAudio.spec.ts tools/__tests__/audioPreview.spec.ts src/audio src/components/__tests__/GameMenu.spec.ts
pnpm build
git status --short -- assets/audio
```

Comprueba que se ejecutaron las tres comparaciones con los originales de `restoredAudio.spec.ts`. Sin `COMMANDOS_ORIGINAL` se omiten esas comparaciones y se siguen comprobando los nombres y el formato. Prueba la acción en el juego, su volumen, la pausa y la reanudación. Si necesitas escuchar las diferencias, `pnpm audio:preview` genera una selección fija de muestras. Para incluir un sonido nuevo en esa prueba, añádelo a `samples` en [audio-preview.ts](audio-preview.ts).

Revisa los WAV nuevos, modificados y eliminados. Si cambian pistas ajenas a la tarea, comprueba los originales y la versión de FFmpeg. Al versionar el cambio, incluye el código y los WAV generados en `assets/audio/`. Los originales y `audio-preview.local/` quedan fuera de Git.

## Ficheros

- `convert-mission.ts`: el comando.
- `minimap.ts`: `minimap.webp`; `webp.ts`: su codificación.
- `missionTexts.ts`: `texts.json`, con las frases de `objectives-es.json`.
- `png.ts`: codificador PNG RGBA mínimo.
- `atlas.ts`: empaquetado en una página de 2048 px de ancho y como mucho 4096 de alto, para el mapa y para los elementos (los elementos de `MAPA0001` con la explosión de la bomba y los mapas de `MAPA0004`, `MAPA0013` y `MAPA0020` no caben en 2048), con 2 px de borde por imagen. El borde repite la textura en las BMP, para que el suelo en mosaico no tenga costuras, y repite el píxel de borde en las RLE.
- `spriteIndex.ts`: cruce de los nombres de los VOL con los del WAD.
- `elements.ts`: entidades (MIS + MAC) y sus gráficos (ANM + WAD de `ELEM`).
- `convert-ui.ts`: el comando `convert:ui`; `frame.ts`: la franja de arriba del marco y el marco de los verbos; `verbIcons.ts`: recorte, giro, supermuestreo y prolongaciones de los iconos, con sus recetas en `verb-icons.json`.
- `convert-audio.ts`: el comando `convert:audio`.
