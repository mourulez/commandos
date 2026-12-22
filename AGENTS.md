# Continuidad de los menús de Commandos

Esta guía corresponde a la rama local `feature/menus`. Hablar con el usuario en español. Al retomar, comprobar la rama, el estado y la petición actual antes de actuar. El historial de Git y el código tienen prioridad sobre la instantánea de este documento.

## Dónde trabajar

- El mismo repositorio tiene dos worktrees. Para los menús, abrir **C:\dev\commandos-menus** en Codex. Ejecutar aquí Git, pnpm y las pruebas. Si la sesión arranca en otra carpeta, usar el directorio de trabajo explícito o `git -C C:\dev\commandos-menus`.
- **C:\dev\commandos** es el entorno de Claude Code para el motor. Puede cambiar de rama y tener trabajo sin registrar, incluido `assets/menus/`. No modificarlo, hacer stash, limpiar archivos ni cambiar su rama al trabajar en los menús.
- Mantener la integración en una sola dirección, de `main` a `feature/menus`. El usuario quiere revisar el resultado aislado. No integrar en `main`, publicar ni ejecutar «consolida» como parte de esta actualización. El proyecto solo publica `main`.
- Consultar `CLAUDE.md` para arquitectura, convenciones y herramientas. El objetivo es preservar la jugabilidad del original x86 en el port con Vue, Pinia y PixiJS. Los cambios de UX son deliberados. Mantener la simulación separada de la interfaz mediante el bus.

## Estado al cerrar el 21 de diciembre de 2026

**Pendiente de confirmación del usuario**. Se habló de actualizar menús desde la última `main` local. El usuario pidió revisar primero que se entendía la dirección. No se ha hecho el merge. Documentar la sesión no equivale a autorizarlo.

- Base común `25e4c23`. Última versión funcional antes de esta nota, `e5521af` (0.230). `a132c36` añadió la suspensión del audio. La versión cambia también con commits de documentación.
- `main` local estaba en `59f05ff`, 15 commits nuevos con casas, nidos de ametralladora, acceso a la balsa al bucear, escaleras de cuerda y ataque de la patrullera. Volver a consultar las referencias, sin fijar el merge a este hash.
- En esa instantánea solo se solapaba `src/engine/scenes/mapViewer.ts`. Menús pasa el bus a `createSpeech(bus)` y el cambio en main era de formato en `world.position.set`. Revisar el resultado aunque Git resuelva automáticamente.

## Cuando el usuario pida actualizar la rama

Desde el worktree de menús, comprobar primero el estado real.

```powershell
git worktree list
git status -sb
git log -1 --oneline main
git rev-list --left-right --count main...HEAD
git log --oneline HEAD..main
```

Con `feature/menus` activa y el árbol limpio, anotar ambos hashes para verificar y poder deshacer. Si hay cambios pendientes, identificarlos y conservarlos. La actualización incluye solo commits de `main`. El trabajo sin commit o en otra rama del motor queda fuera.

```powershell
$antesMenus = git rev-parse HEAD
$baseMain = git rev-parse main
git merge --no-ff --no-edit main
```

Resolver en menús cualquier conflicto conservando tanto los avances del motor como el comportamiento acordado. Si hay que cancelar durante un conflicto, usar `git merge --abort`. Tras el merge, verificar que `git merge-base --is-ancestor $baseMain HEAD` sale con código 0, comparar `git rev-parse main` con `$baseMain` y revisar `git diff --stat $baseMain HEAD`. Si Claude avanzó en paralelo, no revertir sus cambios. Para deshacer después un merge ya confirmado, identificar su hash y, si el usuario lo pide, usar `git revert -m 1 <hash-del-merge>` en menús. Evitar reescribir el historial.

## Decisiones de producto vigentes

- Texto centrado sobre el fondo del logotipo, Saira Stencil One y acciones sin cajas. Referencia visual local de solo lectura en `C:\dev\commandos\source-data\menus\menu-saira-movil.png`. Los recursos necesarios ya están en `assets/menus/` y `assets/audio/music/` de esta rama. No versionar `source-data`.
- Mantener el antialiasing de las letras al rasterizar a resolución lógica del juego y el escalado compartido con la cámara. Ver `MenuText.vue`, `menuGrid.ts`, `sharp.ts` en `src/components/` y `src/bridge/pixelScale.ts`. Evitar un renderizador paralelo. Versión abajo a la derecha, `0.xxx` según el número de commits en `vite.config.ts`.
- Inicio, en orden, Nueva partida (nivel 1), Cargar partida y Opciones. En misión solo el botón hamburguesa para abrir pausa. Pausa, en orden, Continuar, Guardar partida, Cargar partida, Opciones, Reiniciar nivel y Menú principal. Guardar y cargar siguen visibles donde corresponden, atenuados e inactivos. Implementar guardados queda fuera del alcance acordado.
- Reiniciar y salir requieren confirmación con Cancelar preseleccionado. Continuar conserva la instancia de Pixi. Reiniciar conserva el nivel. Salir al inicio quita `nivel` de la URL para que Nueva partida inicie la primera misión.
- Opciones solo contiene Música y Sonidos ON/OFF, y Volver. Voces y efectos comparten Sonidos por decisión expresa. Preferencias en localStorage. `src/components/music.ts` reproduce la música del menú en bucle y una pieza al iniciar cada misión. La pausa silencia la música y `src/audio/speech.ts` y `webVoicePlayer.ts` suspenden las voces, los efectos y su reloj mediante el bus.
- Pantalla completa en inicio y pausa si el navegador lo permite. Por defecto se solicita al empezar en dispositivos con puntero grueso. En escritorio se respeta el estado inicial. Recordar la elección del jugador. Una petición denegada no bloquea la partida ni debe repetirse al continuar. Reiniciar no fuerza pantalla completa.
- `src/App.vue` gestiona sesión, pantalla completa y pausa automática al ocultarse la página. Al regresar se requiere Continuar. `src/components/GameMenu.vue` gestiona submenús, confirmaciones, foco y navegación. P o Esc pausa cuando el navegador entrega la tecla. Flechas y Enter recorren y activan opciones habilitadas. Esc vuelve y se recupera el foco. En 800 × 360 las seis filas de pausa tienen 44 px CSS cada una.

## Al añadir o actualizar audio

Codex debe seguir la [guía de audio compartida con Claude Code](tools/README.md#pnpm-convertaudio). Si incorporas un WAV nuevo o modificado, registra su uso, ejecuta `pnpm convert:audio` desde este worktree y verifica el resultado frente al original con `COMMANDOS_ORIGINAL` definido. Esto también se aplica si llegan sonidos nuevos desde una rama que aún copiaba WAV sin procesar.

Usa el perfil **Restaurada** del conversor. Conserva los originales en `source-data/` y los WAV de juego en `assets/audio/`. Para leer los originales del motor desde menús usa `$env:COMMANDOS_ORIGINAL = 'C:\dev\commandos\source-data\original'`. Mantén todas las escrituras en el worktree de menús.

## Cómo probar

Usar el servidor de menús en [localhost:5174](http://localhost:5174/). Si no está activo, ejecutar `pnpm dev --port 5174 --strictPort` en este worktree. Sin parámetros se ve el inicio. `/?nivel=2&debug=1` entra directamente a la segunda misión con depuración. No detener el servidor del otro worktree.

```powershell
pnpm test:unit --run src/components/__tests__/GameMenu.spec.ts src/components/__tests__/menuGrid.spec.ts src/audio/__tests__/speech.spec.ts
pnpm type-check
pnpm lint
pnpm test:unit --run
pnpm build
git status -sb
```

`pnpm lint` aplica correcciones automáticas. Revisar cualquier diferencia. Antes de actualizar, pasaron 890 pruebas y se omitieron 2. Dos archivos tuvieron que repetirse con `--maxWorkers=1` por tiempos de arranque de Vitest. Las cantidades cambiarán con el motor.

Tras integrar, probar inicio, pausa, opciones, cancelación, reinicio, vuelta al título, nueva partida, audio y pantalla completa en escritorio y táctil. Verificar los dos niveles y los sonidos nuevos del motor. En Chromium se comprobaron teclado, reloj de audio y móvil emulado. La ocultación se simuló porque el navegador sin interfaz no notificó el cambio real de pestaña. Queda validar cambiar de aplicación y bloquear el teléfono en un móvil físico.
