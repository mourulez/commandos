# El ejecutable original como referencia

Cómo contrastar lo que suponemos de los formatos con lo que hace `Commandos.exe`. Las conclusiones van en el doc de cada formato; aquí está el método y dónde mirar.

## Ejecutable

`C:\Program Files (x86)\Games\Commandos\Commandos.exe`, 3 715 072 bytes, SHA-256 `349fab97a81f0e1403adaac410d38a08b0bb92f8399405715e6e0c640a2d0dd7` (versión de 2013 con `ddraw.dll` de cnc-ddraw).

- PE x86, sin empaquetar. Base de imagen `0x400000` y secciones alineadas igual en disco y en memoria: **offset en el fichero = dirección − 0x400000**.
- Sin símbolos: el ejecutable apunta a `Comando.pdb`, que no tenemos. Las funciones salen como `FUN_xxxxxxxx`. Sí quedan los nombres de clase de RTTI (`ClassTile::vftable`…).

## Herramientas

- **REA** (servidor MCP) con **Ghidra 12.2** y JDK 25. REA necesita `GHIDRA_INSTALL_DIR` y `JAVA_HOME` como variables de entorno de usuario: en Windows no busca `java.exe` en el `PATH`. Tras definirlas hay que reiniciar VS Code del todo.
- El primer análisis de Ghidra tarda unos 6 minutos y supera el límite por defecto de REA (330 s). Antes de la primera consulta: `update_analysis_settings` con `ghidra.startup_timeout_ms` = 1 500 000. El análisis y ese ajuste se pierden al reiniciar REA.
- [tools/re/exe.py](../../tools/re/exe.py), en Python con `capstone` y `numpy`: funciones, referencias, clases y mensajes en segundos, sin Ghidra. Es por donde conviene empezar; `python tools/re/exe.py` explica su uso.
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
| Tabla de personajes | `0x76bd70` | `{nombre, energía, velocidad de correr, …}`; la lee `FUN_005ab7e0`, que busca por el **nombre** del bicho (`+0x14`) y pone `+0x1f0`/`+0x1f4` (energía) y `+0x324` (correr) |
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
| Nombre del bicho (`+0x14`), semilla de `AcPisar` | `FUN_006214c0` (copia), `FUN_00570b80` / `FUN_00570910` (nombres numerados) | 31 caracteres; elementos: `.TOKEN`; patrullas: `TOKEN_0001`… |

### Agua

Detalle en [agua.md](../motor/agua.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| Lector de `.WATER` / inicio | `FUN_005ff310` / `FUN_005ff240` | objeto de 0x20 bytes en `mundo+0x1444`; copia la textura y renombra la copia a `OLVIDAME` |
| Tick del agua | `FUN_005ff190` | desde el frame de la partida (`0x59bb9c`), solo sin pausa |
| Redibujo de la textura | `FUN_00629db0` | 256 × 256, tabla de senos `0x7d0a10` (`FUN_00629a60`) |

### Soldados: calma, alerta y disparo

Detalle en [soldados.md](../motor/soldados.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| Constructor `AcBanpe2` | `FUN_004d9760` | hereda de `AcBap2` (`FUN_004e0430`) y activa fumar (`+0x180 = 1`) |
| Estados de calma del cerebro | `FUN_004dea90` | estado 3 (empezar), 4 (en calma); método 11 `FUN_004e10a0` para la alerta |
| Reloj de fumar / espera | `FUN_004de950` / `FUN_004da900` | `FUMAR` 500 ticks; espera `trunc(T[n mod 40]·700 + 300)`, tabla `0x769070`, contador común |
| `AcVigilar` constructor / tick / barrido / rango elíptico | `FUN_0053cb90` / `FUN_0053da10` / `FUN_0053d8b0` / `FUN_0053cd60` | solo gira la cabeza de la vista: `sin(2π·(reloj mod DEMORA)/DEMORA)·ANGBARRIDO`; por defecto 50, 100, elíptica |
| El cerebro: mensajes / tick / evaluador / depuración | `FUN_004dd910` / `FUN_004dc990` / `FUN_004dc660` / `FUN_004db7e0` | `AcBap` `0x6eac0c`, `AcBap2` `0x6eb51c`, `AcBanpe2` `0x6eab5c`; estado `+0x24`, evento `+0xd4`, NERV `+0x7c` (mínimo 1), cuenta `+0x1d8`; alerta `bicho+0x11c`, −1 por tick en `FUN_0055c0a0` (`0x55c1d9`) |
| Ver a un enemigo / velocidad de la patrulla | `FUN_004dc370` / `FUN_004da970` | alerta += trunc(2·d²); a menos de 50, o no comando, NERV·20; alerta > NERV → `PATRULLA_SETVEL(2,5)` |
| AcBap: entrar / salir de un estado / m17 / perder el objetivo / apuntar | `FUN_004dcdc0` / `FUN_004dcab0` / `FUN_004d9ea0` / `FUN_004dc030` / `FUN_004dc870` → `FUN_004db6c0` | `ALTO` `FUN_004d9ca0`, `QIEN` `FUN_004d9e40`, `VMUE` `FUN_004d9e70`, `ALRM` `FUN_004d9e00`; voz `FUN_005da680(tipo, código, bicho, 0,75)` |
| AcBap2: máquina / entrar / salir / m16 / m20 / investigar | `FUN_004e10a0` / `FUN_004e07f0` / `FUN_004e0590` / `FUN_004e0fc0` / `FUN_004e1020` / `FUN_004e0cd0` | cuatro lados en `0x4e1376`: ángulo += T[`+0x2c4`] (`0x4e14aa`), 30 ticks, 3 lados; T = `0x769154` (0, 180, 90, 180) |
| AcBap2: seguir el rastro / coger la pendiente / el buscador | `FUN_004e0e00` / `FUN_004df660` / `FUN_004e00b0` | 50 más allá en la dirección de la pisada, una vez (`+0x2bc`); la pendiente (`+0x214`) en nieve si es del último enemigo visto (`+0x1e4`) |
| Método 25: AcBap2 / AcBanpe2; `acPatrulla` (mensajes) | `0x4df700` / `0x4d9710`; `FUN_00517cd0` | el punto de vuelta (0x12): `MSGA_PATRULLA_GETNEXTPOINT` (`+0x6c` de la patrulla) / la casa (`+0x70`) |
| `AcVigilar`: tabla de pisadas / mirar al punto fijado / zoom fijo | `FUN_0050e230` / `FUN_0053c1d0` / `FUN_0053c020` | compara y escribe la entrada siguiente a la del dueño; cabeza en ±180 (`+0x84`); `ZOOMIN(distancia + 40)` cada 10 ticks |
| Perder el objetivo: método 14 de AcBap2 / de AcBap | `0x4e0d40` / `0x4daac0` | AcBap2: `APUNTAR_OFF`, investiga `+0xfc` (sector `+0x108`) y `QIEN`; AcBap: 8, o 0x10 (al suelo). `FUN_004dc030` no toca el evento |
| AcBap: máquina / m16 / m18 / m20 / método 10 | `FUN_004dea90` / `0x4dc6e0` / `0x4d9f10` / `0x4d9f60` / `FUN_004d9b90` | la usan `AcBap1` (`0x6eb49c`, constructor `FUN_004df4e0`) y `AcBanpe1` (`0x6eaad4`, `FUN_004d8f20`); 9 = media vuelta (`+180`, double `0x6dc308`); 0x11 = buscando pisadas (`+0xe8`); `+0x88` = 100; el método 10 olvida lo del tick (`+0x110`, `+0x120`, `+0x138`, `+0x150`, `+0x154`…), el de AcBap2 es `0x4df6e0` |
| Enemigo muerto o detenido / centinela | `FUN_004dad00` / `FUN_004de720` | 0 si está muerto o detenido en modo 1 o 2 (→ `+0x154`); centinela con `+0x178` (`AcBanpe1`, `AcBanpe2`), cada 70 ticks: su ángulo (`SETANG`) y, a más de 5, `MOTOR_GOTO` a casa y 7 ticks |
| `AcVigilar`: mensajes / vista fija / vigía | `FUN_0053d010` / `FUN_0053c1d0` / `FUN_0053c350` | `SET_ANGULO_BARRIDO` → `+0x28`; `RESTAURAR` → `+0x28 = +0x2c`; `VIGILAR_ON` resincroniza el reloj con `asin(+0x84 / +0x28)`; el vigía pasa vivos y muertos del bando 2 |
| Motor, subestado 3: el sector al que va / el cruce en el simulador | `FUN_004609f0` / `SimPeaton` método 17 `FUN_00461de0` | `sim+0xe8`; "ir a un elemento" pide la ruta a su sector `+0xa0` (`FUN_0041e240` → `FUN_0048d910`) |
| Depuración: `DialogBichos` / `DialogDebugInfo` | `FUN_005ff9a0` (vtable `0x6fae84`) / `FUN_005ff5c0` (vtable `0x6faedc`) | ventana atada a un id (`+0x28`); `MSG_GETDEBUGINFO` (`FUN_005ffd90`, `FUN_005ffee0`); se cierra con la notificación `0x50` (`FUN_005ffca0`); informe del bicho `FUN_0055cf80` |
| `ClassAcDisparar`: constructor / lector / tick / mensajes / animaciones / disparar / bala | `FUN_004fda00` / `FUN_004fd360` / `FUN_004fdf90` / `FUN_004fdff0` / `FUN_004fdc40` / `FUN_004fdd80` → `FUN_004fd2a0` / `FUN_004fd660` → `FUN_005d2850` | vtable `0x6ecf5c`; recarga 15 + rand() % 6; ráfaga 40° desde −10°, ±5; [disparo.md §1.8](../motor/disparo.md#18-los-soldados-classacdisparar-obs) |
| Tiro del fusil / pistola de un soldado | `FUN_005d24b0` / `FUN_005d2110` (a un punto `FUN_005d2670` / `FUN_005d22d0`) | acierta si lo ve (`FUN_005cf5f0`); si no, `FUN_005d04d0` y `FUN_005cf640`; potencia 30; `FUSL` / `PIPA` |
| Polvo de la metralleta | `ClassAcPuff` `FUN_005d06b0`, volumen `FUN_005d01a0` | 5 × 5, potencia `+0x2c` = 30; su tick, sin leer |

### La vista y el ojo

Detalle en [vision.md](../motor/vision.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| Botón del ojo / clic con el ojo | `FUN_005eb370` (botón `0x28`) / `FUN_005e57d0` | `ClassPulsacionPendienteOjo`; clic derecho en el botón: `MSG_VISIONDINAMICA(-1)` |
| Bicho cuyo cono se enseña | `FUN_005f94d0` | `ClassVisionVista` guarda un solo id |
| `Vista01`: constructor / lectura | `FUN_005b6820` / `FUN_005b6150` | rango = 2 · `.MOD` (800), `.ANG` 70, `.CABEZA` 0, `.ALT` 150, `.PASO` 90 |
| Cono / quesitos | `FUN_005b71c0` / `FUN_005f9600` | quesitos de ≤ 90° (12 como mucho), cada uno un triángulo; zona cercana hasta la mitad del rango en profundidad |
| Recorte con el SEC / trozos cerca y lejos | `FUN_005fd100` / `FUN_005fc310` | aristas sin vecino, oclusoras (`0x10`) o más altas que los ojos (`FUN_005fc090`) |
| Dibujo / colores | `FUN_005fe920` → `FUN_00636460` / `FUN_00594380` | media al 50 % en RGB565; cerca (2, 188, 111), lejos (7, 103, 90) con `TIPOTERRENO` 0 |
| Detección: pase / qué acepta / alcance / ángulo / línea | `FUN_005b7440` / `FUN_005b73a0` / `FUN_005b6480` / `FUN_005b6530` / `FUN_005b6620` | 16 como mucho (`FUN_005fe0d0`); máscara de los soldados `0x7fa`; agachado, buceando o pisada: rango² × 0,25; línea SEC `FUN_006149e0` + CHOQ `FUN_006201c0` |
| El vigía / bando de un elemento / visto el tick anterior | `FUN_0053c350` / `FUN_00559320` / `FUN_0055c0a0` | `FL_VISTOAUX` `0x2000` → `bicho+0x230` |

### Soldados con ruta

Detalle en [patrullas.md](../motor/patrullas.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| `ClassAcPatrulla`: lectura / tick / mensajes | `FUN_005172a0` / `FUN_00518960` / `FUN_00517cd0` | estado `+0x40` (5 andando, 4 en el punto) |
| Lectura de una ruta | `FUN_00516780` | `TIPORUTA`, `VEL` (1,5), puntos con `ESPERA`, `ANGULO`, `VELOCIDADTRAMO` |
| En el punto / siguiente punto / mandar el tramo | `FUN_005177e0` / `FUN_00517560` / `FUN_005165c0` | `MSGA_ROUTE_CHANGED` con la velocidad del tramo |
| Andar el tramo | `FUN_005163f0` | cada tick, `MSGO_MOTOR_GOTO` (en línea recta, sin A*) + `MSGO_MOTOR_SETVEL` al motor |
| Patrulla de grupo: cabo / sitio de un soldado / seguir | `FUN_00552740` / `FUN_0054c570` / `FUN_00540150` | el cabo usa `AcPatrulla`; los soldados van en fila a `s + (d − 2)/5`, con `s` = 0,5 + la velocidad del cabo |
| Orden de sitio (`MSGA_ORDEN_MUEVETE`): marca / recibirla / pasarla a `AcpAndar` | bit 0 de `+0x13c` (`FUN_005495f0`, `FUN_00547c10`, `FUN_00549430`) / `FUN_00543dc0` / `FUN_0053fa50` | solo se manda con la marca; lleva el rumbo de la referencia y la velocidad |
| Copia del rumbo de la referencia y su sitio | `FUN_0053efe0` | `AcpAndar+0x6c`, 2° por tick como mucho |
| Media vuelta: reordenar las filas | `FUN_00549430` | al acabar un giro de más de 135° (`FUN_0054cd70`) |

La reacción de las patrullas, en [patrullas-reaccion.md](../motor/patrullas-reaccion.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| `.PATRULLAS`: lector / al sargento | `FUN_005bec90` / `FUN_0054c430` | sin `JAIL`, `NONSTOP`; `LOOKBACK` y `REGENERATE` siempre 1 |
| `AcpSargento`: tick / mensajes / cambio de estado / nombres | `FUN_00552740` / `FUN_005511a0` / `FUN_00547c10` / `FUN_00546270` | estado `+0x28` (0 a `0x11`), 25 soldados desde `+0x128`, 10 blancos desde `+0x380` |
| Blancos: repaso / ver a un comando / tolerancia / borrar | `FUN_005506d0` / `FUN_0054f140` / `FUN_0054cae0` / `FUN_005499d0` | modo en `+0xc` del registro: 0 preso, 1 vigilado, 2 apuntado, 3 atacar, 4 vehículo, 5 en casa |
| Conflicto / reparto / ataca el cabo / todos a atacar | `FUN_0054d900` / `FUN_005467c0` / `FUN_0054ba70` / `FUN_0054e4d0` | |
| Siguiente estado en calma / llegadas | `FUN_0054b6e0` / `FUN_0054e650` | |
| Baja / sucesor del cabo / pasar las acciones | `FUN_0054aa40` / `FUN_0054c130` / `FUN_005eef40` | cola `mundo+0x14a8`, al final del tick (`FUN_0059b110`) |
| `AcpPatrullero`: tick / mensajes / cambio de modo / nombres | `FUN_00545450` / `FUN_005445c0` / `FUN_00542a80` / `FUN_00542630` | nueve modos (`+0x28`) |
| `AcpPatrullero`: ir a por él / ¿a tiro? / apuntar y atacar | `FUN_00543660` / `FUN_00541dd0` / `FUN_00543ac0` | a 150, o 250 con «disparar ya» |
| `AcpAndar`: tick / mensajes / recto | `FUN_005419b0` / `FUN_00540ed0` / `FUN_005409b0` | al doble de su velocidad, llega a 10 |

### Vehículos (la lancha, la balsa y el camión)

Detalle en [vehiculos.md](../motor/vehiculos.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| `MotorVehiculo` / `MotorVehiculoLancha` | vtables `0x6df0c4` / `0x6df24c` | la lancha solo redefine los métodos 0, 2, 8, 36 y 37 |
| Lector común / mensajes | `FUN_004587b0` / `0x45aa10` | `VELMAX` `+0xb4`, `WAV`, `CLASE`; `GOTO` → método 20, `SETVEL` → 17 |
| `acPilotaje`: bando, impacto, bloqueo | constructor `FUN_0051c840`, lector `FUN_0051cb60`, mensajes `FUN_0051de00`, impacto `FUN_0051d9d0` | `CHIVABANDO` `+0x28`, `!NOSIGUECHIVANDO` `+0x2c`, bando `+0x58` (el suyo `+0x5c`), `REPARTEIMPACTO` `+0x3c`, bloqueada `+0x48` (`ESTOY_PINCHADA` la pone y quita los bits de uso; `ENTRADAENCONTENEDOR` la quita); reparto `potencia / n`, el piloto solo si va solo; `ULTIMO_PASAJERO_MUERTO` si la energía cae de > 0 a < 1 |
| `acZodiac`: el pinchazo | mensajes `FUN_0053e110`, tick `FUN_0053e790`; pinchar `FUN_0053e540(8)`; pinchada `FUN_0053e6e0`; ¿va vacía? `FUN_0053de20`; recoger `FUN_0053de80` | marcas `+0x2c` (impacto) y `+0x30` (último pasajero); hundirse por `bicho+0x21c` de 20 a 1 en agua profunda; `PINCHAR` |
| Ir a un punto / velocidad / tick | `FUN_004582e0` / `FUN_00457db0` / `FUN_00458440` | `VELMAX` en un punto nuevo; `PUNTOALCANZADO` con `d² < v² + +0x98` |
| Atrás / conducir (lancha) | `FUN_00458d30` / `FUN_00458e10` | > 135° y < 3 radios; `atan2(punto − posición)` − rumbo |
| Parar / precisión | `FUN_00457cb0` / método 15 `0x457e40` | `MSGO_MOTOR_SETPRECISION` pone `+0x98 = r²`; nadie se lo manda a la lancha |
| `SimLancha`: constructor / petición / tick / paso | `FUN_0045edc0` / `FUN_0045e960` / `FUN_0045eba0` / `FUN_0045efd0` → `FUN_0045ea80` | timón ±50, 22,5°/tick; bicicleta de batalla radio/4 |
| Forma del bicho (`.VOLCOLISION`) / radio de un polígono | `FUN_005aa7a0` / `FUN_0061df30` | `bicho+0x50` tipo, `+0x54` radio, `+0x58` altura |
| `ClassAcLVigilar`: tick / calma / mensajes / lo visto / mirar al fijado | `FUN_0050ebe0` / `FUN_0050e350` / `FUN_0050eda0` / `FUN_0050e4c0` / `FUN_0050e3d0` | +15°/tick, `MSGO_VISTA_SETANGCABEZA` (`0x13ae`); `VIGILAR_ON` (`+0x28 = 0`), `FIJAR_VISTA` (nombre, punto; `+0x28 = 1`); por bando (`FUN_0040893b`): 2 → `MSGA_ENEMIGO_VISTO(elemento, posición)` y, si es el fijado, `+0x4c`; sin verlo, `ENEMIGO_PERDIDODEVISTA(nombre, +0x58)` y `VIGILAR_ON` |
| `ClassAcCLancha` (`acclancha`, vtable `0x6ec8c8`) | lector `FUN_004f7830`; tick `FUN_004f8050` (atacando `FUN_004f7950`); mensajes `FUN_004f81c0`; lo visto `FUN_004f7f80`; tomarlo `FUN_004f7d30` | `CARISMA` `+0x20`; estado `+0x4c` (0, 2, 3); posición `+0x28`, mira `+0x34` (z + `bicho+0x58`), distancia² `+0x40`, blanco `+0x54`; `FIJAR_VISTA`, `TORRETA_APUNTA`; en marcha (`FUN_0055af50` > 0) `MOTOR_PARAR` y `PATRULLA_PAUSE`; perdido `VIGILAR_ON` y `PATRULLA_UNPAUSE` |
| `ClassAcTorreta` (`acTorreta`, vtable `0x6ef89c`) | constructor `FUN_00534160`; lector `FUN_005343b0`; tick `FUN_005354f0`; mensajes `FUN_00534ce0`; rumbo en reposo `FUN_00535180`; calcular el giro `FUN_00534f10`; girar `FUN_005353b0`; disparar `FUN_005351e0`; ráfaga en marcha `FUN_00533f30`; obús `FUN_00533f80` | rumbo `+0x28`, destino `+0x2c`, pasos `+0x34`, paso ±5 `+0x38`, relativo `+0x3c`, `RANGOSEGURIDAD` `+0x40`, `RAFAGA` `+0x44`, `BANDO` `+0x48`, `TIPODISPARO` `+0x4c`, `RECARGA` `+0x50` (cuenta `+0x58`), `IMPACTO` `+0x54`, estado `+0x7c`, punto `+0x80`, cruzados `+0x98`, `LIMITEIZ` `+0x9c`, `LIMITEDE` `+0xa0`, `ALCANCEMINIMO` `+0xa4`, ráfaga `+0xa8`; `ARCO` (`0x6e0b84`) `+0x30`; `SONIDOMETRALLETA` por `FUN_005cf7d0(3, código, 0,75)`; fogonazos `DISPARO`/`DISPAROVEHICULOS` (`FUN_005ec970`, `0x6fa774`) |
| Ids de mensaje | tabla `{id, nombre}` en `0x76be68` (0x244 entradas), `FUN_005b3c60` | |
| `ClassAcPilotaje` (el habitáculo) | vtable `0x6ee4d8`; lector `FUN_0051cb60`; mensajes `FUN_0051dd60`; uso `FUN_0051de00` | `TIPOVEH`, `NORMALVEL`/`FASTVEL`, `FTCANSHOOT`, `SALIDAATIERRA`, `INFO` (plazas) |
| `ClassAcUsaHabitaculo` (quien sube) | vtable `0x6efb88`; lector `FUN_00537100`; tick `FUN_0053a3b0`; mensajes `FUN_0053a4c0` | plaza `FUN_00537670`; subir `FUN_00538530` / `FUN_005388a0`; punto de subida `FUN_005392e0`, puntos de orilla `FUN_00538de0`; de salida `FUN_00539400` |
| Bajar / salir | `MSGA_PUEDO_BAJAR` `FUN_0053a0d0`; `MSGA_PUEDO_SALIR` `FUN_00538790` | salir solo actúa en habitáculos tipo `0x40` (`ClassAcCarcelAbierta`) |
| `ClassAcCasa` (la casa) | vtable `0x6ebf84`; lector `FUN_004eed40`; tick `FUN_004f07e0`; mensajes `FUN_004efd50`; entrar `FUN_004eeb70`; salir `FUN_004ef690`; ¿preso? `FUN_004ef470` | habitáculo de 20 plazas (`FUN_00537b60`), tipo `0x80` cárcel, `0x100` cuartel, `0x200` casa ([casas.md](../motor/casas.md)) |
| Entrar y salir de una casa (`ClassAcUsaHabitaculo`) | plaza `FUN_00538b20` → `FUN_00536df0`; `MSGA_POS_SUBIDA` `FUN_005392e0`; puerta al entrar `FUN_00538c00`; salir `FUN_0053a470` → `FUN_005377f0`, puerta `FUN_00538c30` | 5 ticks de puerta (`+0x64`) a cada lado |
| `ClassAcCarcelAbierta` | vtable `0x6ebea8`; mensajes `FUN_004ee550` | habitáculo tipo `0x40`, `MSGA_GET_PUNTOESTANCIA` |
| `ClassAUUsarVehiculo` (la orden) | vtable `0x6ddacc`; lector `FUN_00433280`; métodos `0x4334c0`, `0x433f60`, `0x4336c0`, `0x4349e0`, `0x434c70`, `0x433800` | `VEHICULOS` → bits de uso; método 10 para el vehículo, 11 espera `v < 0,01` |
| `MotorVehiculoBalsa` | vtable `0x6dee9c`; constructor `FUN_00457250`; métodos `0x456d10`, `0x456bf0`, `0x456e60` (37, remos), `0x456b20` | remos `v ∓ r·a`, tope 5; atrás > 135° y < 4 radios |
| `SimBalsa` | vtable `0x6df9ec`; constructor `FUN_0045d820`; `0x45d440`, `0x45dc90` (tick), `0x45d540`, `0x45d990`, `0x45db40`, `0x45d770` | deslizamiento 0,8 (0,5 en la orilla), `ω = (R − L)/2r`, paso máximo r/2 |
| `ClassAcVehDescubierto` | vtable `0x6efe68`; `FUN_0053b410`, `FUN_0053bcc0`, `FUN_0053b800` | dibuja a los que van sentados |
| `sin` / `cos` | `FUN_00651d90` / `FUN_00651ec0` | |
| Efecto `REMA` | registro en `0x770cd8` | `REMADA.WAV`, «aliado: remada balsa en agua» |
| `MotorVehiculoAuto` | vtable `0x6deda4`; constructor `FUN_00456160`; métodos 1 `0x455ce0` (lector), 2 `0x455890`, 16 `0x455e90`, 34 `0x455b80`, 36 `0x455f10`, 37 `0x455a00` | `CAPGIRO` → `+0xc4`, `+0xc8`, `+0xc0` (1, 0, 10); `ANGREV` → `+0xcc` (150); atrás > `ANGREV` y `d² > r²/4` |
| `SimAutoOrg` | vtable `0x6df91c`; constructor `FUN_0045c870`; `CAPGIRO` `FUN_0045c2e0`; petición `FUN_0045ca00`; paso (15) `0x45cb40`; 17 `0x45cb00` | 0,7 del paso anterior + 0,3; giro ≤ ganancia·\|paso\| ≤ máximo; de lado ±1 |
| `ParachoquesDuroAuto` / `SimAuto` | vtables `0x6df820` / `0x6df864`; método 3 `0x45c3e0`; constructores `FUN_0045bbf0` / `FUN_0045c4e0` | para en agua, bandera 4, sin vecino, subida > 0,3·H, bajada > 0,5·H; `SimAuto` no lo usa `MotorAuto` |
| Salida fuera de un casco polígono | `FUN_00537fc0` (corte `FUN_00537e20`) | el desplazamiento, hasta la arista + 2 radios del comando |
| `acPatrulla`: enlace (`.CONT`, `.CASA`) | lector de punto `FUN_00516780`; entrar `FUN_00516230`; salir `FUN_00516070`; subestados `FUN_005177e0` | `.CONT` → `+0x14`, `.CASA` → `+0x34`; alcance `0x6ebea0` (40000) |

### El nido de ametralladora

Detalle en [nido.md](../motor/nido.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| `ClassAcNidoMetralleta` | vtable `0x6edeec`; constructor `FUN_00514a80`; lector `FUN_00513d40`; tick `FUN_005155d0`; mensajes `0x514320` | `TIEMPO_RECARGA` `+0x28`, `TAMANO_RAFAGA` `+0x2c`, `GIRO` `+0x34`, `AUTOMATICO` `+0x38`, `RADIO_DE_ACCION` `+0x3c`, `BUNKER` `+0x40`; estado `+0x94`; habitáculo de una plaza, tipo `0x10` |
| Girar / estado / una bala | `FUN_00514fc0` / `FUN_00514e80` / `FUN_00515240` | `GIRO` solo sin comando; `RAFAGANIDO`, `DISPARONIDO`; `MET1` (`AMETRALL.WAV`) |
| La bala del comando en el nido | `FUN_005d3c70` (alcance `FUN_005cf680`, búsqueda `FUN_005cf8b0`) | 400; impacto 100 al primero de la línea; polvo de bando 1 y 100, una vez |
| `ClassAcMetrallero` (el artillero) | vtable `0x6edda0`; constructor `FUN_005102a0`; tick `FUN_00511170`; mensajes `0x511550`; estado `FUN_0050f2f0` | calma `FUN_0050f820`, apuntando `FUN_005107f0`, fuera `FUN_005106b0`; ve `FUN_005109f0`, `FUN_005101e0`; blanco `FUN_0050fdd0`; atención `FUN_00510dd0`, `FUN_00510100`; bajar `FUN_0050faf0`, subir `FUN_0050fc60` |

### Obstáculos CHOQ y colisiones

Detalle en [obstaculos-choq.md](../motor/obstaculos-choq.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| Cargador del CHOQ | `FUN_0061b660` → `FUN_0061b440` | `MAPTABPOLYS` `FUN_0061b1b0`, `POLY` `FUN_0061a970`, cierre `FUN_0061a420` |
| Elemento (`ClassElementos`) | constructor `FUN_006214c0`, vtable `0x6fbeb8` | forma en `+0x50` (2 círculo, 4 polígono), radio `+0x54`, altura `+0x58` |
| Quadtree del CHOQ | `mapa+0x154`; llenar `FUN_006211a0`, dividir `FUN_00620f00` | consulta por segmento `FUN_006206b0`; `mapa` = `[0x7b72f0]` |
| Paso de física | `ClassEngineJuego` método 3 (`FUN_005926a0`) → `FUN_004367d0`, `FUN_004406a0` | `DAT_00776fa8` = SEC, `DAT_00776fac` = quadtree, `DAT_00776fb0` = bichos |
| Mover un bicho / validar un paso | `FUN_00440430` / `FUN_00440270` | fases por bits: 1 cruce de sectores (`FUN_00439030`), 2 altura (`FUN_00439350`), 4 sectores, 8 CHOQ (`FUN_0043ec10`), `0x10` bichos |
| Rodear (conducción por tick) | `FUN_00442f50` | modo 1 arista, modo 2 círculo; estados `FUN_004421c0` |
| Seguidor de ruta: mensajes | `FUN_0048f250` | choque `FUN_0048e940`, punto `FUN_0048dfb0`, sector `FUN_0048df40`; `SeekBackToPath` `FUN_00488870` |
| Seguidor de ruta: terminar | `FUN_0048d750` → `FUN_0048d060` | cumplida a menos de 10 del destino; si no, termina donde está |
| Puntos de la ruta | `FUN_0048c8b0` → embudo `FUN_0048c0b0` | portal estrechado `FUN_0048bd50`, corte `FUN_0048bec0` (1 unidad dentro del sector siguiente); cono `FUN_0062b6c0` → `FUN_0062b5b0`, estrechar `FUN_0062b450`, lado de un punto `FUN_0062b560` → `FUN_0062b360`, ángulo a [0, 360) `FUN_004e5750` |
| Corrección del destino | `FUN_0041e7d0` → `FUN_00570d60`, `FUN_00570ea0` | punto más cercano de un segmento `FUN_00570db0`; punto en sector `FUN_00610870` |
| Paredes con el cuerpo (fase 4) | `FUN_0043d3d0` | contacto forma–arista `FUN_0043a460`; ¿frena? `ParachoquesPeaton` método 3 `FUN_00460de0` (pisable `FUN_00460d30`); respuesta `FUN_0043c720` / `FUN_0043d110`; avisos `SimPeaton` 19 `FUN_00461790`, `MotorAliado` 32 `FUN_00445f20`, `ClassBicho` 9 `FUN_00558a40` (`MSGA_COLISION_MURO`) |
| Atasco | `FUN_00435d80` (método 10 del simulador) | contadores `sim+0xac` / `+0xb0`; el motor se rinde con su método 30 `FUN_004441a0` → `FUN_004421c0` (`DESTINOINALCANZABLE`); el seguidor responde con `FUN_0048e890` / `FUN_0048e8d0` |
| Motor hacia un punto | `FUN_00442a60` (estado 3, subestado 2) | dirección `FUN_0041efc0`, orientación `FUN_00616ee0` (`bicho+0x44`), diferencia a [−180, 180) `FUN_00441070`, `ceil` `FUN_00440f70`, paso y giro `FUN_00461220` → `FUN_004354e0` |
| Rejilla: crear / mundo→celda | `FUN_00489b60` / `FUN_00489ae0` | origen una celda por debajo del borde; truncar |
| Motor: conducción / rendirse | `FUN_00442a60`, método 16 `FUN_00445d10` / `FUN_00441af0` | llegada a menos de 1 en el subestado 2 (destino y celdas, método 21 `0x443f80`); puntos entre sectores con el método 22 `FUN_00443d70` y el subestado 3 `FUN_00442780` (alcanzado al entrar en el sector siguiente) |
| Simulador: paso de un sector a otro | `SimPeaton` método 17 `FUN_00461de0` | pisable y desnivel; si no es el sector del punto (`sim+0xe8`, que pone `FUN_004609f0` desde el subestado 3), empuje hacia la mitad de la arista buena |
| Motor: fijar punto | método 20 `FUN_00443b30` (lo llama el 21 cada tick) | punto, rumbo hacia él, estado 3/1; el 21 lo deja en 3/2 |
| Seguidor: tick | `FUN_0048e790` | punto de la ruta `FUN_0048daa0` (punto `FUN_0048bcc0`, envío `FUN_0048cad0`), celda `FUN_0048d5c0`; distancia al punto `FUN_0048cd10`; sector alcanzado `FUN_0048df40` |
| Centro y caja del sector | `FUN_006143c0` | centro (media de los vértices) en `+8`, `+0xc`, su z en `+0x10`; caja en `+0x54…+0x60`; factor de coste `+0x1c` = 1,0 |
| Búsqueda de ruta | `FUN_0048d1c0` → A* `FUN_0048b2d0` | coste `FUN_0048aaa0` (entre puntos medios de arista), estimación `FUN_0048aba0`, lista abierta `FUN_0048a710`, camino `FUN_0048a770` |
| Comprobador de ruta del peatón | `FUN_005b3680` (el de agua: `FUN_005b3820`) | arista cruzable `FUN_005b3610` (desnivel `FUN_005b3250(15, 20)`); holgura 11/4 con `FUN_00439510`; ancho `FUN_0048a860` |
| Choque de dos formas | `FUN_0043e170` | círculo, cuadrado y polígono; comprueba la altura (el pie de B ≤ `z` de A + alto de A, y `z` de A < lo alto de B); dos cilindros (caso 2): `dx² + dy² < (R + r)²` |
| Búsqueda en la rejilla | `FUN_0043f300(ctx, punto, ángulo, volumen, función, 0)` → `FUN_0043f230` por elemento | celdas de 256 desplazadas 128 sobre punto ± (radio + 0,5); `FUN_0043e170` contra el volumen del elemento (`bicho+0x50`) y, si chocan, la función |
| Longitud en horizontal | `FUN_0041d1f0` | `√(x² + y²)` |
| Vehículo que revienta | `ClassAcExplotaVeh`, vtable `0x6ed6a4`, lector `FUN_00506380`; `ReceptorImpactosVeh`, vtable `0x6ed680` (impacto `FUN_00506230`, al ceder `FUN_00506290`); `AnimLlamaradasDinamico`, vtable `0x6ed3ac` (constructor `FUN_00501ed0`, lector `FUN_00500990`, empieza `FUN_00500ca0`, arde `FUN_00502380`, se apaga `FUN_004ff9f0`); una llama `FUN_005020b0`; escombros `FUN_00483990` → `FUN_00483060` | receptor `DISPARO` 30, `BOMBA` 1, `EXPLOSIONMENOR` 1; tipo `0x10`; fuego `.ANM` `GRNDEXPL`, `.SEC` `EXPL_SOLIDA2`, `.TIEMPO` 48, `.SECEXPLO` `EXPLOTADO` (a `.TIEMPO − 4`, `+0xcc`), bucle `YAMA` ([explosiones.md §1.10](../motor/explosiones.md#110-los-vehículos-que-revientan-acexplotaveh-obs)) |
| Escombros | casa: `FUN_00500df0` → `FUN_00628540` (tabla `0x772bc8`) → `FUN_00483bd0`; vehículo: `FUN_00483990`; cada trozo `FUN_00483060` (`PSTExpl`); su acción `ClassAcBoundAround`, vtable `0x6eb9c4` (constructor `FUN_004e5c90`, tick `FUN_004e5da0`); chispas `ClassAcPSChispas`, vtable `0x6ee7f0` (`FUN_00521070`) | 8 por material (casa), 10 (camión); gravedad `rand % 1000 · 0,001 − 1,5`; botes ×0,8 en planta y ×−0,4 arriba; se van tras 300 ticks o 5 botes ([explosiones.md §1.11](../motor/explosiones.md#111-los-escombros-obs)) |
| Chispas | `ClassAcPSChispas`, vtable `0x6ee7f0`: constructor `FUN_00521070`, lector `FUN_00521750` (registros `FUN_00520740`), crea los sistemas `FUN_005213d0`, tick `FUN_00521150`, mensajes `FUN_00520e60`, pinta `FUN_00520df0`; cadena `0x6e2430`. `ClassFireBolt`, vtable `0x6e2268`: constructor `FUN_0047e500`, colores `FUN_00480020` (`FUN_0047da10`), chispas `FUN_0047dba0`, libres `FUN_0047e340`, caja `FUN_0047df10`, mover `FUN_0047dd20`, una chispa `FUN_0047e470`, edad `FUN_0047e2e0`, nacer `FUN_0047e0d0`, volar `FUN_0047c830`, pintar `FUN_0047de20` → `FUN_00486ec0` → `DPIXEL` `FUN_004867b0`; contador de fases `0x77c8e4` | 32 chispas de 32 ticks, 5 nacen por tick, caja de 100, 2 × 2 píxeles; `MSGA_CHISPAS_OFF`/`ON`, `MSGA_BURBUJAS_REALEND` ([explosiones.md §1.14](../motor/explosiones.md#114-las-chispas-classacpschispas-obs)) |
| Volumen de ordenación de un bicho | `FUN_00558d40(alto, radio)` → `FUN_00582030` sobre `gráfico+0x4c` | círculo: trozo `(0, 20)`, barril `(−1, 40)`, llama de vehículo `(40, 40)` ([explosiones.md §1.13](../motor/explosiones.md#113-la-lista-de-dibujo-y-el-volumen-de-cada-bicho-obs)) |
| Lista de dibujo de cada fotograma | `FUN_00622c50`: inserta `FUN_00622b00` → `FUN_00622790`; los del bit `0x1`, al final (`FUN_006220a0`); pinta `FUN_006224e0` | hasta 600 nodos y 100 aplazados ([orden-dibujado.md §5](../motor/orden-dibujado.md#5-entidades-observado-en-parte)) |
| Pasar impactos | `ClassAcTransmiteImpacto`, vtable `0x6efabc`: lector `FUN_005356b0` (`.CEREBRO`), mensajes `FUN_00535760`; buscar un bicho por nombre `FUN_005ca5e0`; mensaje de depuración `FUN_0062ebc0` | sin receptor no hace nada (`DEPO_SUB`) ([explosiones.md §1.15](../motor/explosiones.md#115-los-casos-sueltos-obs)) |
| Casa que cae con otra | `ClassAcCasaLogica`, vtable `0x6ec2ec`: lector `FUN_004f0b50` (`.TOKENCASA`), tick `FUN_004f0c00`, mensajes `FUN_004f0ce0`; el aviso, desde `FUN_00500750`; `acCasa` (`ClassAcCasa`, vtable `0x6ebf84`, mensajes `FUN_004efd50`) con `MSGA_ARGG` → `FUN_004eec60`; `MSG_DESACTUAR` de `ClassBicho` en `FUN_0055b380`; `ClassIntendencia` (vtable `0x6e0644`, `mundo+0x1454`), método 3 `FUN_00466650` | `MSGA_EXPLOTA_AVISAME_AL_EXPLOTAR`, `MSGA_EXPLOTA_AHORAEXPLOTO`; los de dentro, `BOMBA` 100 ([explosiones.md §1.15](../motor/explosiones.md#115-los-casos-sueltos-obs)) |
| Quemar al que toca lo que arde | `MSGA_COLISION_DINAMICA` en `FUN_00501b40` → `FUN_004ff680` → `ProductorDanoDef` (vtable `0x6ed410`, lector `FUN_00500270`) método 1 `FUN_005004c0` → `FUN_00587990(emisor, receptor, tipo, potencia)` | `FUEGO` de potencia `.QUEMA` (`+0x14`); ningún dato lo da; mientras `+0x28` = 1, hasta el método 4 del receptor (`FUN_00501530`, `FUN_005018f0`), que lo saca de la lista de la física ([explosiones.md §1.6](../motor/explosiones.md#16-lo-que-se-destruye-classacexplotabase-obs)) |
| Boquete de la bomba y del barril | `FUN_004e4c10`, `FUN_004e3af0`; la lista de `FUN_006223d0` | volumen de ordenación `(20, 10)`; el barril luego `(−1, 40)` en `FUN_004e42f0` |
| Barrera que se rompe | `ClassAcExplotaTilesBarrera`, vtable `0x6ed614`: lector `FUN_00505cd0`, teselas `FUN_005053d0`, tick `FUN_00506010`, mensajes `FUN_005057e0`, lanzar `FUN_00505560`; `ClassAcBarrera`, vtable `0x6eb67c`, mensajes `FUN_004e2d90` | solo con `ATROPELLO` (3); a los 100 ticks, `MSG_DESORGANIZAR`, `MSG_DESACTUAR`, `MSGA_ARGG` ([explosiones.md §1.15](../motor/explosiones.md#115-los-casos-sueltos-obs)) |
| Sacudida | `FUN_0062e540` (la pone), `FUN_0062e520` (tick, desde `FUN_0059bad0`), `FUN_0062e570` (curva, `0x772e50`), `FUN_006224e0` (mueve lo que pinta); objeto `mundo+0x144`, contador `DAT_007d10bc` | la bomba: 10 ticks, amplitud 1 ([explosiones.md §1.12](../motor/explosiones.md#112-la-sacudida-obs)) |
| Impactos en un vehículo | `acPilotaje` `MSGA_IMPACTO` → `FUN_0051d9d0` | con `.REPARTEIMPACTO` (`+0x3c`, 0 por defecto) reparte la potencia entre los pasajeros vivos; `MSGA_VEHICULO_EN_APUROS`, `MSGA_ULTIMO_PASAJERO_MUERTO` |
| Pasadas de física por bicho | `FUN_004406a0` | mover (sin fase `0x10`), contactos entre bichos (solo `0x10`, solo los que tienen simulador), cerrar el tick (`SimPeaton` método 10, `FUN_00461c90`) |
| Fase `0x10`: bichos cercanos / un bicho contra otro | `FUN_00440010` (y su vuelta, `0x43ffc0`) / `FUN_0043f4a0` | rejilla de la física `0x776fb8` (`FUN_00583e70`; la vacía `FUN_00583e10`, la llena `FUN_0043eb40`); el otro sin simulador, con `ParachoquesNulo` sobre `bicho+0x50`; avisa a los dos (`MSGA_COLISION_DINAMICA`); a `FUN_0043e170` (`0x43f880`–`0x43f8e2`) el que busca de primero (`esi+0x18`) y el otro de segundo (`ebx`): en altura, `z2 ≤ z1 + h1` y `z1 < z2 + h2` |
| Forma contra forma | `FUN_0043e170`; cilindro y polígono `FUN_0043db30`, dos polígonos `FUN_0043ac60` | alturas `z₂ ≤ z₁ + h₁` y `z₁ < z₂ + h₂`; dos cilindros `d² < (r₁ + r₂)²` |
| Bits de fase de `SimPeaton` | método 4, `FUN_00460aa0` | `0xff`: el peatón mira sus contactos cada tick |
| Lista de la física | `[0x7b72f0]+0x218`, bit 2 de `bicho+0x38`; entrar `FUN_00619830`, salir `FUN_00619940` | la llena `CHOC` de `.LISTAS`; la dejan `ClassAcMuerte` (cuerpo), `ClassAUCamuflarse`, subir a un vehículo (`FUN_005375c0`), los receptores de lo que se destruye, la bomba y el barril |
| Leer `.LISTAS` | `FUN_005aa0f0` (`lstrcmpiA`) | `EJEC` `FUN_006195e0`, `CHOC` `FUN_00619830`, `SELE` `FUN_00619710`, `VISI` `FUN_00619980` (también `.OCLU 1`), `TIP` `FUN_00619760`; el editor la escribe en `FUN_004a5060`; `FUN_005690b0`, igual, sin llamadas |
| Bando de un bicho | `FUN_0040893b` = `FUN_00559320` | `bicho+0x108`, o `+0x10c` si es 0 |
| Respuesta a otro bicho | `ParachoquesPeaton` método 6, `FUN_00460840` | 3 (corregir la velocidad), salvo `FUN_004365c0` (mismo objeto), el otro de prioridad 1 con `parachoques+0x20` (el motor pidió moverse) o el bit `0x10` de `+0x24` |
| Seguidor: mensajes | `FUN_0048f250` | `MSGA_COLISION_DINAMICA` si `[0x18]` (ruta, `FUN_0048d1c0`), el otro sólido, prioridad > 1 (5 por defecto) y delante a menos de 30° |
| Respuesta del peatón | `ParachoquesPeaton` método 5 (`0x4607e0`) | 3 = corregir el paso (`FUN_0043e9d0`) |
| Corregir el paso | `FUN_0043e9d0` → `FUN_0043d110` / `FUN_0043c720` | órbita `FUN_0043cd70`; parar `FUN_004356b0` |
| Límite del paso / bloqueado | `SimPeaton` método 16 (`0x460b70`) / método 12 (`0x4355e0`) | paso ≤ radio, giro ≤ 45°; `sim+0xa8 = 1` |
| Simulador del peatón | `SimPeaton`, vtable `0x6dffdc`, constructor `FUN_00461070` | un solo `ParachoquesPeaton` (vtable `0x6dff98`) en `sim+0x24` (`FUN_00434f80`, método 3); prioridad `sim+0xc` = 1 (método 6 `0x435070` devuelve `sim+8`) |
| Velocidad del peatón | `SimPeaton` método 15 `FUN_00461ae0` → `FUN_00435110` (`FUN_00437d00`), `FUN_00434fb0`; la última, en el método 10 (`FUN_00435d80` → `FUN_004350a0`, `sim+0x90`) | `v·0,3`; completar hasta el paso del motor; `0,8·v + 0,2·última` ([navegacion.md](../motor/navegacion.md#el-paso-del-simulador-observado)) |
| Máscara de fases del motor | `FUN_00460980(máscara, reiniciar)`; la ponen `FUN_004421c0` (comando) y `FUN_004474e0` (`MotorAndante`), y `FUN_00442a60` al llegar | `0xfb` siguiendo una ruta (`motor+0xa4`), `0xff` si no; `sim+0xb4` → `+0xb8` en `FUN_00461220`; el método 9 (`FUN_00460c70`) da al parachoques `+0x20 = sim+0xa4`, `+0x24 = ~sim+0xb8 \| sim+0xbc`, `+0x28 = 0`; el método 10 hace `sim+0xbc &= +0x28` |
| El paso pedido al simulador | `[sim+0x8c]` → `sim+0x3c` (`ISimInercias`, constructor base `FUN_00436130`): fuerzas en `+0x3c`, `+0x4c`, `+0x5c`; paso pedido en `+0x68…+0x70`, giro en `+0x74`; `[sim+0x88]` → `sim+0x78` (la velocidad) | el motor **suma** su paso (`FUN_004354e0`, que pone `sim+0xa4` solo con lo suyo); el método 14 (`FUN_00435a80`) lo vacía todo tras integrar |
| Apartarse del que pasa | `SimPeaton` método 22, `FUN_00461560` | lo llama `FUN_0043f4a0` sobre el simulador del otro, después del método 6 del parachoques y responda lo que responda; si el otro no pidió moverse: `k·(−vy, vx)` con `k = 1/(0,3·|v| + 1)` (`0x6dec48`), `v` el paso del que lo toca (contacto `+0x24`), hacia el lado contrario a `+0x18` (`−(d·v)/(|d|² + dz²)·d`); solo si lo pedido es menor que `k`; ±0,1 en los dos ejes si los centros (contacto `+8`, `+0x14`, de `FUN_0043e170`) están a menos de 0,1 |
| Separarse de un peatón quieto | `SimPeaton` método 21, `FUN_00461910` | tras una respuesta distinta de 0, al propio simulador; antes `FUN_00435af0` (el método 34 del motor, `FUN_00446110` / `FUN_0044a370`, y el impulso del método 27, `FUN_00460ab0`, solo con prioridad mayor); si no pidió moverse, `|v|² < 0,01` y el otro es de prioridad 1: `7,5/|d|·d` (`0x6e0088`) hacia fuera; `(±0,1, ±0,1)` si `|dx| + |dy| < 0,01` |
| La orden directa de los soldados | `MotorAndante` método 20 `FUN_00448710`, método 16 `FUN_00449ed0` → `FUN_00447cf0(+0x88)`, método 30 `FUN_00448cf0`, estados `FUN_004474e0`, rendirse `FUN_004470d0`, destino intermedio `FUN_00446ab0` | objetivo `+0xa0`, destino inmediato `+0x60`, intermedio `+0x94`, giro al llegar `+0x98`, pendiente `+0x9c`, alcance `+0x88` = 4 (`0x6de414`), velocidad `+0x58` / `+0x8c` ([obstaculos-choq.md](../motor/obstaculos-choq.md#el-motor-de-los-soldados-rodea-lo-que-toca-motorandante-observado)) |
| El rodeo de los soldados | métodos 33 `FUN_0044a2c0` y 34 `FUN_0044a370` (`MSGO_MOTOR_GETENMARCHA` al otro, `FUN_0041d100`); círculo `FUN_00449270`, arista `FUN_00448d40`, conducir `FUN_00448210` | modo `+0xb4` (olvidado 12 ticks después de `+0xf8`), centro o recta `+0xc0…+0xcc`, lado o final `+0xd0`, rumbo `+0xd4`, lado de la arista `+0xd8`, estado guardado `+0xb8`, `+0xbc` |
| Del contacto CHOQ al motor | `ParachoquesPeaton` método 5 `0x4607e0` → `SimPeaton` método 20 `0x460b50` → `FUN_004351e0` → método 33 del motor | si `sim+0xbc` no tiene el bit 8; luego `+0x28 \|= 8` y responde 3 |
| Contacto círculo–polígono | `FUN_0043db30` | tipo 4 (siguiente en `[6],[7]`, anterior en `[8],[9]`, `n = (e.y, −e.x)/\|e\|`), 3 (vértice) o 1 (dentro) |
| Id de un objeto | `bicho+4`, su sitio en el registro de objetos (`FUN_00616ba0`, desde `FUN_0062a550`) | desempate de los métodos 21 y 22 |
| Generador de la física | `0x7772c8` (MSVC, `FUN_005c0930`); semilla `"FISICA_SEED"` en cada paso (`FUN_004367d0`) | desempate de la órbita con el bicho en el centro |
| Obstáculos de la rejilla del seguidor | `FUN_0048a390`, prioridad `FUN_00437410` | fuera los `FL_NOSOLIDO` y los de prioridad ≤ 1 (los peatones) |
| Búsqueda en rejilla | lanzar `FUN_0048e1b0`, preparar `FUN_004882c0`, buscar `FUN_00489430`, camino `FUN_0048a0c0` | celda 25 (`0x6e263c`); mensajes en `FUN_0048f250` |
| Rodear (motor) | `MotorAliado` método 33 (`FUN_00446060`) → `FUN_00444790` / `FUN_00444200` | modo `motor+0xdc = 2`, radio `+0xf0`, lado `+0xf8`, desvío `+0xf4` |
| ¿Línea recta de A a B? | `FUN_005b2f30` | SEC + CHOQ; la usan `SeekToPoint` (`FUN_004880d0`), `SeekBackToPath` y el seguidor de ruta `FUN_0048daa0` |
| Forma del bicho | `CILINDRO` → tipo 2 (`0x56c0ea`) | el comando: `.R 10 .H 40` |

### La misión: objetivos, final y puntuación

En detalle, en [mision.md](../motor/mision.md); los eventos, en [ruidos-eventos.md](../motor/ruidos-eventos.md).

| Qué | Dónde | Notas |
| --- | --- | --- |
| `ClassIntendencia` | `mundo+0x1454`, vtable `0x6e0644`; subclases de `0x6e09ac` a `0x6e1f64` | método 4 evento 3, 10 veto, 13 empezar, 14 lector, 21 tick |
| Lector de `.INTENDENCIAINFO` | `FUN_004696e0` | listas: comandos `+4`, objetivos `+0x10`, vehículos `+0x1c`; nombre → bicho `FUN_005ca5e0` |
| Tick / máquina / evaluación | `FUN_004683f0` / `FUN_004671c0` / `FUN_004656a0` | va antes que las acciones de todos; espera de 100 en `+0x2f84` |
| Código → texto y final | `FUN_00466870` (tabla `0x466cdc`) | derrota `FUN_00465e40`, aviso `FUN_00465d70`; modo de pantalla en `mundo+0x104` |
| Misión 1 | veto `FUN_0046b640`, tick `FUN_0046b710` | retiene el final hasta que se apaga la radio |
| Puntos de salida de las patrullas | `FUN_00466540`, desde `FUN_00549f40` | `EXITPOINTS` |
| Puntuación | daños `FUN_005c05b0`, tiempo `FUN_005c0650`, méritos `FUN_005c07c0`, rango `FUN_005c0880`; pantalla `FUN_005741d0` | |

### Comandos: retratos, energía y selección

Detalle en [comandos.md](../motor/comandos.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| Ventana de las caras | `ClassVentanaCaras`, vtable `0x6fb93c`, constructor `FUN_0060e8d0` | `SANGRE.BMP` en `+0x98`, `MARC0000.RLE` en `+0x94` |
| Dibujo de marcos y barras | `FUN_0060c670` (método 15) | marcos cada 65 px; barra de `trunc(trunc(e·100/máx)·37/100)` filas, las de abajo |
| Descriptores de retrato | `0x6d5ba0` → `FUN_005e6fe0`, registros de `0x4c` desde `0x7b32b8` | nombre, WAD, tabla de animación, retrato de muerto; getter por índice `FUN_005e5fa0`, por nombre `FUN_005e5f20` |
| Animación de selección | tablas desde `0x7714a0`, `0x50` bytes por comando | 18 retratos: `1…8`, `7 6 7 8 …`, acaba en `6` |
| Orden a varios seleccionados | `ClassSubInterfaceMultiple` (vtable `0x6f9054`), método 9 `FUN_005e40f0` | el mismo punto a cada uno (`MSGA_MULTIPLEACTUASOBREPUNTO`); lo recibe `ClassSubInterfaceAliado` método 9 `FUN_005e0570` |

### Voces de los comandos

Detalle en [voces.md](../motor/voces.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| Tabla de frases | `0x76a4a8` | `char *[8][6][4]`: comando × tipo (`SE MV NM IM SD DI`) × hueco; vacíos → `""` (`0x6e0280`) |
| Nombre → índice de voz | `0x76a7a8` | `{nombre, índice}` × 8, el orden de la tabla de personajes |
| Orden de los huecos | `0x76a7e8` | 16 enteros: `0 1 2 3 1 3 0 2 3 1 2 0 2 0 3 1` |
| Iniciar las voces del bicho | `FUN_0055ef80` | índice en `bicho+0x240`, contadores en `bicho+0x244` |
| Decir una frase | `FUN_0055f9a0` (thunk `0x40a466`) | `(tipo)`; adelanta el contador si se dijo |
| Reproducir en el canal | `FUN_005f7640` → `FUN_005f7520` | 9 canales de 16 bytes en `0x7b68f8`, voces sonando en `0x7b68f0`; una sola a la vez, `DI` corta la suya |
| Empezar / liberar / liberar las terminadas / vaciar | `FUN_005f7360` / `FUN_005f7460` / `FUN_005f7770` / `FUN_005f74a0` | `fin = timeGetTime() + duración` (500 ms si 0) |
| Activar un subinterfaz | `FUN_005e70a0` | lo guarda en `+0x380` y llama a su método 6 |
| `SE` al activar | `ClassSubInterfaceAliado` método 6, `FUN_005de9f0` | si el estado `+0xdb4` no es 0 ni 1; el de varios (`FUN_005e1880`) no habla |
| `MV` al empezar a ir | `FUN_0041e960`, `FUN_0041e7d0`, `FUN_0041eab0` (métodos 23–25 de las acciones de usuario) | solo si el argumento de correr es 0 |

### Verbos de los comandos

Detalle en [verbos.md](../motor/verbos.md).

| Qué | Dirección | Notas |
| --- | --- | --- |
| Tabla de verbos | `0x7b1808`, llenada por `FUN_006d36f0` | registros de `0x94`: nombre `+0x00`, id `+0x20`, código `+0x24`, disponible `+0x2c`, activo `+0x30`, acción `+0x48`, subcomando `+0x50`, grupo de hueco `+0x70` |
| Lectura del subinterfaz | `FUN_005df700`; cada verbo, `FUN_005dcf70` | `ESTADO`, `ACTUALILUMINADO`, `MOCHILA`, `TSINTAXACTIVA`; verbos en `+0xd80` (`.TOKEN`, `.DISPONIBLE`, `.ACCION`, `.CURSOR`) |
| Verbo no disponible | `FUN_0055ef40(id)` → `FUN_005e0270` | pone `+0x2c` a 0 |
| Hueco compartido | `FUN_005dccd0`, `FUN_005dcd20` | pasa el hueco al siguiente disponible del mismo grupo (`+0x70`) |
| Tabla de iconos | `0x771c40`, registros de `0x28` | WAD de `OPCIONES`, imagen normal y marcada (`M_*`) |
| Tabla de armas | `0x7501e0`, registros de `0xa8` | `+0x04` nombre, `+0x24` alcance, `+0x28` (no visto), `+0x2c` enfriamiento, `+0x30` desenfundar, `+0x50` disparar, `+0x70` retardado, `+0x74` munición por defecto, `+0x78` gasto y divisor, `+0x7c` id del verbo ([disparo.md §1.2](../motor/disparo.md#12-la-tabla-de-armas-obs)) |
| Lectura de `auDisparar` | `FUN_00426560` | `.ARMAS` → `+0x98[i]`; `MUN*`, `FLECHAS`, `GRANADAS`, `PETARDOS` → `+0x48[i]` |
| Gasto / contador / recarga | `FUN_004273e0` / `FUN_004264b0` / `FUN_00427800` | tipo de disparo `FUN_004272f0`; ráfaga de metralleta `0x427e46`; truco `[0x781a38]` |
| Botiquín | `ClassAUBotiquin`, vtable `0x6dc72c` | dosis `+0x178` (6, `0x421f09`; `USOS` × 2 en `FUN_004218d0`); dosis `FUN_004215f0` (+34); aplicación `FUN_00421d90` |
| Balsa | `ClassAUManejaItem` → `FUN_0042dd90` (`MSGA_OBJETO_RECOGER`) | la atiende `ClassAcZodiac` |
| Bomba, la acción | `ClassAUManejaBomba`, vtable `0x6dd6b4`; lector `FUN_0042f750`, empezar `FUN_0042fed0`, tick `FUN_0042ebe0`, mensajes `FUN_0042f190`, cancelar `FUN_0042e640` (método 10 `FUN_0042e660` = 0), verbo vivo `FUN_0042f4b0` | soltar `FUN_0042f030` → `FUN_0042e820` (16 direcciones); recoger `FUN_0042ee40`; detonador `FUN_0042fa50`; entradas de `0x40` en `+0x28` (objeto `+0`, `.ACTIVABLE` `+0x30`, se arma al soltarla `+0x34`, llevada `+0x2c`, orden `+0x3c`), estado `+0x38`, contador `+0x3c`, ángulo `+0x44` ([verbos.md §1.13](../motor/verbos.md#113-la-bomba-obs)) |
| Bomba, el objeto | `ClassAcBomba`, vtable `0x6eb8d0`; fábrica `0x5c19b6`, constructor `FUN_004e49e0`, lector `FUN_004e45a0`, tick `FUN_004e55b0`, mensajes `FUN_004e4e60`, explotar `FUN_004e5480` | `.RETARDO` `+0x28` (150), `.RADIO` `+0x34` (200), `.POTENCIA` `+0x2c` (250), `.FUERZA` `+0x30` (10000), `.RELOJ` `+0x38` (1), `.ACTIVABLE` `+0x40` (0); estado `+0x24`, contador `+0x18`, explotada `+0x3c`; tic-tac `TKTK`; boquete `FUN_004e4c10`; daño en área `FUN_00575670` (abajo) |
| Cepo, la acción | `ClassAUManejaCepo`, vtable `0x6dd78c`; empezar `FUN_0042ff50`, tick `FUN_00430830`, mensajes `FUN_004306e0`, cancelar `FUN_0042ff80` (método 10 `FUN_0042ffb0`: no en el estado 5), verbo vivo `FUN_004305e0` | soltar `FUN_004303b0` (16 direcciones); recoger `FUN_00430200`; estado `+0x28`, contador `+0x2c`, `.TOKENCEPO` `+0x30`, ángulo `+0x50`, cepo `+0x54` ([verbos.md §1.14](../motor/verbos.md#114-el-cepo-obs)) |
| Cepo, el objeto | `ClassAcCepo`, vtable `0x6ec5ec`; lector `FUN_004f3390`, mensajes `FUN_004f35d0` (sin tick propio) | estado `+0x24` (3 armado, 4 saltado), velocidad de la animación `+0x74`; al saltar, `MSGA_IMPACTO` tipo `0xe` (`FUN_00587990`) y `SWCH` |
| La mano (`auCoger`) | `ClassAUCoger`, vtable `0x6dcb9c`; tick `FUN_004253e0`, al llegar `FUN_00424ea0`; `FLAGSRECOGER` `FUN_00424740` | `elemento+0x238 & comando+0x308`: 1 bomba, 2 balsa, 4 señuelo, 8–0x80 `MSG_ACTUASOBRE` al objeto ([objetos.md](../motor/objetos.md)) |
| `FLAGSUSAR` (`auUsar`) | `FUN_00432280` | `comando+0x304`: `0x200` / `0x400` / `0x800` |
| Reparto de `MSG_SOY_*` en el comando | `ClassBichoAliado`, `FUN_00560bf0` | cada mensaje → su `AuManeja*`, `AuGarfio`, `AuCogeBarril`, `AuEscalar` |
| Escalar, la acción | `ClassAUEscalar`, vtable `0x6dcfd4`; lector `FUN_004284b0` (`.ESCALAMUROS` → bit 1 de `bicho+0x30c`), `MSGA_ESCALAMURO` `FUN_00428870`, tick `FUN_00429600`, animación por fase `FUN_00428260`, mensajes `FUN_00429260`, parar `FUN_004285a0` | girarse al muro `FUN_00428700`; `SETTREPAR` `FUN_00428ce0` / `FUN_00429110`; estado `+0x28`, espera `+0x16c`, animación `+0x99` ([escalar.md](../motor/escalar.md)) |
| Escalera de mano | `ClassAcEscala`, vtable `0x6eebd8`; lector `FUN_00527710`, `SET_ESCALABLE` `FUN_00527450` (recorrido `FUN_006125a0` con `FUN_00527070`), desenrollar `FUN_00527170`, tick `FUN_00527d80`, mensajes `FUN_00527fe0`, `MSG_ACTUASOBRE` `FUN_00527df0`, recoger `FUN_00527f60` | sectores `+0x28`/`+0x2c`, bordes `+0x34`/`+0x30`, desnivel `+0x40`, estado `+0x4c`, `.PORTATIL` `+0x38`, `.BAJA` `+0x3c`; `auUsar` `FUN_00432720`/`FUN_00432c60`; `AuEscalar` `FUN_00428f50` ([escalar.md §8](../motor/escalar.md#8-las-escaleras-de-mano)) |
| Escalar, el motor | `MotorAliado` (vtable `0x6de0a4`) modo 4; empezar `FUN_00445210` (desde `FUN_00445830` / `FUN_00445800`), tick `FUN_00443400`, `SETTREPAR` `FUN_004462e0`; `SimEscalador` `0x6dfac4`, `ParachoquesEscalador` `0x6dfa7c` | fase `+0x98`, A `+0x104`, B `+0x110`, ángulo `+0x11c`, borde `+0x120`, cuerpo `+0x124` / `+0x128` (40), pausa `+0x12c`; suelo bajo el cuerpo `FUN_00436850` |
| Bordes escalables y caras del muro | cargador del SEC `FUN_006157b0` (`0x61593c`); caras `FUN_00570500` → `FUN_00570090` (lista en `[0x7812b8]+0x14e4`), toque `FUN_005703d0`; interfaz `FUN_005de580`, `FUN_005dffe0` | bit 1 de `borde+0x14` si el desnivel pasa de 8 (`0x6ded98`) |
| Cursor del interfaz de un comando | `FUN_005e0f10` | sin verbo: `0x15` sobre un elemento que usa, `0x20` (`CUR_PIOLET`) sobre una cara que escala (`FUN_005dffe0(píxel, 0, 0)`), si no `0x14`; con una acción en marcha, su método 15 (el de `AuEscalar`, `0x41cc90`, no hace nada) |
| Tabla de cursores | `FUN_006d5d10` → constructor `FUN_005ec4d0` | cada uno: nombre (`CUR_…`), id y hasta cinco fotogramas `{punto caliente, imagen de CURSORES.WAD, n}` (imágenes en `+0xc`, puntos en `+0x34`, `n` en `+0x5c`); `CUR_PIOLET` = `C_PICO.RLE`, (1, 8), id `0x20`; `CUR_USAR` (id `0x15`) = `C_USAR1.RLE` (0, 11) y `C_USAR2.RLE` (0, 9), `n` = 2 (la mano que tira de una palanca); `CUR_PISTOLA` (id `0x1c`) = `C_PIPA.RLE`, (0, 3); `CUR_NPISTOLA` (id `0x1d`) = `C_NPIPA.RLE`, (0, 11), la pistola donde no se puede disparar ([disparo.md §1.9](../motor/disparo.md#19-el-cursor-se-puede-disparar-ahí-obs)); `C_FLECHA.RLE`, (0, 0), id `0x14` |
| Animación del cursor | `FUN_005ec3a0` (por `0x40cabd`), una vez por frame de partida (`FUN_0059bad0` → `FUN_005ebf00`) | sube un contador (`0x7b363c`) y, cuando pasa de la `n` del fotograma (`+0xd0`), pasa al siguiente (de 5, o al 0 si el siguiente no tiene imagen) y pone su imagen y su punto caliente: cada fotograma dura `n + 1` frames (`CUR_USAR`: 150 ms) |
| El clic en el mapa | `FUN_0061d620` (mensajes `0x24`…`0x2c`) → `FUN_0061cd80` → `FUN_0061c610`; interfaz del comando `FUN_005eb880` | píxel del mapa en `0x7b748c` / `0x7b7490`; sin elemento `MSG_BOTON1VIRTUAL` (`0x2d`), con él `MSG_BOTON1SELECCION` (`0x34`); estructuras en `0x7b7470`, `0x7b749c`…; el punto y el sector (`[1…3]`, `[9]`) llegan por puntero: quién los calcula, abierto ([navegacion.md](../motor/navegacion.md#el-punto-de-un-toque-nuestro)) |
| Qué hay bajo el clic | `FUN_00618f60` (desde `FUN_0061c610`); la caja, `FUN_0055c370` (método 7 de `ClassBicho`); `.BOXSELECCIONREL`, `FUN_0055aa20` | lista de selección (`SELE`) `mundo+0x230` (`+0x248` es la de `TIP`); caja de pantalla `bicho+0xe8`…`+0xf4`; gana el de mayor `y` (`+0xc`); con `.BOXSELECCIONREL` (`+0x144` = 1, `+0x148`…`+0x154`), esa caja alrededor del punto proyectado; si no, el rectángulo del gráfico (`FUN_00404020`) ([navegacion.md](../motor/navegacion.md#qué-hay-bajo-el-toque-observado)) |
| Caja de bombas | `ClassAcCogeBombas`, constructor `FUN_004f8470`; `MSGA_RECOGE_BOMBAS` desde `FUN_0042f190` | `+0x238 = 0x100`, `+0x23c = 0x4000` |
| Señuelo, la acción | `ClassAUManejaSegnuelo`, vtable `0x6dd82c`; empezar `FUN_00431c40`, tick `FUN_00430e00`, mensajes `FUN_00431a80`, cancelar `FUN_00430a90` | interruptor `FUN_00430ff0`; recoger `FUN_00431270`; soltar `FUN_00431bb0` → `FUN_00431430` (16 direcciones) → `FUN_00559ed0`; estado `+0x38`, interruptor `+0x44`, ángulo `+0x48` ([verbos.md §1.10](../motor/verbos.md#110-el-señuelo-obs)) |
| Señuelo, el objeto | `ClassAcSegnuelo`, vtable `0x6eecf0`; constructor `FUN_00528570`, lectura `FUN_005288c0`, tick `FUN_00528700`, mensajes `FUN_005289d0` | encendido `+0x28`, contadores `+0x2c` / `+0x30`, `.INTERVALOSND` `+0x34`, sonido `DCOY` en `+0x38` |
| Alcance de la mano | `FUN_0055aca0`, distancia entre volúmenes `FUN_00439980` | `bicho+0x17c` = 2 (`0x6de424`) |
| Mostrar u ocultar el gráfico de un bicho | `FUN_00559340(1 / 0)` | `bicho+0x120` |
| Poner un objeto delante | `FUN_00559ed0(objeto, ángulo relativo, sólido)` | a `radio + radio + 1`; `sólido` = 1 pasa las fases `0x18` a la física (`FUN_00440d90`) |
| Meter un objeto en el contenedor | `FUN_00559d60` | `MSGA_ENTRAENCONTENEDOR` al comando, `MSGA_ENTRADAENCONTENEDOR` al objeto; `objeto+0x134` = `comando+0x130` |
| Buscar en el contenedor por nombre | `FUN_00557c40` | `strncmp` con `bicho+0x14` |
| Balsa, la acción | `ClassAUManejaItem`, vtable `0x6dd5f4`; lector `FUN_0042d710`, empezar `FUN_0042e5c0`, tick `FUN_0042e120`, cancelar `FUN_0042d840` (método 10 `FUN_0042d860` = 0) | recoger `FUN_0042e380` → `FUN_0042dd90` → `FUN_0042d900`; soltar `FUN_0042dc90` → `FUN_0042d880`; `.OTOK` `+0x28`, `.ITTOK` `+0x48`, `.BICHOSOLTAR` `+0x68`, estado `+0x24` ([verbos.md §1.11](../motor/verbos.md#111-la-balsa-obs)) |
| Balsa, el objeto | `ClassAcZodiac`, vtable `0x6effc4`; tick `FUN_0053e790`, mensajes `FUN_0053e110`, recoger `FUN_0053de80`, espera `FUN_0053e6b0` | estado `+0x24` (3 a flote, 4 inflándose, 5–6 plegándose, 7 plegada, 8 pinchada), contador `+0x28`, `+0x38` salió del contenedor |
| La mano se gira hacia el elemento | `FUN_00424cd0` | ángulo `+0x170`, contador `+0x174` = 3, estado 5 |
| Registro de acciones | `0x7af978`, 134 registros de `0x24`, llenado por `FUN_006cf7b0` | nombre, fábrica, de usuario `+0x10`; máscaras `+0x14`, `+0x18` (coger), `+0x1c` (usar) ([objetos.md §1.4](../motor/objetos.md#14-las-máscaras-de-cada-acción-obs)) |
| Sumar las máscaras de una acción | objeto: `ClassBicho` método 12, `FUN_0055d920`; comando: `ClassBichoAliado` método 12, `FUN_00561f00` | objeto `+0x238` / `+0x23c` (y `+0x234`, cuyo bit 1 es ser blanco de las armas, [mirilla.md §1.5](../motor/mirilla.md#15-a-quién-se-le-puede-dar)); comando `+0x308` / `+0x304`; `acSerEspia` suma `0x40` a `+0x304` |
| Toque sin verbo sobre algo que se usa | `FUN_005de3f0` (`elemento+0x23c & bicho+0x304`) → `FUN_005de4d0` | cancela la acción y arranca `auUsar` (acción 44, pseudoverbo 0x23); cursor `0x15` en `FUN_005e0f10` |
| `auUsar` | tick `FUN_00432c60` | anda hasta el elemento, se gira y le manda `MSG_ACTUASOBRE` |
| Barril, la acción | `ClassAUCogeBarril`, vtable `0x6dca1c`; empezar `FUN_00423740`, tick `FUN_004237a0`, mensajes `FUN_00423fa0`, cancelar (soltar) `FUN_00423ed0`, sonidos `FUN_00423720` | dónde cae `FUN_00423bd0(sólido)` (32 + 32 direcciones); estado `+0x160`, contador `+0x164`, barril `+0x170`, destino `+0x174` ([verbos.md §1.12](../motor/verbos.md#112-el-barril-obs)) |
| Girar de golpe | `FUN_00616ef0` | escribe la orientación |
| Sonido de una vez | `FUN_005d7290` → `FUN_005d6e70` | sin posición; el barril, a 0,75 |
| Mensajes de los objetos (método 4) | señuelo `FUN_005289d0`, bomba `FUN_004e4e60`, mina `FUN_00511aa0`, cepo `FUN_004f35d0`, balsa `FUN_0053e110`, barril `FUN_004e3ed0`, uniforme `FUN_00536b90` | |
| Prioridad de las acciones | `FUN_0041cf70`, `FUN_0041e1c0` | toma el motor la de `CARISMA` mayor o igual |
| Acción de usuario en curso | `bicho+0x33c`; cambiarla, `FUN_00560100` (thunk `0x40deea`) | a la anterior, métodos 10 y 13 (cancelar); a la nueva, método 12 (`(subcomando)`, empezar) |
| Camuflarse | `ClassAUCamuflarse`, vtable `0x6dc90c` | estado `+0x28`, contador `+0x34`; empezar `FUN_004231d0`, tick `FUN_004234c0`, cancelar `FUN_00423010`, método 10 `FUN_00423090`; camuflado `bicho+0x21c` |
| Bucear | `ClassAuBucear` (de `ClassAcUsuarioGoto`), vtable `0x6dc834` | buceando `+0x160`; empezar `FUN_00422b10`, tick `FUN_00422e30`, cancelar `FUN_00422d50`, mensajes `FUN_004222a0`; condición `FUN_004226f0`; `MSGO_MOTOR_SETBUCEAR` `FUN_004221a0`; ir a la balsa: elemento `+0x19c`, yendo `+0x16c`, tocada `+0x170` bit 1; cursor: método 15 `FUN_00422030` (`+0x164`), método 14 `FUN_00422010`; `IT_TRAJEBUZO` (registro `0x7b20b4`): cursores `0x15` / `0x14` ([verbos.md §1.8](../motor/verbos.md#18-camuflarse-y-bucear-obs)) |
| `MSGO_MOTOR_SETBUCEAR` en el motor y el simulador | `FUN_004413a0` → `FUN_00461440` | motor `+0x98`, `SimPeaton+0xd8` (y su parachoques `+0x18`); lo rechaza `FUN_00437f20(máscara de tipos de sector, x, y, radio)`: tierra al bucear, agua profunda al salir |
| Sectores que pisa el cuerpo | `MSGO_MOTOR_GETSECTORESPISADOS` (`FUN_00446650`) | lista del motor en `+0x6c` (cuántos) y `+0x70`, 8 como mucho; la vacía el método 28 (`0x441390`) y la llenan el 32 (`FUN_00445f20`, los vecinos tocados que no frenan) y el 29 (`FUN_00441b50`, el del centro) ([verbos.md §1.8](../motor/verbos.md#18-camuflarse-y-bucear-obs)) |
| Visto en el tick anterior | `bicho+0x230`, de `FUN_0055c0a0` | el bit `0x2000` (`FL_VISTOAUX`) de `bicho+0x228` |
| Pedir / soltar una animación | `FUN_0055fde0(nombre, velocidad, modo, ?)` / `FUN_0055fd30` | nombre `bicho+0x3ac`, velocidad `+0x3dc`, modo `+0x3a8`; duración `trunc(|b / velocidad|)` en `+0x3d0` (`FUN_0055a700`) |
| Quitar / volver a poner en dos listas del mundo | `FUN_006199d0`, `FUN_00619940` / `FUN_00619980`, `FUN_00619830` | sobre `[0x7b72f0]`, listas `+0x260` y `+0x218`; bits `0x10` y `2` de `entidad+0x38` |
| Estado del interfaz de un comando | `ClassSubInterfaceAliado+0xdb4` | 2 libre, 3 pedido, 4 en marcha (`+0xdbc` verbo en marcha), 5 cambio; tocar `FUN_005dfeb0`, arrancar `FUN_005de2b0`, cada fotograma `FUN_005e14b0`, toques en el mapa `FUN_005e0570` |
| Qué verbos se ven | `FUN_005def30` | `+0x44` del verbo → método 17 de su acción en `+0x2c`; con un verbo en marcha de `+0x38` = 0, solo él |
| Parámetro de dibujo del bicho | `FUN_0055c370` → `FUN_00582d50` → `FUN_00582110` (`sprite+0x4c`) | camuflado 1; agua: `sector+0x24 >> 1` o 1 |
| Blit con mezcla al 50 % | `ClassDC2D` (vtable `0x6fc7e8`) método 7 → `FUN_00636990`; filas `FUN_0064a220` / opacas `FUN_0064a150` | filas desde `[0x7d2b80] − 1` |
| Tabla de efectos | `0x770c00`, registros de 12 bytes | `{código, WAV, descripción}`; `BUCE` → `BUZO.WAV`, `DCOY` → `SEGNUELO.WAV`, `RABC` → `ESFUERZO.WAV`, `RABS` → `BARRIL.WAV`, `TKTK` → `TICTAC.WAV`, `XPLO` → `EXPLOSI.WAV`, `SWCH` → `SWITCH.WAV`, `CUCH` → `CUCHI.WAV`, `HERI` → `HERIDO.WAV`, `PIPA` → `PISTOLA.WAV`, `FUSL` → `FUSIL.WAV`, `METL` → `METRLANC.WAV`. En memoria, cada código va al revés (`HCWS`); `RABS` y `RABC` se quedaron así en el port, y en la tabla son `SBAR` y `CBAR`. Son 63 registros |
| Sonido unido | objeto `FUN_005d8b20`; posición `FUN_005d7300`; encender/apagar `FUN_005d8570`; tabla `0x7b11d0`; cada fotograma `FUN_005d7dd0` → `FUN_005d7ca0` | volumen × (1 − d/800), panorama dx/800 |
| Sonido unido a un bicho | objeto `FUN_005da6d0` (bicho, 2, código, volumen); posición del bicho `FUN_005da490`; encender/apagar `FUN_005d9840` | el del señuelo |
| Contador en pantalla | `ClassVentanaBalas`, vtable `0x6fb574` | sin analizar |
| Cuchillo | `ClassAUAcuchillar`, vtable `0x6dc40c` (de `ClassAcUsuarioGoto`); lector `FUN_0041ed00`, tick `FUN_0041f570`, mensajes `FUN_0041f180`, método 10 `FUN_0041eda0` (= 1), empezar `FUN_0041ed50`, parar `FUN_0041f080`, terminar `FUN_0041ed10`, apuñalar `FUN_0041edc0`, ángulo `FUN_0041efc0` | estado `+0x160`, correr `+0x164`, apuñalado `+0x16c`, objetivo `+0x174`, contador `+0x18`; golpe = `MSGA_IMPACTO` tipo 7, potencia `0x78` ([verbos.md §1.15](../motor/verbos.md#115-el-cuchillo-obs)) |
| "Ir a" de las acciones de usuario | punto `FUN_0041e7d0` (método 24), elemento `FUN_0041eab0` (método 25); cada tick `FUN_0041e4e0` → `FUN_0041e240`; ruta nueva al cambiar de sector `FUN_00404c46`; pedir ruta `FUN_0048d910` | elemento `+0x9c`, destino `+0x30..+0x38`, su sector `+0xa0`, directo `+0x40` = 0; al acabar sin llegar, bits `0x20` (`NM`) y 2 (`IM`) de `+0x2c` |
| Cuerpos a cuestas | `ClassAUGarfio`, vtable `0x6dd0ac` (de `ClassAcUsuarioGoto`); empezar `FUN_00429920`, mensajes `FUN_00429e40`, tick `FUN_0042a290`, soltar `FUN_0042a490` (8 ángulos absolutos), parar `FUN_0042a950`, método 10 `FUN_00429940` (= 1), guardar `FUN_0042aa00` | estado `+0x160`, cuerpo `+0x170`, llevándolo `+0x174`, ángulo del cuerpo `+0x1a8`; sprite encima `FUN_005ed070`, quitarlo `FUN_005ed720(0)`, ángulo `FUN_00616ee0` ([verbos.md §1.16](../motor/verbos.md#116-los-cuerpos-obs)) |
| Cuerpo a cuestas por gráfico | tabla `0x750898`, registros de `0x40` | `ESPIA`, `ESPIAA` → `MUERTO`; `ESPIADES` → `MUERT-ED`; `COMANDO` → `MUERTO-C`; `COMADES` → `MUERT-CD` |
| `MSGA_IMPACTO` | `FUN_00587990(emisor, receptor, tipo, potencia)`; cadena `0x6dcaa0` | registro `{tipo +0, x y z +4..+0xc (del receptor), potencia +0x10, emisor +0x14}`; tipos 0 disparo, 1 explosión, 7 cuchillo, `0xe` cepo ([muerte.md](../motor/muerte.md)) |
| La muerte | `ClassAcMuerte`, vtable `0x6ede14`; tick `FUN_005129d0`, impacto (método 4) `FUN_005135c0`, muerte instantánea `FUN_00512790`, daño `FUN_00513210` (no mira si la potencia es > 0: la de 0 también hiere), muerte retardada `FUN_005126d0` | estado `+0x28` (6 `SANO`, 5 `TOCADO`, 3 `EMPIEZOMURIENDO`, 2 `MURIENDO`, 0 `MUERTO`, 1 `PODRIDO`), contador `+0x30`, duración `+0x88`; muriendo `bicho+0x228 & 0x1000`; punto del impacto `bicho+0x184`; `HERIDO1` en `0x6ede84`; charco `FUN_005568e0`; máscaras del cuerpo `+0x234` / `+0x238` / `+0x23c` = `0xc` / 0 / `0x20` |
| Disparar, la acción | `ClassAUDisparar`, vtable `0x6dcebc`; lector `FUN_00426560`, tick `FUN_00427bd0`, mensajes `FUN_00427800`, empezar `FUN_00426040`, parar `FUN_004261e0`, método 10 `0x425c80` (= 1), método 11 `0x425c90` (estado 0), ¿se puede disparar? `FUN_004276f0`, contador `FUN_004264b0` | estado `+0x28` (0 sin arma, 1 fuera, 2 apuntando, 3 enfriando, 4 retardado, 5 ráfaga), tiro pendiente `+0x2c`, arma `+0x30`, ángulo `+0xe8`, espera `+0xec`, punto `+0xf0`, enfriamiento `+0xfc`, desenfundando `+0x104`, elemento `+0x1a0`; apuntar `FUN_004262f0` (a un elemento `FUN_00427200`, a un punto `FUN_004272f0`), ±5° `0x6dcc38`, prueba `FUN_00426cf0`, disparar `FUN_004273e0`, sin tiro `FUN_00426470`, alcance de la pistola `0x6dceb4` ([disparo.md §1](../motor/disparo.md#1-lo-observado-en-el-original)) |
| El tiro de pistola | a un elemento `FUN_005d2c70`, a un punto `FUN_005d2e80`; prueba `FUN_005d0cc0` / `FUN_005d0d00` → `FUN_005d09a0` / `FUN_005d0b60` | registro en la pila: quien `+0`, origen `+4`, alcanzado `+0x10`, final `+0x14`, tipo `+0x24`, potencia `+0x28`, ruido / sonido `+0x30..+0x40`, fallo `+0x44`, efecto `+0x4c` / `+0x50`; `PIPA`, `DISPFALL` / `ANDAR` |
| Punto de tiro, alcance | `FUN_005cfb20(adelante, dz)`, `FUN_005cf680` | `z` + `bicho+0x58` + `dz`; el final, a la distancia del alcance por la misma recta |
| La metralleta, la prueba | caso 3 de `FUN_00426cf0`; `FUN_005d0ec0` (elemento) / `FUN_005d0f00` (punto) → `FUN_005d09a0` / `FUN_005d0b60` con alcance 400 (`0x6f7c28`) | habilitada y con munición; fogonazo `DISPAROMETRALLETA` (`0x6dcf60`, `0x427cb6`) |
| La ráfaga (`ClassAUDisparar+0x108`) | constructor `FUN_005cfbe0`; armar `FUN_005cfdf0(punto, apertura, n, dz)`, a un elemento `FUN_005d0250`; ¿sale bala? `FUN_005cf7a0`; tick `FUN_005d4100`; bala por tipo `FUN_005d4080`; ticks entre balas `FUN_005cf780`; el estado 5 en `0x427def` (enfriamiento `0x427e83`, gasto `0x427e46`) | tirador `[0]`, generador `+4`, vector `+8..+0x10`, giro `+0x14`/`+0x18`, balas `+0x1c`/`+0x20`, velocidad del blanco `+0x30..+0x38`, tipo de bala `+0x3c` (2, o 0 con bando 1), sonido `MET0` `+0x48`; apertura 20 (`0x6dcf1c`) |
| La bala de metralleta | comando `FUN_005d1a00(tirador, punto, alto)`; soldado `FUN_005d2850(tirador, punto, alto)` desde `FUN_004fd660`; tipo 1 `FUN_005d3c70` | la línea hasta el punto más el alto y el final en el punto; comando: bando −1, polvo 100, ruido `MET1`; soldado: bando 2, polvo 30, a los pies del blanco y su alto |
| El polvo de un tiro | `FUN_005d1380`; `ClassAcPuff`, vtable `0x6f7bf8`: constructor `FUN_005d06b0`, gráfico `FUN_005d0840`, volumen 5 × 5 `FUN_005d01a0`, mensajes `FUN_005cf960`, tick `FUN_005d0000` | cuenta `+0x3c` (lo que dura `ANDAR`), acabado `+0x38`, una vez `+0x28`, potencia `+0x2c`, tipo `+0x30`, bando `+0x34`, quien `+0x40`; vive 9 ticks |
| Las chispas del polvo | registro `DAT_007b1190` (`0x30` bytes), lector `FUN_00520740`, en marcha `FUN_00521900(registro, 1)`; color por el sector en `0x5d1526` | 16 chispas, vida 32, `ANGRAND` `rand % 60 + 10` (`% 10 + 10` en el agua), `.SNOW` en `[mundo+0x1448]+0x20` (`FUN_0057c6a0`) |
| `MotorObjeto` / `SimObjeto` | vtables `0x6de834` / `0x6dfe34`; método 2 `FUN_0044bc40` → constructor `FUN_0045fc60` (en `motor+0x14` por `FUN_0045a0a0`) | busca contactos (fase `0x10`) |
| El tick del juego | `FUN_0059bf40` → frame `FUN_0059bad0` (física `FUN_005926a0`, acciones `FUN_005977f0`) → `FUN_00619630`; lista aparte `FUN_006195e0` (`mundo+0x200`); `MSG_DESTRUIR` `FUN_00616450` → `FUN_00615ef0` | lo que nace en las acciones actúa en el tick siguiente |
| Cursores de las armas | `FUN_006d5d10`; el verbo, `+0x78` / `+0x7c` | `CUR_PISTOLA` `0x1c`, `CUR_NPISTOLA` `0x1d`, `CUR_PTOMIRA` `0x1e` (`C_MIRA1`, (8, 8)), `CUR_NPTOMIRA` `0x1f` (`C_NMIRA1`, (16, 16)) |
| Resolver un tiro | `FUN_005d18b0` | `MSGA_IMPACTO`; ruido del fallo `FUN_005cff80` (`PING`); efecto del fallo `FUN_005d1380`; ruido del disparo `FUN_005da150` (oído en `[0x7812b4]`); sonido `FUN_005d8520` a 0,75 |
| La línea de un disparo | `FUN_005d04d0`; SEC `FUN_006149e0` (aristas `FUN_00612130`, extra `FUN_00611840`); CHOQ `FUN_0061f140` → `FUN_006206b0`; elementos `FUN_005d0340` / `FUN_005cf820` | para en una arista sin vecino, en un vecino con `0x10` y donde el suelo sube por encima de la recta |
| Fogonazo | `FUN_00581d90("DISPAROPISTOLA")` sobre `bicho+0x140`; `FUN_005545c0` | no leída la colocación |
| Disparar, los soldados | `ClassAcDisparar`, vtable `0x6ecf5c`; tick `FUN_004fdf90`, mensajes `FUN_004fdff0`, lector `FUN_004fd360`, disparar `FUN_004fd2a0` | pistola `FUN_005d2110` / `FUN_005d22d0` (`PIPA`), fusil `FUN_005d24b0` / `FUN_005d2670` (`FUSL`); potencia 30; la bala de la metralleta `FUN_004fd660` → `FUN_005d2850` |
| Energía del bicho | constructor `FUN_0055ca10` | 100 y 100 (`bicho+0x1f0`, `+0x1f4`); los comandos, de `0x76bd70` |
| Daño en área | `FUN_00575670(emisor, tipo, radio, potencia)` → `FUN_005754e0(x, y, z, tipo, radio, potencia, emisor)`; `FUN_00575210`; prueba por elemento `FUN_005750a0` | busca con `FUN_0043f300` (cilindro de radio R y alto R con el pie en el punto); ctx `+0x14`..`+0x1c` = el punto subido 40; `FUN_00575210` se salta el emisor; `FUN_005750a0`: lo alto del elemento a menos de 1 en horizontal, sí; si no, `FUN_00612840`; después `FUN_005752c0` (el empujón, `ONDEXP`) y `FUN_00598140` ([explosiones.md](../motor/explosiones.md)) |
| La línea de una explosión | `FUN_00612840`; aristas `FUN_00612130`; sector de un punto `FUN_00612dd0` | para en una arista sin vecino y donde el alto del sector sube por encima de la recta; ni el bit `0x10` ni el CHOQ |
| Los detectores de explosiones | `FUN_00598140`; lista `FUN_00619880`; solape `FUN_0061efe0` (cilindros `FUN_0061dbc0`, cilindro-prisma `FUN_0061ed50`); llega `FUN_005932e0` | cilindro de radio R y alto R con el pie en `z − R/2` (`0x6dcdb8`); la línea, desde 40 por encima (`0x6e2568`) |
| Tipos de impacto | tabla `0x76afc0`; «revienta cosas» `FUN_004d5e50`; la del barril `FUN_004e37a0` | 0, 1, 2, 3, 5, `0xa`, `0xb`, `0x10`, `0x11`; el barril, también 6 y `0xf` |
| El barril, el objeto | `acBarrilExpl`; mensajes `FUN_004e3ed0`, tick `FUN_004e4440`, explotar `FUN_004e42f0` | `FUN_00575670(barril, 2, 100.0, 20000.0)`; boquete `GRANDE` salvo en el agua |
| Lo que se destruye | `ClassAcExplotaBase`: tick `FUN_004ff6b0`, mensajes `FUN_00501b40` → `FUN_00500750`; receptor `FUN_005001f0` (`.IMPACTOS` `FUN_005000e0`); casa `FUN_00503b40`, estático `FUN_00503f00`; `ProductorDanoDef` `FUN_00501a10` (`m8` `FUN_00501ad0`) | casa: `BOMBA`, `EXPLOSIONMENOR`, `PEPINAZOTANQUE` 1, tipo `0x11`, sonido por el radio (`XCA0`/`XCA1`/`XCA2`), bucle `YAMA`; estático: `BOMBA` 1, `EXPLOSIONMENOR` 1, `FUEGO` 8, tipo `0x10`; `.RADIO` 100, `.DANO` 0 |
| El fuego | `AnimLlamaradasTiles` `FUN_004ffa60` (`.TILES` `FUN_004ffd30`, llamas `FUN_00501000`); empezar `FUN_00500df0`; arder `FUN_005036c0`; encender `FUN_004ffbc0`; quemar `FUN_00503580` → `FUN_00502ff0`; apagado `FUN_005037c0`; desplazamientos `0x769650` | `.TIEMPO` 48; teselas a `.TIEMPO − 4`; 11 fotogramas de `EXPL_SOLIDA2`; volumen del bucle `contador · 0,09375` (`0x6ed478`) |
| Cambiar teselas | `FUN_0061a4a0` → `FUN_00619120`; de a `FUN_00618570`; `-R` `FUN_00618680` | `NADA`, no pintar |
| Árboles y casas del VOL | árboles `FUN_00556d90`; casas `FUN_0056ee30`, casa de un prefijo `FUN_0056e5d0`, su volumen `FUN_0056e9a0`; `.AUTOEXPCASAS` `0x76aab4` (`FUN_005ad030`) | `ARBOLnn`; `CASA…`, partes `A` y otras (`AcTransmiteImpacto`); `.CASASFUERTES` |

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
