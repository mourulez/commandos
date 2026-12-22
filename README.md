# Commandos

Web con **PixiJS v8** para el canvas y **Vue 3** para la interfaz superpuesta. Por ahora es el mapa de la misión 1 de Commandos: Behind Enemy Lines (`MAPA0000`), con desplazamiento y capas de depuración. El agua se ondula, los soldados fuman, recorren sus rutas y patrullan en formación, todos dejan pisadas en la nieve, al tocar a un soldado se ve su cono de visión, y los comandos (boina verde, marine y conductor) se seleccionan con sus retratos, se mueven al tocar la pantalla y tienen su pila de verbos (de momento solo funciona agacharse y levantarse). Todo con las reglas del original, sacadas de su ejecutable ([docs/](docs/)). Todavía no hay detección, alarma ni disparos.

## Requisitos

- Node `^22.18.0 || >=24.12.0`
- pnpm (`npm i -g pnpm`; Node 25+ ya no trae corepack)

## Puesta en marcha

```sh
pnpm install
pnpm dev
```

Abre la URL que muestra la terminal (`http://localhost:5173/`). Abrir `index.html` directamente (`file://`) no funciona, porque los módulos ES necesitan un servidor.

## Comparar el audio con FFmpeg

El juego reproduce la versión **Restaurada** de las voces, los efectos y la música. Los WAV de `assets/audio/` ya están listos para jugar, compilar y ejecutar las pruebas. Al añadir sonidos, [`pnpm convert:audio`](tools/README.md#pnpm-convertaudio) los restaura directamente desde los originales de `source-data/original/`.

La conversión y la comparativa necesitan FFmpeg y los originales. Si estos se encuentran en otro directorio de trabajo, indica en `COMMANDOS_ORIGINAL` la ruta a la carpeta que contiene `DATOS`.

Ejecuta `pnpm audio:preview` y abre `audio-preview.local/index.html` directamente en el navegador. Si ya tienes Vite en el puerto 5174, también puedes abrir [la prueba de sonido](http://localhost:5174/audio-preview.local/index.html). La página incluye diez muestras. Pulsa **Reproducir** y alterna entre **1** (original), **2** (restaurada con reducción de ruido), **3** (remasterizada con ecualización y compresión adicionales) y **4** (experimental con ajustes extremos). Las cuatro versiones de cada muestra tienen el mismo nivel medio.

Con una versión procesada seleccionada, pulsa **D** o **Escuchar la diferencia**. Escucharás el original menos esa versión, incluidos los cambios de timbre y dinámica. El reproductor muestra el ajuste de volumen que aplica a la diferencia para facilitar la escucha (hasta +12 dB). Pulsa de nuevo para volver a la versión completa. Para valorar el ruido de fondo, escucha también las pausas de las voces y las colas de los disparos.

Para regenerar la página necesitas FFmpeg con `afftdn` (opción `gs`), `equalizer`, `areverse` y `acompressor`. Ambos comandos usan `FFMPEG_PATH` si indica la ruta del ejecutable, después buscan `node_modules/.cache/audio-preview/ffmpeg.exe` y por último `ffmpeg` en el PATH. El filtro Restaurada se comparte en `tools/audio-processing.ts`. Los ajustes adicionales de la comparativa están en `tools/audio-preview.ts`. El comparador parte siempre de los originales y solo escribe el HTML local, que Git ignora.

## Probar desde el móvil

El móvil y el ordenador tienen que estar en la misma red.

```sh
pnpm dev --host
```

Vite muestra una línea `Network: http://192.168.x.x:5173/`. Abre esa URL en el móvil. Si no carga, permite Node en el firewall del ordenador para redes privadas.

Para probar la versión compilada:

```sh
pnpm build
pnpm preview --host
```

En el móvil, en vertical aparece un aviso de girar el dispositivo. El botón de arriba a la izquierda, junto al de depuración, pone la app a pantalla completa e intenta fijar la orientación horizontal (en iPhone Safari no existe la Fullscreen API, así que el botón no aparece).

`dist/` usa rutas relativas (`base: './'`), así que se puede servir desde cualquier ruta de cualquier servidor estático.

## Publicación (GitHub Pages)

Cada push a `main` ejecuta [.github/workflows/deploy.yml](.github/workflows/deploy.yml), que pasa lint, tests y build y publica `dist/` en https://mourulez.github.io/commandos/. En *Settings → Pages*, *Source* tiene que estar en **GitHub Actions**: publicar desde la rama sirve el código fuente sin compilar y sale una página en blanco.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `pnpm dev` | Servidor de desarrollo con recarga en caliente |
| `pnpm build` | Type-check + build de producción en `dist/` |
| `pnpm preview` | Sirve `dist/` |
| `pnpm test:unit` | Vitest en modo watch (`pnpm test:unit --run` para una sola pasada) |
| `pnpm lint` | oxlint + ESLint (con `--fix`) |
| `pnpm type-check` | `vue-tsc --build` |
| `pnpm format` | Prettier sobre `src/` |
| `pnpm convert:mission 0000` | Regenera `assets/missions/0000/` desde `source-data/original` (ver [tools/README.md](tools/README.md)) |
| `pnpm convert:ui` | Regenera `assets/ui/` (retratos, marcos, barra de energía e iconos de los verbos) desde `source-data/original` |
| `pnpm convert:audio` | Restaura las voces, los efectos y la música en `assets/audio/` |
| `pnpm audio:preview` | Genera la comparativa de audio en `audio-preview.local/` |

## Estructura

```
assets/        assets generados (en git)
docs/formatos/ formatos de ficheros del juego: confirmado y abierto
docs/motor/    gameplay del ejecutable: simulación, navegación, agua, soldados, patrullas, pisadas, vista, comandos, verbos, voces
source-data/   datos de origen sin procesar (fuera de git)
tools/         scripts offline
src/
  formats/     parsers puros (MIS, MAC, VOL, SEC, WAD, ANM, interfaz), compartidos por el visor y tools/
  audio/       voces de los comandos (reglas del juego + Web Audio)
  sim/         simulación en TypeScript puro: tick fijo, personajes, verbos, soldados, patrullas, pisadas, agua, vista
  engine/      todo lo de Pixi, sin dependencias de Vue
  bridge/      bus de eventos tipado entre el canvas y la interfaz
  components/  PixiCanvas, DebugPanel, FullscreenButton, RotateDeviceOverlay, retratos y verbos
  stores/      stores Pinia de la interfaz
```

## Visor

Arrastra para moverte (con uno o varios dedos). Cada píxel del mapa se pinta como un bloque nítido (filtrado `nearest`) de un número entero de píxeles de pantalla: el más cercano a mostrar las 721 filas de mapa que muestra el juego a 1024×768 (768 menos la barra superior), subido si hace falta para que el mapa no deje bandas a los lados y para que un píxel del mapa no sea más pequeño que un píxel CSS. En una pantalla táctil, donde el píxel CSS es físicamente más pequeño, mide al menos 4/3 de píxel CSS, aunque no sea un número entero de píxeles de pantalla (3,5 en un Android con densidad 2,625). Entonces el mapa se pinta con `nearest` a la escala entera siguiente en un canvas más grande que la pantalla y el navegador lo reduce con filtrado lineal (*sharp bilinear*): bloques iguales y nítidos, con el borde suavizado como mucho un píxel. El juego no tiene zoom, pero aquí se puede pellizcar con dos dedos o, en escritorio, usar la rueda: alejar hasta que el mapa cubre justo la pantalla (sin bandas) y acercar hasta 1,5 veces esa escala inicial. Mientras se pellizca algunos bloques pueden salir desiguales; al levantar los dedos el canvas se repinta a la resolución que los deja iguales. Toca el mapa para mandar andando a los comandos seleccionados, y toca dos veces para que corran; si hay varios, van todos al mismo punto, como en el original.

**Los comandos** ([comandos.md](docs/motor/comandos.md)): abajo a la izquierda hay una pila con un retrato por comando de la misión, en su marco y con su barra roja de energía (llena: aún no hay daño). El seleccionado pasa del blanco y negro al color con la animación del original. Una pulsación corta en el retrato o en el cuerpo del comando lo selecciona solo a él; una larga lo añade a la selección. Al seleccionarlo, la cámara viaja hasta él sin cambiar el zoom ni enseñar bandas.

**Los verbos** ([verbos.md](docs/motor/verbos.md)): abajo a la derecha, en espejo, la pila de verbos del seleccionado, los que le da la misión con los iconos del original: postura, pistola y mano abajo, y encima los suyos (cuchillo, señuelo, arpón, metralleta, botiquín…), con su contador cuando lo tienen. Con varios seleccionados, solo la postura, la pistola y la mano. La postura se ejecuta al tocarla (agacharse ↔ levantarse); los demás se arman con un toque y el siguiente toque en el mapa es su orden. De momento solo funciona la postura: los demás terminan sin efecto y el panel de depuración los apunta como «pendiente».

**Las voces** ([voces.md](docs/motor/voces.md)): al seleccionar a un comando solo, dice su frase de selección, y al mandarlo andar, una de sus frases de orden, en el mismo orden que el original y nunca dos voces a la vez (al correr no habla). El navegador no deja sonar nada hasta la primera pulsación.

En el mapa se mueve lo mismo que en el juego, a 20 ticks por segundo:

- **El agua** ondula su textura en cada tick ([agua.md](docs/motor/agua.md)).
- **Los soldados quietos** (`BANPE2`) fuman de vez en cuando ([soldados.md](docs/motor/soldados.md)).
- **Los soldados con ruta** (`BAP2`) la recorren a su velocidad, con sus esperas y sus giros, y **las patrullas** (`.PATRULLAS`) siguen al cabo en formación ([patrullas.md](docs/motor/patrullas.md)).
- **Las pisadas**: quien lleva `AcPisar` deja marcas en la nieve, que se desvanecen ([pisadas.md](docs/motor/pisadas.md)).
- **El cono de visión** (el ojo del original): tocar a un soldado enseña su cono, recortado por el SEC como en el juego y pintado sobre los píxeles del mapa con sus dos verdes; tocarlo otra vez lo quita y tocar a otro lo cambia. Solo se ve: aún no detecta a nadie ([vision.md](docs/motor/vision.md)).

El botón de capas (arriba a la izquierda) abre el panel de depuración:
- capas: contornos VOL, navmesh SEC, obstáculos CHOQ, tiles ocultos, información del tile que toques, entidades, marcadores de entidad, ruta del comando, pisadas y agua animada;
- la simulación: pausa, un tick cada vez y velocidad;
- el estado del comando.

Las reglas de arquitectura están en [CLAUDE.md](CLAUDE.md).
