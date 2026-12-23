# Atropellos y choques de los vehículos

Qué pasa cuando un vehículo toca a algo: a quién mata, a quién solo empuja, qué se rompe y qué le pasa a él. La pasada de contactos, las prioridades y el empujón están en [obstaculos-choq.md](obstaculos-choq.md#un-personaje-contra-un-vehículo-un-barril-o-un-nido-observado); los motores, en [vehiculos.md](vehiculos.md); lo que hace un impacto, en [muerte.md](muerte.md) y [explosiones.md](explosiones.md).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce y falta comprobarlo. Las distancias son unidades del mapa y las velocidades, unidades por tick (50 ms).

**En una frase:** el camión solo atropella **corriendo** (doble toque): si su paso del tick contra lo que toca es de **7,5 o más**, manda un `ATROPELLO` de 150. A la velocidad normal (5) no mata nunca, solo empuja; y a quien está quieto, el propio vehículo le hace **dar un paso de lado** en cada tick, que es lo que falta en el port.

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

**Es lo que falta en el port.** Cada bicho con simulador busca sus propios contactos en la segunda pasada, **también los vehículos**. Con cada respuesta, `FUN_0043f4a0` llama al método 22 del simulador del otro (`SimPeaton`, `FUN_00461560`) con el paso del que busca. Si el otro no ha pedido moverse (`sim+0xa4` = 0):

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

**El que se usa no empuja (observado):** el empujón no se da si el método 22 del *bicho* que empuja devuelve 1. `ClassBicho` da siempre 0 (`0x556a60`); un comando (`FUN_0055ebe0`), 1 si quien pregunta es `[comando+0x36c]` (**inf.**: lo que está usando).
