# CLAUDE.md

Juego web: **PixiJS v8** pinta el canvas y **Vue 3** la interfaz superpuesta. Ahora mismo son los mapas de las misiones 1 (`MAPA0000`) y 2 (`MAPA0001`), con el mismo código y capas de depuración. Se abre en el menú de inicio, y «Nueva partida» carga la 1; `?nivel=2` en la URL entra directamente en la 2 (con un valor que no sea un nivel, en la 1; `LEVELS` en `src/engine/map/missionAssets.ts`), y `?debug=1` enseña el panel de depuración. En los dos:
- los comandos de la misión (boina verde, marine y conductor; en la 2, también el francotirador y el zapador) se seleccionan con su retrato o tocando su cuerpo (corta: solo ese; larga: se añade) y se mueven al tocar la pantalla, con la velocidad y las reglas de paso del original;
- una pila de retratos abajo a la izquierda, con la animación de selección y la barra de energía del original (un comando muerto enseña su retrato de muerto y ya no se puede seleccionar);
- una pila de verbos abajo a la derecha, en espejo: los que da el MIS a cada comando (`.INTERFACE`), con los iconos del original y su contador. Funcionan la postura (agacharse ↔ levantarse), camuflarse (el boina verde se entierra en la nieve, se ve a media transparencia y su único verbo es deshacerlo), el traje de buzo (el marine bucea por el agua, con su sonido), el señuelo (el boina verde lo suelta delante, lo enciende y lo apaga, y lo recoge con la mano), la balsa (el marine la recoge con la mano, plegándola, y la vuelve a desplegar en el agua, con sus animaciones), la bomba de tiempo (en la 2, el zapador la deja delante, hace tic-tac y a los 10 s explota, deja un boquete y mata a todo el que esté a menos de 200 más su radio y lo alcance, comandos incluidos, y hace explotar las otras bombas y los barriles; recogerla con la mano la desarma), el cepo (en la 2, el zapador lo deja delante y lo recoge con la mano; el soldado que lo pisa cae muerto), el cuchillo (el boina verde o el marine persiguen al soldado tocado y lo apuñalan), la pistola (desenfunda y, mientras está fuera, cada toque en el mapa es un tiro: a quien esté bajo el dedo o al suelo, con fogonazo, polvo donde falla, alcance de 300, línea de tiro contra el SEC y los troncos, 40 de daño y sin gastar munición) y la metralleta del conductor (igual, con alcance de 400: cada tiro es una ráfaga de cinco balas en abanico de 20° que sigue al blanco que anda, con su fogonazo y su sonido; cada bala levanta un polvo que durante 9 ticks hiere con 100 al primero que lo toca, sea del bando que sea: personas, barriles, bombas, el camión y la balsa; gasta 4 por ráfaga, 25 ráfagas con 100, y sin munición la guarda); el toque con un arma fuera deja en el mapa, en lugar de la marca de destino, el cursor de su arma del original (**nuestro**: con el dedo no hay cursor): donde se puede disparar, la pistola o la mira, mientras dura ese tiro; donde no, por el alcance o por la línea, la pistola o la mira tachadas, hasta el siguiente tiro de ese comando, hasta que deja de estar seleccionado o guarda el arma; tocar el verbo otra vez la guarda ([docs/motor/disparo.md](docs/motor/disparo.md)); mientras dura uno de ellos, la pila es solo ese verbo, como en el original (las armas no: dejan ver los demás); la mano solo hace algo sobre el señuelo, la balsa, los barriles, las bombas, el cepo y los cuerpos; los demás se arman y se mandan, pero son *stubs* que terminan sin efecto ([docs/motor/verbos.md](docs/motor/verbos.md));
- el boina verde escala los muros que marca el SEC (en la 1 y en la 2; es el único con `.ESCALAMUROS SI`): tocando la cara del muro va a su pie, se gira y sube o baja con las fases, las animaciones y las voces del original; mientras dura, su pila no cambia (**nuestro**: el original pone `IT_PIOLET` de verbo en marcha) y cada toque en el mapa es de la escalada, no un punto en el suelo: uno por debajo de él en pantalla lo hace bajar y uno por encima, subir; el toque que escala deja en el mapa, hasta que acaba la escalada, el cursor del piolet del original (`C_PICO.RLE`, **nuestro**: con el dedo no hay cursor), y entonces no sale la marca de destino; un toque mientras va al muro lo anula; arriba anda por lo alto del muro, porque el toque busca la superficie que se ve bajo el dedo ([docs/motor/escalar.md](docs/motor/escalar.md));
- en la 2, las escaleras de mano: la del muro largo empieza recogida en lo alto y el boina verde la desenrolla tocándola desde arriba, con su animación; la del andamio, pintada en el mapa, empieza desenrollada; cualquier comando sube o baja por una desenrollada tocándola (va a su pie o a lo alto, la que le toque, y trepa con las fases y las animaciones de escalar, con la misma marca de la mano que al subir a un vehículo); mientras sube, como al escalar, su pila no cambia ([docs/motor/escalar.md](docs/motor/escalar.md#8-las-escaleras-de-mano));
- el boina verde coge un barril con la mano o tocándolo (para otro comando, tocar el barril es solo un punto al que ir), lo lleva andando y lo suelta delante al mandarle un verbo ([docs/motor/objetos.md](docs/motor/objetos.md));
- las explosiones son todas la misma, con su tipo de impacto, su radio y su potencia, y llegan a quien alcanza su línea sobre el SEC: no llegan a quien no está en la física del original (el que va en un vehículo, el camuflado, los cuerpos); el barril estalla con un tiro, con la bomba o con otra explosión (radio 100, mata a quien pille y deja boquete); las casas, los árboles y lo que el MIS marca (la radio de la 1, el depósito de la 2) que toca una explosión arden con las llamas del original, cambian sus teselas por sus ruinas y hacen su propia explosión, que sigue la cadena; cuando cae una casa, mueren los soldados que estaban dentro de la casa del MIS unida a ella (`acCasaLogica`) y ya no entra nadie; el camión revienta con 30 tiros, una bomba o la explosión de un barril (los de dentro siguen vivos): se para, hace su explosión (radio 200), arde con sus llamas y queda en sus restos; las casas lanzan los escombros de su material (los del `EXTRAINFO` del VOL), que vuelan, botan contra el suelo y las paredes del SEC y se van, y el camión los suyos, que se quedan y sueltan chispas mientras vuelan; las llamas y los escombros se pintan ordenados con el mapa y los personajes, cada uno con su volumen del original; la bomba sacude la pantalla ([docs/motor/explosiones.md](docs/motor/explosiones.md));
- quien muere (apuñalado, de un tiro, por una explosión o en el cepo) cae con la animación del original, deja de ver, de andar y de dejar pisadas, y queda un cuerpo, que se atraviesa, sobre un charco de sangre; el boina verde coge los cuerpos con la mano, los lleva a cuestas, sin correr, y los suelta al mandarle un verbo ([docs/motor/muerte.md](docs/motor/muerte.md));
- se mueve arrastrando y se hace zoom pellizcando con dos dedos o, en escritorio, con la rueda (el zoom no es del original);
- el agua se ondula;
- los soldados hacen su vida en calma: fumar, recorrer rutas y patrullar en formación; en sus órdenes directas rodean, con el motor del original, los troncos, los barriles y los cepos que tocan;
- los comandos que saben suben a la balsa desplegada tocándola (el marine, de piloto, también buceando: va buceando hasta ella, al tocarla sale del agua y sube; los demás, en las otras plazas, sentados con su animación; con varios seleccionados suben todos los que saben, **nuestro**: el original manda a cada uno al punto; el toque que sube, como el que coge un barril, deja en el mapa, hasta que han subido o se cancela, la mano animada del cursor de usar del original, `C_USAR1.RLE` y `C_USAR2.RLE`, en lugar de la marca de destino, **nuestro**: con el dedo no hay cursor): el piloto rema hasta donde se toque, con los remos, la inercia y el sonido del original, y deja estela; con alguien dentro no se pliega; un tiro o una explosión le llegan a los de dentro repartidos (al piloto solo si va solo); vacía, o con todos muertos, se pincha, ya no sube nadie y en agua profunda se hunde a media transparencia; toma el bando del que sube; mientras van subidos, su pila es el verbo **nuestro** `BARCA` (con el icono de la balsa: bajar a la orilla más cercana, o «imposible» si no hay; con varios seleccionados en la misma balsa, baja a todos) y, del marine, el traje de buzo, que lo tira al agua buceando ([docs/motor/vehiculos.md](docs/motor/vehiculos.md#la-balsa-subir-remar-y-bajar));
- el conductor sube al camión tocándolo (con la misma marca; como en el original, el camión se toca en la caja `.BOXSELECCIONREL` de su macro, alrededor de su punto, y lo demás, personajes y objetos, por el rectángulo de su sprite, y gana el de más delante, [docs/motor/navegacion.md](docs/motor/navegacion.md#qué-hay-bajo-el-toque-observado)) y lo conduce hasta donde se toque, con el motor (y su sonido), la inercia, el giro limitado por lo que avanza y la marcha atrás del original; los demás suben detrás; dentro no se les ve ni se les pinta, y su pila es el verbo **nuestro** `CAMION` (con el icono del camión: bajar fuera del casco); en la 2, el camión llega por la carretera con su conductor alemán, que aparca, se baja y se mete en el búnker ([docs/motor/vehiculos.md](docs/motor/vehiculos.md#el-camión));
- los comandos entran en las casas tocándolas (las de tipo casa del MIS, en pie y con plaza; con la misma marca, y la casa se toca en su `.BOXSELECCIONREL`): van a su `XYZENTRADA`, esperan la puerta 5 ticks y entran; dentro no se les ve ni se les pinta, no les llegan tiros ni explosiones (sí la casa que cae), y su pila es el verbo **nuestro** `CASA` (con el icono de la casa de junto a la garita de la 1: salir por `XYZSALIDA` tras otros 5 ticks, o «imposible» si no hay suelo; con varios seleccionados en la misma casa, saca a todos) ([docs/motor/casas.md](docs/motor/casas.md));
- el nido de ametralladora (en la 1, `AMETRALLADORA2`; en la 2, `METR_NORTE` y `METR_ESTE`) lleva sentado a su artillero alemán con el cerebro del original: al ver a un comando que se mueve dentro de su `.RANGOVISION` grita «¡alto!», gira el arma (no más de su `GIRO`) y suelta ráfagas de 10 balas adelantadas a su paso, con los fogonazos `RAFAGANIDO` y `DISPARONIDO`, la animación de disparar y el sonido de la ametralladora; si el comando se le acerca a menos de 100, se baja y le dispara con el fusil; ante un cuerpo grita «¡un muerto!» y «¡alarma!»; un tiro o una explosión sobre el nido le llegan a él, y se le puede disparar o acuchillar; muerto, solo el conductor (el único con `ARMA_ESTATICA`) puede tomar el arma tocándola: sentado, cada toque en el mapa gira el nido hacia ahí y suelta una ráfaga (balas de 400 de alcance que dan 100 al primero de su línea), y su pila es el verbo **nuestro** `NIDO` (con el icono del conductor en el nido: dejar el arma) ([docs/motor/nido.md](docs/motor/nido.md));
- en la 2, la lancha patrullera recorre su ruta río arriba y abajo, en bucle, con el motor (y su sonido), la inercia y el casco contra las orillas del original, con su estela sobre el agua y con su cono girando; al ver a un comando a pie (en la balsa no) lo sigue con el cono, para el motor y la ruta, gira su torreta 5° por tick hacia él y le suelta ráfagas de 9 balas a lo alto, con los fogonazos `DISPAROVEHICULOS` en sus dos cañones y el sonido de su metralleta, cuyo polvo hiere con 30 solo a los comandos; muerto o perdido de vista, vuelve a su ruta ([docs/motor/vehiculos.md](docs/motor/vehiculos.md#el-ataque-de-la-lancha-acclancha-observado));
- el polvo de todos los tiros que fallan suelta chispas del color del suelo (agua, nieve u otro), como en el original; la bala de la metralleta de un soldado acaba a los pies de su blanco y hiere con su polvo (30) solo a los comandos;
- todos los que llevan `AcPisar` dejan pisadas en la nieve;
- al tocar a un soldado vivo se ve su cono de visión (el ojo del original), con el color de alerta si ve a un comando;
- los soldados ven con las reglas del original: a quien va agachado, solo a la mitad del rango; los troncos y las paredes tapan; al camuflado no se le ve, y al que bucea tampoco, salvo si ya lo veían al sumergirse (entonces, a la mitad del rango, hasta que lo pierden de vista); y un comando visto ya no puede camuflarse ([docs/motor/vision.md](docs/motor/vision.md));
- los `BAP2` y `BANPE2` tienen el cerebro del original ([docs/motor/soldados.md](docs/motor/soldados.md)): al ver a un comando que se mueve se giran, gritan «¡alto!», paran su ruta o dejan de fumar y le disparan con el fusil (quietos, con su recarga, 30 de daño, y solo aciertan si lo ven); mientras le apuntan, la cabeza le sigue; si lo pierden, guardan el arma, preguntan «¿quién va?», van a donde apuntaron, escanean a cuatro lados y vuelven al punto de su ruta (los `BANPE2`, a su sitio); al ver un cuerpo gritan «¡un muerto!», van a mirarlo, escanean a cuatro lados y gritan «¡alarma!»; los `BANPE2` y el `BANPE1`, de centinela, vuelven a su sitio y a su ángulo si se mueven;
- en la 2, los `BAP1` y el `BANPE1` tienen el cerebro de los soldados antiguos del original: igual con el comando que se mueve, pero si lo pierden disparan un momento al suelo donde apuntaban, preguntan «¿quién va?» y escanean donde están; un cuerpo lo miran desde donde están, gritan «¡alarma!», dan media vuelta y vuelven a la calma; una pisada la siguen con la cabeza y luego se giran hacia ella;
- los comandos dejan en la nieve un rastro lógico que no se ve, y el soldado que ve una pisada cerca va hasta ella y sigue un poco en la dirección del rastro; escaneando en la nieve, va tras otra pisada del último comando que vio;
- los comandos hablan como en el original al seleccionarlos solos, al mandarlos andar, al camuflarse o bucear, con el señuelo, con el cuchillo y los cuerpos, con la pistola y al escalar; los únicos efectos de sonido son el del buzo, el del señuelo encendido, el del motor de la lancha y del camión, el de los remos de la balsa, los de coger y soltar un barril, el tic-tac y la explosión de la bomba, del barril y del camión, el derrumbe y el fuego de las casas y el fuego del camión, el del cepo al saltar, el del disparo de pistola, el de la ráfaga de la metralleta del conductor, los del fusil y la metralleta de los soldados, el de la ametralladora del nido, el de la metralleta de la lancha, el del soldado acuchillado y el del herido, y las voces de los soldados («¡alto!», cargar el fusil, «¿quién va?», «¡un muerto!» y «¡alarma!»).

Las misiones 1 y 2 se ganan y se pierden con las reglas del original ([docs/motor/mision.md](docs/motor/mision.md)): en la 1, volar la radio con los tres vivos; en la 2, volar el depósito y llevar a los cinco en el camión a la salida. Aún no hay pantallas de final: con `?debug=1` se ve en el panel.

Los soldados sueltos oyen los disparos, las explosiones, los gritos y el señuelo (`src/sim/hearing.ts`; con `?debug=1`, la capa «Ruidos y quién los oye») y reaccionan como en el original: los `BAP2` y `BANPE2` van corriendo al ruido o, si conocen a quien lo hizo, a donde está su objetivo, escanean a cuatro lados y vuelven andando; los `BAP1` y el `BANPE1` se giran hacia él y escanean donde están. El artillero del nido oye, pero todavía no reacciona; la lancha y las patrullas, tampoco. Aún no hay alarma general (el «¡alarma!» es solo la voz), y las patrullas ven pero no reaccionan.

## Fidelidad al original

**Ante la duda, el juego es idéntico al original** (decisión del usuario): reglas, tiempos, textos, voces y comportamiento. Las únicas excepciones son la experiencia de uso (tocar en lugar de ratón, menús, pantallas adaptadas al móvil) y lo que el usuario haya decidido expresamente, que se marca como **nuestro**. Si algo del original aún no se puede hacer porque falta otra pieza, no se inventa un sustituto: se adelanta esa pieza o se deja como estaba, y se apunta.

## Stack

- Node `^22.18.0 || >=24.12.0`, pnpm.
- Vue 3 + TypeScript + Pinia, generado con `create-vue` (Vite, Vitest + jsdom, ESLint flat config + oxlint, Prettier).
- PixiJS v8 (`pixi.js`), `mitt` para el bus de eventos.

## Documentación actualizada: Context7 obligatorio

- **Antes de escribir código que use la API de una librería** (PixiJS, Vue, Pinia, Vite, Vitest, ESLint, mitt), consulta su documentación actual en Context7. No te fíes de APIs que recuerdes de versiones anteriores, sobre todo en PixiJS, porque v8 cambió mucho respecto a v7.
- Si Context7 y lo que recuerdas no coinciden, manda Context7. Si Context7 no cubre algo, dilo en lugar de suponer.

## Estructura

```
assets/          assets generados → SÍ van a git (pnpm convert:mission <id>, pnpm convert:ui, pnpm convert:audio)
docs/formatos/   formatos de ficheros del juego: confirmado y abierto (ejecutable.md: cómo contrastarlos con Commandos.exe)
docs/motor/      gameplay del ejecutable, simulación y navegación
source-data/     datos de origen sin procesar → fuera de git (salvo su README)
tools/           scripts Node/TS offline (node tools/x.ts, tsconfig.tools.json)
src/
  main.ts        createApp + createPinia
  App.vue        capas: PixiCanvas, capa de interfaz, RotateDeviceOverlay
  style.css      estilos globales
  components/    GameMenu.vue + MenuText.vue (menuGrid.ts), music.ts (música del menú y de misión), missionPreload.ts (lo que la interfaz carga antes de jugar), PixiCanvas.vue, DebugPanel.vue, FullscreenButton.vue, RotateDeviceOverlay.vue, SquadPortraits.vue + PortraitCard.vue (squad.ts: sus reglas), VerbStack.vue + VerbCard.vue (verbs.ts)
  stores/        stores Pinia de la interfaz (sintaxis setup)
  bridge/        bus.ts: eventos tipados canvas ⇄ interfaz
  engine/        todo lo de Pixi (index.ts = createEngine, scenes/, map/, game/)
  audio/         voces y efectos: voices.ts (tabla y reglas del juego, puro), effects.ts (efectos y atenuación, puro), webVoicePlayer.ts (Web Audio), speech.ts (lo que usa el motor)
  sim/           simulación en TypeScript puro: bucle de paso fijo, mundo (world.ts: estado, API y orden del tick; world/: sus reglas, en verbs/, impacts/, soldiers/, vehicles/, walking/, houses.ts…), missions/ (lo propio de cada misión), mission.ts y score.ts (objetivos, finales y puntuación), nav/ (A* sobre el SEC), verbos (catálogo, kit, árbitro de acciones), soldados, patrullas, pisadas, agua, vista
  formats/       parsers puros de los formatos del juego (MIS, MAC, VOL, SEC, WAD, ANM, STR), entidades, interfaz (verbos de cada comando) y acciones del MIS modeladas y sin modelar (actions.ts)
```

`src/formats` (y `src/audio/voices.ts` y `effects.ts`) lo usan el visor y `tools/`, que lo ejecuta Node sin compilar: sin dependencias, sin alias `@/`, imports relativos con extensión `.ts` y solo sintaxis borrable (nada de `enum` ni de propiedades en parámetros del constructor).

`src/sim` no conoce el render ni la interfaz: no lee el reloj ni el DOM, recibe órdenes y avanza ticks. ESLint (`app/sim-is-pure`) le prohíbe importar `pixi.js`, `vue`, `pinia`, `@/engine`, `@/bridge`, `@/components` y `@/stores`. El motor la conduce desde `src/engine/game/`. Los módulos de `src/sim/world/` son funciones que reciben el mundo y no guardan estado; fuera de `src/sim` solo se importa `@/sim/world`. Todo el estado de la simulación son datos en `World`, `Unit` o los objetos, ni variables de módulo ni clausuras: un campo nuevo se clasifica en `src/sim/world/save/`, un comportamiento guarda lo suyo en `Behaviour.memory`, y se sube `SAVE_VERSION` si cambia el formato ([docs/motor/guardado.md](docs/motor/guardado.md)). Los ruidos y los eventos de misión tienen su canal dentro de la simulación ([docs/motor/ruidos-eventos.md](docs/motor/ruidos-eventos.md)).

Los tests van junto al código, en carpetas `__tests__/` (convención de `create-vue`).

## Formatos y ejecutable original

- Lo que se sabe de cada formato vive en `docs/formatos/<formato>.md`, separado en confirmado, supuesto y abierto.
- Para confirmar una suposición se puede analizar `Commandos.exe` con el MCP de REA y Ghidra. Método, configuración y direcciones conocidas: [docs/formatos/ejecutable.md](docs/formatos/ejecutable.md). Distingue lo que hace el código (observado) de lo que se deduce.

## Reglas Vue + Pixi

1. **Vue no gestiona objetos de Pixi.** Ni `Application`, ni `Container`, ni `Sprite` entran en `ref`, `reactive` o en Pinia. Si un componente necesita guardar la referencia, usa `shallowRef` o una variable normal (no reactiva). `markRaw` solo marca la raíz, así que no lo uses como solución general.
2. **Pixi vive en `src/engine`, sin dependencias de Vue.** API pública: `createEngine(host: HTMLElement): Promise<Engine>`, con `engine.canvas` y `engine.destroy()` (idempotente). ESLint (`no-restricted-imports`) prohíbe importar `vue`, `pinia`, `.vue`, `@/components` y `@/stores` desde `src/engine/**`.
3. **Ciclo de vida en un único componente, `PixiCanvas.vue`:** obtiene el host con `useTemplateRef`, crea el motor en `onMounted` y añade `engine.canvas` al host; lo destruye en `onUnmounted`. En v8 la configuración va en `app.init()`, no en el constructor. `app.destroy()` lanza un error si `init()` no ha terminado: el componente guarda la promesa, espera a que se resuelva antes de destruir y no añade el canvas si ya está desmontado.
4. **HMR:** Vue vuelve a montar el componente al editar el `.vue`. `src/engine/index.ts` se autoacepta para que su `import.meta.hot.dispose` destruya los motores vivos, y después llama a `invalidate()` para que `PixiCanvas` se vuelva a montar con el código nuevo. Vite solo ejecuta `dispose` en el módulo que acepta la actualización. No dejes canvas ni tickers duplicados.
5. **Comunicación por el bus tipado** de `src/bridge/bus.ts` (`mitt` + `BridgeEvents`). La interfaz y el motor no se importan entre sí: ESLint prohíbe importar `@/engine` fuera del motor, salvo en `PixiCanvas.vue` y en los tests. Eventos nuevos: añádelos a `BridgeEvents` (`ui:*` los emite Vue, `engine:*` el motor).
6. **Capas:** el canvas ocupa la pantalla y la interfaz va encima con `position: absolute`. La capa de interfaz tiene `pointer-events: none` y solo los controles reactivan `pointer-events: auto`.
7. **Tamaño:** `init({ resizeTo: host, autoDensity: true, resolution: devicePixelRatio, roundPixels: true })`: un píxel del canvas por píxel de pantalla. Las texturas usan filtrado `nearest` y la cámara pone un número entero de píxeles del canvas por píxel del mapa (`src/engine/map/camera.ts`), así que cada píxel del mapa es un bloque nítido del mismo tamaño. En pantalla táctil, o con el zoom del jugador, la escala puede ser fraccionaria: la cámara calcula una `resolution` mayor que `devicePixelRatio`, el visor se la pone al renderer (en un pellizco, solo al levantar los dedos, porque cambiarla reasigna el canvas) y el navegador reduce el canvas con filtrado lineal (*sharp bilinear*). La relación real del dispositivo se lee de `window.devicePixelRatio`, no de `renderer.resolution`. `resizeTo` con un elemento solo escucha el `resize` de `window`, así que el motor añade un `ResizeObserver` que llama a `app.queueResize()`. Recoloca el contenido en `app.renderer.on('resize', (w, h) => …)` (píxeles CSS), nunca en un listener propio de `window`.
8. **Pausa:** la interfaz no toca el ticker ni la simulación. El store `ui` emite `ui:pause` / `ui:resume` por el bus y el motor para la simulación; el ticker sigue, para que la cámara y "+1 tick" se vean. Al recibir `engine:ready`, los stores vuelven a mandar su estado (capas, pausa, velocidad). La selección, la postura, los verbos y el verbo armado de cada comando son del motor: los informa con `engine:squad`, `engine:verbs` y `engine:unit-status` (`null` sin ninguno seleccionado); lo del mundo (tick, último tiro) va en `engine:sim-status` y el soldado del ojo en `engine:watched`; los finales y avisos de la misión, una vez cada uno, en `engine:mission`, y los objetivos en `engine:objectives`; la interfaz solo manda `ui:select` y `ui:verb`.
9. **Menús, pausa y carga:** `App.vue` lleva la sesión (cada partida o reinicio es un `PixiCanvas` nuevo), el menú y la pausa automática al ocultarse la página o perder el foco, de la que solo se sale con «Continuar». `ui:pause` para la simulación y suspende las voces y los efectos con su reloj; `ui:pause-menu` congela además la cámara y suelta los toques. Nada empieza hasta que está todo cargado: el motor emite `engine:prepare` con el mundo ya montado, la interfaz registra ahí sus cargas (`useMissionPreload`) y solo después salen `game.start()` y `engine:map-loaded`; si algo falla (también si el motor no arranca), o los sonidos y la interfaz tardan más de 120 s, `engine:map-error` y «Reintentar».
10. **Contexto WebGL:** Pixi recupera solo las texturas que vienen de una imagen. Lo que se pinta en una `RenderTexture` hay que volver a pintarlo en `webglcontextrestored` (`bakedLayer.ts`, `visionLayer.ts`).
11. **Stores de Pinia en sintaxis setup** (`defineStore('id', () => { … return { … } })`), devolviendo todo el estado.

## Móvil

- Viewport con `viewport-fit=cover` y sin zoom del usuario. `touch-action: none` y `overscroll-behavior: none` en el canvas; márgenes de la interfaz con `env(safe-area-inset-*)`.
- `FullscreenButton` solo aparece si `document.fullscreenEnabled`. Al entrar intenta `screen.orientation.lock('landscape')` dentro de `try/catch`. Va arriba a la derecha en los menús de inicio y de pausa; en la partida, arriba a la izquierda, solo está el botón que abre la pausa (y el panel de depuración con `?debug=1`).
- Las pilas de retratos y de verbos tienen el mismo tamaño (`stackScale` en `src/components/squad.ts`): como mucho 4/3 de px CSS por píxel en táctil y 2 en escritorio, en píxeles de dispositivo enteros; si no caben 7 verbos, la escala fraccionaria que los llena, con el pixel art en *sharp bilinear* (`src/components/sharp.ts`, como el mapa). Márgenes de 12 px o los seguros.
- `RotateDeviceOverlay` tapa la app en `(orientation: portrait) and (pointer: coarse)`: es el respaldo para donde no funciona el bloqueo de orientación.
- Sin PWA, sin manifest, sin service worker.

## Menús (decisiones de producto)

- **Inicio:** Nueva partida (misión 1), Cargar partida, Opciones. **Pausa:** Continuar, Guardar partida, Cargar partida, Opciones, Reiniciar nivel, Menú principal. En ese orden. Guardar y cargar se ven atenuados e inactivos: aún no hay partidas guardadas.
- Reiniciar y salir piden confirmación, con «Cancelar» preseleccionado. Continuar sigue con el mismo motor; reiniciar conserva el nivel; salir al inicio quita `nivel` de la URL.
- **Opciones:** solo Música y Sonidos (voces y efectos juntos, a propósito), ON/OFF. Se guardan en `localStorage`, como la preferencia de pantalla completa.
- **Pantalla completa:** al empezar o continuar se pide si el jugador la prefiere (por defecto, solo en táctil). Si el navegador la deniega, la partida sigue y no se vuelve a pedir; reiniciar no la fuerza.
- **Teclado:** P o Esc abren la pausa, las flechas y Enter recorren y activan las opciones, y Esc vuelve atrás recuperando el foco.
- **Aspecto:** texto centrado en Saira Stencil One sobre el fondo del logotipo, sin cajas. Las letras se rasterizan con antialiasing a la resolución lógica del juego y se amplían con la misma escala que la cámara (`MenuText.vue`, `menuGrid.ts`, `src/bridge/pixelScale.ts`): no hagas otro renderizador. En 800 × 360 cada opción de la pausa mide 44 px CSS de alto.
- La versión, abajo a la derecha, es `0.xxx`, con el número de commits (`vite.config.ts`); por eso el despliegue clona el historial entero.
- Sin probar en un móvil físico: cambiar de aplicación y bloquear el teléfono durante la partida.

## Al añadir o actualizar audio

Sigue la [guía de audio](tools/README.md#pnpm-convertaudio). Si una tarea añade o sustituye un WAV, registra su uso, ejecuta `pnpm convert:audio` en la rama de trabajo y verifica la duración y los canales con `COMMANDOS_ORIGINAL` definido (`C:\dev\commandos\source-data\original`; sin ella, los tests que comparan con los originales se omiten). Aplica el mismo procedimiento si incorporas WAV sin procesar de otra rama.

El juego usa el perfil **Restaurada** de `tools/audio-processing.ts`. Genera los WAV de `assets/audio/` desde los originales de `source-data/`. Evita copiar WAV a mano, volver a filtrar los ya restaurados o aplicar los perfiles alternativos del comparador.

## Comandos

```sh
pnpm dev                # desarrollo (--host para abrirlo desde el móvil)
pnpm build              # type-check + build en dist/
pnpm preview            # sirve dist/ (--host para el móvil)
pnpm test:unit --run    # Vitest, una pasada (sin --run se queda en watch)
pnpm lint               # oxlint + ESLint, ambos con --fix
pnpm type-check         # vue-tsc --build
pnpm format             # Prettier sobre src/
```

Antes de dar algo por terminado: `pnpm type-check`, `pnpm lint`, `pnpm test:unit --run` y `pnpm build` en verde.

## Trabajo pendiente y agentes

- [to-do.md](to-do.md) es la lista oficial de lo que falta. `/pm` abre el manual del project manager ([.claude/skills/pm/SKILL.md](.claude/skills/pm/SKILL.md)), que reparte esas tareas entre los agentes de `.claude/agents/` (`investigador`, `implementador`, `revisor`). Por dónde va, en [docs/pm/estado.md](docs/pm/estado.md).
- Las copias de los agentes viven en `.claude/worktrees/` (fuera de git) y salen del último commit de la rama en la que está el PM (`worktree.baseRef` en `.claude/settings.json`).
- `COMMANDOS_ORIGINAL` lleva la ruta de los datos originales. En cada máquina se define en `.claude/settings.local.json` (fuera de git).

## Git

- `assets/` **sí** se versiona. Si empieza a pesar mucho, propón Git LFS antes de activarlo.
- `source-data/` **no** se versiona (solo su README). `node_modules/` y `dist/` tampoco.
- Trabaja en ramas locales y con commits pequeños.
- **A GitHub (`origin`) solo se sube `main`**, que es la rama por defecto. Las ramas de trabajo no se suben nunca.

## Comando "consolida"

Cuando el usuario diga **"consolida"**:

1. Haz commit de todos los cambios pendientes de la sesión en la rama de trabajo. Si hay cambios de naturaleza distinta, sepáralos en commits pequeños con mensajes descriptivos.
2. Borra el fichero `.md` de spec con el que se ha trabajado o que se ha generado en esa sesión (p. ej. `prompt-*.md` en la raíz). Nunca borres `CLAUDE.md`, `README.md`, `to-do.md`, `docs/pm/estado.md` ni los README de las carpetas. Si no está claro cuál es la spec, pregunta antes de borrar.
   - Si la spec estaba versionada, el borrado va en su propio commit.
   - Si no estaba versionada, el borrado es definitivo, porque no queda copia en git.
3. Integra la rama de trabajo en `main`, con fast-forward si es posible (`git checkout main && git merge --ff-only <rama>`). Si `main` aún no tiene commits, créala en ese punto. Si hay conflictos, para y pregunta.
4. Haz push **solo de `main`**: `git push -u origin main`. Si el push falla, dilo y no lo des por hecho.
5. Quédate en `main`. El siguiente trabajo empieza en una rama local nueva.
