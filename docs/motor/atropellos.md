# Atropellos y choques de los vehículos

Qué pasa cuando un vehículo toca a algo: a quién mata, a quién solo empuja, qué se rompe y qué le pasa a él. La pasada de contactos, las prioridades y el empujón están en [obstaculos-choq.md](obstaculos-choq.md#un-personaje-contra-un-vehículo-un-barril-o-un-nido-observado); los motores, en [vehiculos.md](vehiculos.md); lo que hace un impacto, en [muerte.md](muerte.md) y [explosiones.md](explosiones.md).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce y falta comprobarlo. Las distancias son unidades del mapa y las velocidades, unidades por tick (50 ms).

**En una frase:** el camión solo atropella **corriendo** (doble toque): si su paso del tick contra lo que toca es de **7,5 o más**, manda un `ATROPELLO` de 150. A la velocidad normal (5) no mata nunca, solo empuja; y a quien está quieto, el propio vehículo le hace **dar un paso de lado** en cada tick.

## 1. El atropello (observado)

### 1.1 La regla

La lleva `ClassAcPilotaje` (`FUN_0051de00`, rama `0x51e56f`–`0x51e614`), al recibir `MSGA_COLISION_DINAMICA`:

```
si .ATROPELLA (+0x40) == 0             → nada
si mensaje[0] == 0                     → nada      // solo la búsqueda de contactos del propio vehículo
d      = |v · n|                                   // v = paso del vehículo en este tick (sim+0x78)
umbral = (FASTVEL + NORMALVEL) · 0,5               // +0x84, +0x80
si d >= umbral → FUN_00587990(vehículo, otro, 3, .FUERZA)     // MSGA_IMPACTO, tipo 3 ATROPELLO
```

- `n` es la normal unitaria del contacto: la de la arista del casco, o la que va del vértice al centro del otro. Como es valor absoluto, cuenta igual **de frente que marcha atrás**.
- **De lado no**: con la cara lateral, `d` es solo lo que el vehículo se desplaza de costado (1 como mucho).
- Con un **vértice** depende del ángulo: a 10 por tick hace falta un coseno de 0,75, o sea 41,4° como mucho entre la marcha y la normal.
- No mira el bando, ni quién conduce, ni qué es el otro, ni si está agachado.
- El mensaje sale **antes** de mirar si el otro es sólido. Lo `NOSOLIDO` (nidos, casas del MIS, bombas activas, señuelo) recibe el atropello y no corta la búsqueda.
- El primer sólido que toca la corta: el parachoques del camión responde 1 (`0x45bcb0`) y con eso acaban sus contactos del tick (`FUN_0043f4a0` devuelve 0). **Como mucho, un atropellado sólido por tick.**
- Se repite en cada tick de contacto.

El método 34 del motor (`FUN_00455b80`) **no es el atropello**: solo para el vehículo y le quita la inercia ([§4.1](#41-qué-le-pasa-al-vehículo-observado)).

### 1.2 Las claves de `acPilotaje`

| Clave | Campo | Por defecto (`FUN_0051c840`) | Misiones 1 y 2 |
| --- | --- | --- | --- |
| `.ATROPELLA` | `+0x40` | **1** | balsa 0; camión, sin dar (1) |
| `.FUERZA` | `+0x4c` | 0 | camión 150; balsa, sin dar |
| `.NORMALVEL` | `+0x80` | 5 | sin dar |
| `.FASTVEL` | `+0x84` | 10 | sin dar |

En el resto de la campaña: `.FUERZA` 150 en casi todos los vehículos de carretera, 100 en `KUBE_V`, 50 en uno de `MAPA0002` y uno de `MAPA0006`, 200 en `MAPA0017`. `MAPA0012` tiene uno con `FASTVEL` 20 (umbral 12,5) y `MAPA0005` uno con 3 y 3 (umbral 3: atropella andando). `acEmbiste` (`.FUERZA 2000`, `.VELMIN 3.5`, `0x4fe7e0`) es otra acción, solo de 0002, 0010, 0011 y 0016.

### 1.3 Cuándo se llega a 7,5

El piloto manda `NORMALVEL` con un toque y `FASTVEL` con dos. La `.VELMAX 5` del motor no lo recorta (`FUN_00457db0`). El simulador del camión mezcla `v = 0,7·v + 0,3·pedida`, así que desde parado, a 10:

| Tick | 1 | 2 | 3 | **4** | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Paso | 3 | 5,1 | 6,57 | **7,599** | 8,319 | 8,824 | 9,176 |
| Recorrido | 3 | 8,1 | 14,67 | **22,27** | 30,59 | 39,41 | 48,59 |

- **El conductor alemán de la 2 no atropella a nadie**: su ruta va a `.VEL 5`.
- **La lancha tampoco**: no tiene `acPilotaje`. Solo empuja.
- **La balsa tampoco**: `.ATROPELLA 0`.

### 1.4 Quién se libra

La inmunidad es **no estar en la lista de la física** (`CHOC`, `mundo+0x218`): no hay más excepciones.

| Quién | ¿Está en la lista? |
| --- | --- |
| Agachado, corriendo, disparando | sí: se le atropella |
| Del mismo bando que el vehículo | sí |
| El que lleva algo a cuestas | sí |
| Camuflado; dentro de un vehículo o de una casa | no |
| Cuerpo | no, desde que acaba `MUERTE<n>` (`acMuerte` estado 1, `0x512ae8`) |
| Muriéndose (la animación, unos 14 ticks) | sí, pero `acMuerte` ya no atiende impactos |
| Buceando | sí, pero nada de lo que va por el agua atropella |
| Trepando | sí (`SimEscalador`), mientras su altura se solape con la del casco (41 el camión). **Inf.**: al pie del muro se le puede atropellar |

## 2. Qué le pasa al atropellado (observado)

El tipo 3 no es de los de muerte en el acto: va por el daño normal, `FUN_00513210` ([muerte.md](muerte.md)), con potencia 150.

- **Energía de 150 o menos:** muere, con `MUERTE1` o `MUERTE2`, su cuerpo y su charco. Un comando dice `DI`. De un alemán **no suena nada**: ni `CUCH` ni ningún sonido del golpe.
- **Más de 150:** pierde 150, hace `HERIDO1` y suena `SD` (comando) o `HERI` (los demás). Si en el tick siguiente sigue tocándolo a 7,5 o más, muere.

| Quién | Energía | Con el primer golpe | |
| --- | --- | --- | --- |
| Alemanes, francotirador | 100 | muere | |
| Zapador, conductor | 130 | muere | |
| Marine | 160 | queda con 10 | muere con el segundo |
| Boina verde | 200 | queda con 50 | muere con el segundo |

- Comandos y alemanes, igual. Un camión alemán que corriera mataría a los suyos.
- Cuenta para la misión como cualquier muerte: `FUN_00465300`, tipo 1 si es un comando y 3 si no. El emisor del impacto es el vehículo.
- El impacto llega dentro de la física del tick; `acMuerte` lo atiende al momento y empieza la animación en su tick, después.

## 3. Lo que hace a la vez el contacto

### 3.1 El muerto se sigue empujando (observado)

La física recorre la lista `CHOC` y mueve a todo el que tiene simulador (`FUN_004406a0`), sin mirar si su motor está parado. El que muere sale de la lista **al acabar la animación**, no antes: durante esos ticks el camión lo lleva por delante. Después queda el cuerpo, al que nada toca.

### 3.2 El vehículo aparta al que está quieto (observado)

Cada bicho con simulador busca sus propios contactos en la segunda pasada, **también los vehículos**. Con cada respuesta, `FUN_0043f4a0` llama al método 22 del simulador del otro (`SimPeaton`, `FUN_00461560`) con el paso del que busca. Si el otro no ha pedido moverse (`sim+0xa4` = 0):

```
k = 1 / (0,3·|v| + 1)
si |lo ya pedido (sim+0x68)| >= k → nada
pide k·(−vy, vx), con el signo que lo aleja de la línea del vehículo
```

Es un paso de lado, perpendicular a la marcha, que se suma al empujón en el tick siguiente:

| Vehículo | `|v|` | Paso de lado por tick |
| --- | --- | --- |
| Lancha | 4 | 1,82 |
| Camión, un toque | 5 | 2,0 |
| Camión, dos toques | 10 | 2,5 |

El empujón solo aleja a lo largo de la normal de la cara; sin este paso, quien está frente a una cara plana no sale nunca de ella.

### 3.3 El orden de la lista decide (observado)

El paso de lado se descarta si ya hay pedido algo más largo que `k`. El empujón que se da el propio personaje en **su** búsqueda (≈ `|v|`) siempre lo es. Así que:

- si el **vehículo** va antes en la lista: pide el paso de lado, y luego el personaje suma su empujón. **Resbala y sale.**
- si el **personaje** va antes: pide su empujón, y el del vehículo se descarta. Contra una cara plana, **se lo lleva por delante** mientras siga recto.

El orden es el de `mundo+0x218`: `FUN_00619830` mete a cada uno en el **primer hueco libre** (`FUN_005976a0`) o al final (`FUN_00594ab0`); al salir (`FUN_00619940`) deja un hueco. Al cargar se entra en el orden de `.ELEMENTOS` del MIS, cada uno con sus anidados detrás (`FUN_005ad030`), y las patrullas al final (`0x5adcbf`).

| | Orden | Consecuencia |
| --- | --- | --- |
| Misión 1 | los tres comandos, `VIGI_*`, `CUARTEL0`, **`CAMION`**, `CUARTEL1`, barriles, `BALSA`, patrullas | el camión **arrastra** a los comandos y a los `VIGI_*`; `CUARTEL1` y las patrullas resbalan |
| Misión 2 | **`LANCHA`**, `BARRERA`, **`CAMION`**, soldados, comandos, patrullas | todos resbalan |

**Inf.**: quien sube y baja vuelve al primer hueco, que nunca está detrás del suyo. En la 1, los comandos van siempre antes que el camión; en la 2, la lancha va siempre antes que ellos.

### 3.4 Qué impide el arrastre en el original

1. **La muerte**, a 7,5 o más.
2. **El paso de lado**, si el vehículo va antes en la lista. Es el caso de la lancha y el marine: no lo saca del mapa.
3. **Las paredes del SEC y el CHOQ**, que paran al personaje como en cualquier paso. El casco no se detiene y le pasa por encima (contacto de tipo 1).
4. **Los vértices**: su normal ya lo echa a un lado.
5. **El giro del vehículo**, que descuadra la cara.

No se ha visto ninguna regla de límites del mapa. Con un toque, a 5, y el camión recto contra un comando de la 1, **el original también se lo lleva**: no hay nada en lo leído que lo evite.

### 3.5 El que no muere (observado)

- **Balsa** (`.ATROPELLA 0`): solo empuja, y su parachoques (`0x45d7d0`) le deja el paso en la mitad. Un comando también la empuja **a ella**: el método 27 de `SimBalsa` (`FUN_0045d6c0`) acepta el empujón de una prioridad 1 si el otro es un comando (tipo 2).
- **Lancha** con el que bucea: el buceador está en la lista y su altura se solapa con la del casco (4 desde z 0). Lo empuja y lo aparta como a los demás.

**El que va a usarla no la empuja (observado):** no hay empujón si el que empuja es un personaje (tipo 1 o 2) y su método 22 de *bicho* da distinto de 0. `ClassBicho` da siempre 0 (`0x556a60`); un comando (`FUN_0055ebe0`), 1 si el empujado es `[comando+0x36c]` (**inf.**: lo que está usando, como la balsa a la que va a subir).

## 4. Choques con lo demás

### 4.1 Qué le pasa al vehículo (observado)

El vehículo **no recibe daño por chocar**. Solo cambia su marcha, por el método 34 de su motor (`FUN_00458a80`; el del camión, `FUN_00455b80`):

| El otro | Camión | Lancha |
| --- | --- | --- |
| Personaje (prioridad 1) | nada: sigue | nada |
| Con simulador y prioridad 2 a 4 (barril, cepo, balsa, otro camión) | **pierde la inercia** (`+0xd0` = 1) | nada |
| Sin simulador, prioridad 5 (barrera) | pierde la inercia y **se rinde**: su destino pasa a ser donde está (`+0x60`, `+0x9c` = 1) | se rinde |

- Perder la inercia es poner a 0 el paso y el giro guardados del simulador al principio del siguiente tick de su motor (`FUN_00455e90`): el camión vuelve a arrancar de 0, a 0,3 de la velocidad pedida.
- **Inf.**: con la orden del jugador en marcha, rendirse dura uno o dos ticks, porque `auUsarVehiculo` repite el `GOTO` mientras está a más de 17 del punto.
- Contra las paredes del SEC, los árboles y las casas del VOL no hay contacto de esta pasada: son fases del paso ([vehiculos.md](vehiculos.md#el-casco-contra-las-paredes-observado)). Ni se rompen ni atropellan, se vaya a la velocidad que se vaya.

**Entre vehículos y objetos también hay empujón (observado).** El método 27 de los demás simuladores (`FUN_00435230`: `SimAutoOrg`, `SimLancha`, `SimObjeto`, `SimEscalador`) acepta el de una prioridad **mayor o igual** que la suya; solo el peatón (`FUN_00460ab0`) la exige mayor. Un camión empuja un barril, y otro camión a él.

### 4.2 Qué se rompe

«Atropello» es con `d >= 7,5` ([§1.1](#11-la-regla)); «despacio», por debajo.

| El otro | Atropello | Despacio |
| --- | --- | --- |
| **Barril** | el tipo 3 revienta cosas (`FUN_004d5e50`): **explota** en el tick siguiente, `EXPLOSIONMENOR` de radio 100. El camión tiene `.EXPLOSIONMENOR 1`: **revienta también** | lo empuja |
| **Bomba activa** (`NOSOLIDO`) | explota (radio 200); el camión, con `.BOMBA 1`, también | la atraviesa |
| **Barrera** (misión 2) | `AcExplotaTilesBarrera` (`FUN_005057e0`): **se rompe**. Sale de la física en el acto (`0x50557e`), sus teselas vuelan y a los 100 ticks desaparece | para al camión |
| **Otro vehículo** con `acExplotaVeh` | explota (`.ATROPELLO 1`), salvo si el que choca tiene menos `.MASA` que él (`FUN_00506230`; `bicho+0x224`, leída en `0x5ab105`) | se empujan |
| **Balsa** | vacía, se pincha; con gente, el impacto se reparte entre ellos | la empuja |
| **Nido** (`NOSOLIDO`) | pasa los 150 a su artillero: muere | nada: se atraviesa |
| **Cepo** | nada por el atropello. El contacto **sí lo hace saltar** (abajo) | igual |
| **Señuelo** | nada | se atraviesa |
| **Casas del MIS** (`NOSOLIDO`) | nada en lo leído | se atraviesan |
| **Radio, depósito** | no dan `.LISTAS`: no están en la física | igual |

- **El cepo** (`FUN_004f35d0`) salta con cualquiera que no sea un comando (tipo 2) y tenga bando. El camión no es de tipo 2 y toma el bando de quien sube: **un camión conducido, también por un comando, hace saltar el cepo**. Le manda su impacto `0xe`, que no está en los `.IMPACTOS` del camión: no le pasa nada.
- **El barril empujado** (`SimObjeto`, sin `.FIJO`): su paso se limita a dos radios (20) y en el suelo se frena con un factor 0,6 por tick. Bombas, cepo, señuelo y nido son `.FIJO`: no se mueven (`0x460050`).
- **Un camión que ya arde** sigue en la física hasta que se apaga el fuego (`.TIEMPO` 200 ticks): `FUN_00506290` → `FUN_005018f0` lo saca en el paso 3 de `FUN_004ff6b0`. **Los restos no son sólidos**: se atraviesan.
- **Las minas** (`ClassAcMina`, `0x511aa0`) no salen en la 1 ni en la 2; no se han estudiado.

## 5. Lo que hacen los soldados

- **Los que van a pie no se apartan ni gritan (observado).** Ninguna clase de soldado busca vehículos que vengan. Lo único es el paso de lado de [§3.2](#32-el-vehículo-aparta-al-que-está-quieto-observado), que es de la física.
- **Un atropello no hace ruido (observado):** `FUN_00587990` solo manda el impacto. No hay sonido ni evento para los oídos.
- **Lo que ven es un cuerpo:** después reaccionan como ante cualquier muerto ([soldados.md](soldados.md)).
- **Al herido que no muere** le llega `MSGA_IMPACTO`, que lo alerta como un tiro.
- **Los que reciben el contacto (observado):**
  - una patrulla (`FUN_005445c0`): si lo que toca a uno de ellos es del bando aliado y no está muerto, es como verlo (`FUN_005421a0`). Vale para el camión que conduce un comando, que toma su bando;
  - `AcBap2` y `AcBanpe2` (`FUN_004dfd00`) y el cabo (`FUN_005511a0`): solo si es justo aquel a quien persiguen.

**El conductor sí mira (observado).** El camión lleva `Vista02`, un volumen por delante de 60 de ancho y 60 de alto (de x 50 a 125 en la 1; de 40 a 120 en la 2) que gira con él. Ve todo lo de la lista de la física que toca ese volumen, sin mirar paredes (`FUN_005b8590` → `FUN_005b8410`). Por cada elemento, `acPilotaje` (`FUN_0051d8a0`) calcula unas banderas y le manda `MSGA_ESPERA_OBSTACULO` al conductor:

| Bit | Cuándo |
| --- | --- |
| 1 | la masa del vehículo es menor que la del otro |
| 2 | el otro es del mismo bando que el vehículo |
| 8 | el vehículo está en modo «detenido» (`bicho+0x180`; no se da en la 1 ni en la 2) |
| 4 | alguno de los anteriores, y el otro está en la física y es sólido |

`acPatrulla` (`0x518311`), si está en marcha (estado 5) y el bit 4 está puesto, **para el motor 2 ticks** (estado 6), y con el bit 1 toca además la bocina (`MSG_BOCINAZO`). Como se repite, espera mientras siga delante.

- El conductor alemán de la 2 **espera a los alemanes** (mismo bando) y a la barrera (3000 de masa contra 500: con bocina).
- **A los comandos no los espera**: pesan menos y son del otro bando. Les empuja a 5 por tick.
- Conduciendo un comando no pasa nada: solo lo atienden `acPatrulla` y `AcBajaYMicciona`.

## 6. Los datos de las misiones 1 y 2

Todo está ya en el árbol de `entities.json`; lo que falta es leerlo.

| Elemento | Datos | ¿Los lee el port? |
| --- | --- | --- |
| `CAMION` (1, `CAMION_V`) | `.FUERZA 150`, `.MASA 3000`, casco (70, ±30) a (−90, ±30) y alto 41, `.IMPACTOS [ .ATROPELLO 1 … ]`, `Vista02` | casco, `.IMPACTOS` y `.FUERZA`, sí; `.MASA` y la vista, no |
| `CAMION` (2) | igual, con `.MASA 500` y `.NOSIGUECHIVANDO 1` | igual |
| `BALSA` | `.ATROPELLA 0`, `.MASA 400`, cilindro (30, 40), `.REPARTEIMPACTO` | `.ATROPELLA`, sí; `.MASA`, no |
| `LANCHA` (2) | sin `acPilotaje`; `.MASA 30000`, `.NOSOLIDO 0`, casco (240, ±40) a (−60, ±40), alto 4 | sí |
| `BARRERA` (2) | `.MASA 3000`, casco (4, 8) a (−124, −4), alto 20, `CHOC` | no: es de `NIV-01` |
| Barriles | `.MASA 200`, cilindro (10, 20), `MotorObjeto .EXPLOTA 1` | sí, pero no se mueven |
| Cepo | `.FIJO 1`, cilindro (10, 5) | sí |

`entityPilotage` (`src/formats/entities.ts`) lee `NORMALVEL`, `FASTVEL`, `ATROPELLA` (por defecto 1) y `FUERZA` (0).

## 7. En el port

### 7.1 Cómo está

`touchOthers` ([contacts.ts](../../src/sim/world/walking/contacts.ts)) recorre la lista de la física (`physicsOrder`, [physicsList.ts](../../src/sim/world/physicsList.ts)): cada personaje y cada vehículo busca sus contactos, y el vehículo pide el paso de lado y **atropella** (`vehicleContacts`). El contacto aún no afecta al vehículo.

El atropello (§1.1) es `runsOver` ([craft.ts](../../src/sim/craft.ts)), la regla, y `runOver` (contacts.ts), que manda a un **personaje** `impact` con `IMPACT.runOver`, la `.FUERZA` y el vehículo como emisor. Lo hace con el paso que el vehículo ha dado en la primera pasada, antes de su parachoques. La orden de correr es la del doble toque: `aboardOrder` ([boarding.ts](../../src/sim/world/vehicles/boarding.ts)) manda al punto a `.FASTVEL`.

Lo que sale de la regla, como en el original:

- a quien va subido, dentro de una casa o camuflado no le llega nada: no está en la lista;
- el que cae sigue en la lista y recibe un impacto en cada tick de contacto, que no hace nada (ni voz, ni sonido, ni otra muerte); si es un aliado, cada uno cuenta como energía perdida (`FUN_005135c0` manda el tipo 9 a la misión en `0x513781`, antes de mirar cómo está). Al cuerpo ya no le llega ninguno;
- un camión **parado contra algo**, aunque siga mandado corriendo, no hiere a quien toca su cara delantera, porque no le queda paso. Contra un elemento del CHOQ, su parachoques responde 2 (`0x45bca0`) y el paso y el giro se ponen a 0 (`FUN_0043ec10` en `0x43f062`, `FUN_004356b0`); el reintento con 0 vale y ese 0 queda en `sim+0x78` (`0x4405d7`). Contra una pared del SEC, el parachoques corrige el paso (en el port queda, hacia delante, entre −1 y 2,3, por debajo de 7,5). Solo si fallan los tres intentos se conserva el paso pedido (el método 12 de `SimAutoOrg`, `0x4355e0`, solo marca que está bloqueado), y entonces sí hiere, en el original y en el port;
- cuando el centro del otro ya está dentro del casco, sin vértice cerca, `n` va del punto del vehículo a él (`FUN_0043db30`, tipo 1).

`hitWreck`, los barriles y las bombas ya aceptan el tipo 3, pero nadie se lo manda: es VEH-01.3.

### 7.2 Reparto propuesto

**VEH-01.1 · Que dejen de arrastrar.** Hecha, dentro de VEH-08.1; los números de §8, menos los de la lancha, son tests (`worldHulls.spec.ts`). Sin daño.

- `touchOthers` recorre **una sola lista** con personajes, objetos y vehículos en el orden de la física (§3.3), y cada vehículo busca sus contactos con los demás.
- Al tocar a un peatón sólido, `makeWay(o.sim, v.vx, v.vy, …)` con el paso del vehículo, y se acaban sus contactos del tick.
- El orden: `physicsOrder` en el mundo, con huecos, y un único sitio para entrar y salir. Las altas y bajas son las de `inPhysics`, `inContacts` y `drivable`. Al cargar, el de `.ELEMENTOS`.
- En la misión 2 deja de haber arrastre. **En la 1 sigue habiéndolo** con un camión a 5, recto, contra un comando quieto: es lo del original (§3.4). En cuanto corre, lo mata (VEH-01.2).

**VEH-01.2 · El atropello.** Hecha, para los personajes ([§7.1](#71-cómo-está)). Los números de §8 son tests (`worldRunOver.spec.ts`), y el camión de la 2 en la carretera, también (`missionHulls.spec.ts`).

**VEH-01.3 · Los objetos y el vehículo** (mediana).

- El atropello a barriles, bombas, nidos y balsa (`objectImpacts.ts`), que hoy no se miran todos en la pasada: faltan los `NOSOLIDO`.
- El método 34 del vehículo: perder la inercia y rendirse (§4.1).
- El cepo que salta con un camión.
- Los restos del camión salen de la física al apagarse el fuego: en `vehicleBodies` (`hulls.ts`) siguen siendo sólidos para siempre.

**Para otras tareas:**

- **Barriles que se mueven** (`SimObjeto`): necesitan simulador, choques propios, sector y dibujo. Hasta entonces no se inventa nada: el barril despacio se queda quieto.
- **El empujón entre vehículos y el de los comandos a la balsa** (§3.5, §4.1): con lo anterior o con `VEH-02`.
- **`Vista02` y la espera del conductor** (§5): solo afecta al alemán de la 2. Con la bocina (`CLXN`) y la barrera, en `NIV-01`.
- **La barrera**: `NIV-01`, que recibe el tipo 3 de VEH-01.2.

### 7.3 Lo que hay que guardar

| Campo | Dónde | Clase |
| --- | --- | --- |
| `physicsOrder`: lista de ids con huecos (`null`) | mundo | se guarda |
| `runsOver`, `force` | `CraftState` | `MISSION` |
| Inercia perdida (`+0xd0`), pendiente para el tick siguiente | `VehicleState` | se guarda (.3) |

Lo pedido por el paso de lado va en `sim.pushX` y `sim.pushY`, que ya existen, como `VehicleState.gaveUp` (rendido, `+0x9c`). `SAVE_VERSION` subió a 8 con .1; .2 no cambia el formato (`runsOver` y `force` son datos de la misión); sube otra vez en .3.

## 8. Números para los tests

Calculados con `integrateWalker`, `shove`, `makeWay`, `polygonContact` y `deflect` de `tarea/VEH-08.1` y la segunda pasada en el orden que se dice. Terreno llano, sin paredes; el vehículo sigue recto por el eje x y no pierde velocidad. Su punto está en (0, 0) antes del primer tick; el personaje, de radio 10, quieto. **Son del modelo de este documento, no medidos en el juego.**

**Paso de lado, el vehículo antes en la lista** (a velocidad constante desde el principio):

| Vehículo | Personaje en | Primer contacto | Último | Acaba en |
| --- | --- | --- | --- | --- |
| Camión a 5 | (90, 0) | tick 2 | 26 | (212,9, 44,0) |
| Camión a 5 | (90, 20) | 2 | 12 | (141,5, 43,7) |
| Camión a 5 | (90, 25) | 2 | 8 | (120,0, 44,5) |
| Lancha a 4 | (255, 0) | 2 | 37 | (402,0, 51,3) |
| Lancha a 4 | (255, 20) | 2 | 22 | (340,3, 52,4) |

Primeros ticks del camión a 5 contra (90, 0): tick 3, (94,008, 1,6); 4, (99,837, 3,499); 5, (105,231, 5,383).

**El personaje antes en la lista:** camión a 5, personaje en (90, 0): sigue en `y` = 0 y en contacto en el tick 400, 1989 unidades más allá.

**Atropello, camión desde parado a 10:**

| Personaje en | Contacto y golpe | Energía 100 | 160 | 200 |
| --- | --- | --- | --- | --- |
| (90, 0) | contacto en el 3 (paso 6,57, no hiere); golpe en el **4** (7,599) | muere en el 4 | | |
| (105, 0) | golpe en el 5 (8,319) | muere en el 5 | | |
| (112, 0) | golpe en el 6 (8,824) | muere en el 6 | 10 en el 6, muere en el 7 | 50 en el 6, muere en el 7 |

- Marcha atrás, con el personaje pegado a la cara trasera: golpe en el 4 a 7,599.
- A 5, ninguno: `d` = 5 < 7,5.
- De refilón, camión ya a 10 y personaje en (100, 36): lo toca el vértice y no lo hiere.
- Quien va dentro no está en la lista: no le llega nada.

## 9. Abierto

- Si en el juego real el camión de la misión 1 arrastra de verdad a un comando a 5: sale del código y del orden de carga, no se ha visto jugando.
- Qué hace la física con quien es empujado contra una pared con el casco encima durante muchos ticks (más de 16 atascado, `FUN_00435d80`, invierte lo pedido).
- El empujón exacto entre dos polígonos (`FUN_00438520`, `FUN_004388b0`), que hace falta para dos vehículos.
- `acCasa` ante un `ATROPELLO`: no se le ha visto respuesta, sin leerla entera.
- Las minas y `acEmbiste`, con los mapas que los usan.
