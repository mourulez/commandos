# El ejecutable original como referencia

Cómo contrastar lo que suponemos de los formatos con lo que hace `Commandos.exe`. Las conclusiones van en el doc de cada formato; aquí está el método y dónde mirar.

## Ejecutable

`C:\Program Files (x86)\Games\Commandos\Commandos.exe`, 3 715 072 bytes, SHA-256 `349fab97a81f0e1403adaac410d38a08b0bb92f8399405715e6e0c640a2d0dd7` (versión de 2013 con `ddraw.dll` de cnc-ddraw).

- PE x86, sin empaquetar. Base de imagen `0x400000` y secciones alineadas igual en disco y en memoria: **offset en el fichero = dirección − 0x400000**.
- Sin símbolos: el ejecutable apunta a `Comando.pdb`, que no tenemos. Las funciones salen como `FUN_xxxxxxxx`. Sí quedan los nombres de clase de RTTI (`ClassTile::vftable`…).

## Herramientas

- **REA** (servidor MCP) con **Ghidra 12.2** y JDK 25. REA necesita `GHIDRA_INSTALL_DIR` y `JAVA_HOME` como variables de entorno de usuario: en Windows no busca `java.exe` en el `PATH`. Tras definirlas hay que reiniciar VS Code del todo.
- El primer análisis de Ghidra tarda unos 6 minutos y supera el límite por defecto de REA (330 s). Antes de la primera consulta: `update_analysis_settings` con `ghidra.startup_timeout_ms` = 1 500 000. El análisis y ese ajuste se pierden al reiniciar REA.
- Python para lo que Ghidra no resuelve: leer bytes, seguir saltos y buscar patrones de instrucciones en `.text`.

## Método

1. **Las cadenas de formato.** Cada formato de texto se lee línea a línea con `sscanf` y una cadena como `"TILE %l,%l,…,%s,%s"`, que está en `.rdata` (offset `0x2db000`–`0x350000`). Solo con eso ya se sabe cuántos campos lee el juego y de qué tipo.
2. **La tabla de manejadores.** Cada parser registra tripletes `{cadena, manejador, contexto}`. `xrefs` sobre la cadena lleva a la función que registra la tabla. El manejador suele ser un salto `E9 rel32` que Ghidra no marca como función: el destino es `dirección + 5 + rel32`, y se calcula leyendo los bytes del fichero.
3. **El manejador.** Decompilarlo (o leer el ensamblador si Ghidra lo deja vacío: un `switch` sobre caracteres puede salir como un bucle sin cuerpo) dice dónde guarda el juego cada campo.
4. **Mensajes de depuración.** Cadenas como `SECTOR: Z=%g lid=%d lTipo=%s flags:%s %s %s %s` llevan a funciones que imprimen campos internos con su nombre.
5. **Contrastar con los datos.** Cuando el código dice dónde se guarda un valor pero no qué significa, la estadística sobre todos los ficheros del juego ayuda a cerrar la hipótesis (así se fijó la fórmula del plano del SEC).

Lo que se marque como confirmado debe distinguir **qué hace el código** (observado) de **lo que se deduce** (inferido).

## Direcciones conocidas

| Qué | Dirección | Notas |
| --- | --- | --- |
| Cargador de ANM | `FUN_00555bd0` | `"%s%s.ANM"` con `DATOS\RECURSOS\ELEM\`; registra los manejadores |
| `SEQUENCE`, `NLSEQUENCE`, `CHAINSEQUENCE` | `0x5557e0`, `0x555820`, `0x555860` | los tres llaman a `FUN_005554d0` (crea la secuencia, registro de `0x7c` bytes) |
| `SPRITE` / `SIZESPRITE` | `FUN_00554b10` / `FUN_00554cc0` | registro de sprite de `0x54` bytes; traducen `flags` a bits de dibujo |
| `NHOTSPOTS` / `HOTSPOT` | `0x554100` / `0x554130` | máximo 5 hotspots `(x, y, c)` |
| Copia de `a,b` por instancia | `FUN_00554190` | tabla de 16 bytes `{secuencia, +0x68, b, a}` |
| Manejador de `TILE` (VOL) | `FUN_00618ca0` | `switch` de `TRANSF` en `0x618d41` |
| Depuración de entidad y sector | `FUN_0055cf80` | nombres de tipo y flags del SEC, plano de Z |

### Gameplay

Detalle y fragmentos en [ejecutable-gameplay.md](../motor/ejecutable-gameplay.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| Bucle principal | `FUN_0063ca40` | llama al frame del motor hasta que devuelve ≠ 0 |
| Frame del motor / de la partida | `FUN_0059bf40` / `FUN_0059bad0` | 1 tick de simulación por frame; contador de ticks en `global+0x118` |
| Limitador de frame | `FUN_00647540` | `ClassWinDisplayDev` método 32; mínimo 0,05 s (`0x6e1a40`) con `QueryPerformanceCounter` + `Sleep` |
| Ir a (acciones de usuario) | `FUN_0041e7d0` | elige `ANDAR` / `CORRE` / `ARRASTRARSE` |
| Fijar velocidad al empezar a andar | `FUN_0041cf70` | 2,5 andando (`0x6dc054`), `bicho+0x324` corriendo |
| Tabla de personajes | `0x76bd70` | `{nombre, energía, velocidad de correr, …}`; la lee `FUN_005ab7e0` |
| Paso del `MotorAliado` | `FUN_00442a60` | `v` u/tick, × 0,5 en agua, frena en los 4 últimos ticks |
| Avance de animación | `FUN_005546b0` | `(dDistancia, dTiempo)` |
| Frame a partir de la posición | `FUN_00553570` | `trunc(pos / a · nFrames)` |
| Animación por distancia andada | `FUN_00582d50` | proyección del desplazamiento sobre el ángulo |
| Sector transitable | `FUN_00460d30` | flag 4 y tipo 3 |
| Desnivel entre sectores | `FUN_00461de0` | `SimPeaton` método 17 |
| Buscador de caminos | `FUN_0048d910` → `FUN_0048d1c0` → `FUN_0048b2d0` | |
| Proyección (cámara) | `FUN_0051f4e0` | matriz 2×3; partículas: `FUN_0047ec40` (cos/sin 50° en `0x6e22b0`/`0x6e22a0`) |

### Orden de dibujado

Detalle en [orden-dibujado.md](../motor/orden-dibujado.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| Cargador del VOL / tabla de `MAPTABPOLYS` | `FUN_0061a710` / `FUN_0061a100` | `POLY` `FUN_00618140`, `POLYRAMPA` `FUN_00618240`, `RADIO` `0x617350`, `POINT` `0x6184a0` |
| Cierre de un polígono | `FUN_006180a0` | centro y rectas `FUN_0062df90`, rectángulo de pantalla `FUN_00628620`, a mundo `FUN_0062d960` |
| Orden de los volúmenes estáticos | `FUN_00623020` | matriz N×N + orden topológico por cuenta mínima; una vez, al cargar |
| Comparación de dos volúmenes | `FUN_00628710` → `FUN_0062df50` | filtro de pantalla; círculos `FUN_0062d510`, polígono `FUN_0062d610` |
| Inserción de entidades | `FUN_00622790`, `FUN_006222f0` | lista global `0x7b7554`/`0x7b7550`; filtros `FUN_00628780`, `FUN_00628ac0` |

### Pisadas

Detalle en [pisadas.md](../motor/pisadas.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| `AcPisar` (marcas visibles) | vtable `0x6ee76c`, tick `FUN_00520580` | modo persona `FUN_0051f630`, vehículo `FUN_0051f8c0` |
| Gestor `GESTORMAPDRAW` | `FUN_0057c6a0`, pools `FUN_0057bee0`, tick `FUN_00578e40` | `.SNOW` (1 por defecto), `.NPISADAS` (5000) |
| Dibujo de las marcas de personaje | `FUN_0057b2a0` | oscurece píxeles RGB565 de la `BASE` |
| `AcDejarRastro` / `AcPisada` (rastro lógico) | `FUN_004fbc80` / `FUN_0051f000` | entidades con `FL_VIS_PISADA`, 500 ticks |
| Enlace sector → `BASE` | `0x61485d` | solo en sectores de tipo 2 |

### Obstáculos CHOQ y colisiones

Detalle en [obstaculos-choq.md](../motor/obstaculos-choq.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| Cargador del CHOQ | `FUN_0061b660` → `FUN_0061b440` | `MAPTABPOLYS` `FUN_0061b1b0`, `POLY` `FUN_0061a970`, cierre `FUN_0061a420` |
| Elemento (`ClassElementos`) | constructor `FUN_006214c0`, vtable `0x6fbeb8` | forma en `+0x50` (2 círculo, 4 polígono), radio `+0x54`, altura `+0x58` |
| Quadtree del CHOQ | `mapa+0x154`; llenar `FUN_006211a0`, dividir `FUN_00620f00` | consulta por segmento `FUN_006206b0`; `mapa` = `[0x7b72f0]` |
| Paso de física | `ClassEngineJuego` método 3 (`FUN_005926a0`) → `FUN_004367d0`, `FUN_004406a0` | `DAT_00776fa8` = SEC, `DAT_00776fac` = quadtree, `DAT_00776fb0` = bichos |
| Mover un bicho / validar un paso | `FUN_00440430` / `FUN_00440270` | fases por bits: 4 sectores, 8 CHOQ (`FUN_0043ec10`), `0x10` bichos |
| Choque de dos formas | `FUN_0043e170` | círculo, cuadrado y polígono; comprueba la altura |
| Respuesta del peatón | `ParachoquesPeaton` método 5 (`0x4607e0`) | 3 = corregir el paso (`FUN_0043e9d0`) |
| Rodear (motor) | `MotorAliado` método 33 (`FUN_00446060`) → `FUN_00444790` / `FUN_00444200` | elige lado en `motor+0xf8`, desvío en `+0xf4` |
| ¿Línea recta de A a B? | `FUN_005b2f30` | SEC + CHOQ; la usan `SeekToPoint` (`FUN_004880d0`), `SeekBackToPath` y el seguidor de ruta `FUN_0048daa0` |
| Forma del bicho | `CILINDRO` → tipo 2 (`0x56c0ea`) | el comando: `.R 10 .H 40` |

### Registro de secuencia (`0x7c` bytes)

| Offset | Campo |
| --- | --- |
| `+0x00` | bucle (1 = `SEQUENCE`) |
| `+0x04` | nombre (32 bytes) |
| `+0x25`, `+0x46` | `DESDE`, `HASTA` de `CHAINSEQUENCE` |
| `+0x6c` | frames |
| `+0x70` | `b` (float) |
| `+0x74` | `a` (float) |
| `+0x78` | número de hotspots |

### Registro de sprite (`0x54` bytes)

| Dword | Campo |
| --- | --- |
| 0 | id del sprite en el WAD (−1 si no está) |
| 1, 2 | `dx`, `dy` |
| 3, 4 | `p`, `q` de `SIZESPRITE` (0 con `SPRITE`) |
| 5 | bits de dibujo (`0x10` espejo, `0x08` = `L`) |
| 6–20 | 5 hotspots × `(x, y, c)` |

## Pendiente

- El código que consume `a,b` de las secuencias, `p,q` de `SIZESPRITE` y `c` de los hotspots.
- El código de dibujo que interpreta el bit `0x08`. Una búsqueda de funciones que comprueben `0x08`, `0x10` y `0x20` juntos solo dio código del runtime de C.
- Los cargadores de SEC (numérico, sin cadenas de formato propias) y WAD (binario).
