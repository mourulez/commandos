# STR: tablas de textos

`DATOS/MISIONES/*.STR`. Texto Latin-1 con CRLF, ya en castellano. Parser: [src/formats/str.ts](../../src/formats/str.ts).

## Sintaxis (observado en los datos)

Una entrada por línea: un código de 4 caracteres, un espacio y el texto. El texto puede faltar. `\n`, escrito con sus dos caracteres, es un salto de línea. `GLOBAL.STR` usa además `%d`, `%ld`, `%s`, `%1` y `%2` para lo que rellena el juego. No hay códigos repetidos en un fichero.

## Ficheros y su número

| Fichero        | Contenido                                                      | Quién lo enlaza                                       |
| -------------- | -------------------------------------------------------------- | ----------------------------------------------------- |
| `MBnn.STR`     | la hoja del cuaderno: pistas, `DATE`, `PLAC` y `TITL`          | `.BRIEFING [ .TEXTOS MBnn.STR ]` en el MIS            |
| `MAPAnnnn.STR` | mensajes de final propios de la misión                         | `.DATOSFICHEROSMISION [ .TEXTOSMISSION … ]` en el MIS |
| `GLOBAL.STR`   | textos comunes: nombres de elementos, menús, mensajes de final | ninguno: es único                                     |

- El `nn` de `MBnn.STR` es el **número del mapa** en los 20 MIS de la campaña. No es el número de misión (`.NUMMISION`, que está en `MISIONES.DAT`) ni el del guion (`.INTROSCRIPT`, `BRIE00NN.SCR`), que van por su cuenta.
- Ni el nombre de `MBnn.STR` ni el de `MAPAnnnn.STR` se deducen: los dos salen del MIS.
- Tienen `MAPAnnnn.STR` los mapas de campaña 0000, 0002, 0003, 0004, 0006, 0009, 0010, 0012, 0013 y 0016. El MIS de los demás no enlaza ninguno.
- `GLOBAL.STR` tiene además un título en mayúsculas por mapa (`3Nnn`). El juego del port usa el `TITL` de `MBnn.STR`.

## Las pistas de `MBnn.STR`

Las líneas numeradas (`0000`, `0001`…) están cortadas a mano al ancho del cuaderno. Una línea vacía separa párrafos, casi todos empiezan por `- ` y `%k` marca el final (en la 13 y la 19, `%k#end of text marker`). El parser une las líneas de cada párrafo y quita el guion. Que una línea que empieza por guion abra otro párrafo, aunque no haya línea vacía, es **nuestro**.

Los textos se guardan tal como están, con sus erratas (por ejemplo, `zóna` en la 3, `Ïcaro` en la 4 y `Febero` en la 20).

## `texts.json`

Lo genera `pnpm convert:mission` en `assets/missions/<id>/`. Su tipo es `MissionTexts`.

| Campo                             | De dónde sale                                                                                                                                                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`, `date`, `place`, `hints` | `MBnn.STR`                                                                                                                                                                                                                   |
| `objectives`                      | frases de [tools/objectives-es.json](../../tools/objectives-es.json), en el orden de `.INTENDENCIAINFO [ .OBJETIVOS ]`, con el nombre de cada `.OBJETIVO` en `id` (`null` en las frases sueltas de una misión sin objetivos) |
| `escape`                          | del mismo fichero; `null` si la misión no tiene huida                                                                                                                                                                        |
| `messages.own`                    | todo `MAPAnnnn.STR`, por código                                                                                                                                                                                              |
| `messages.common`                 | los códigos de final de `GLOBAL.STR` (`COMMON_MESSAGES` en [tools/missionTexts.ts](../../tools/missionTexts.ts))                                                                                                             |

Una misión sin entrada en `objectives-es.json` se convierte igual, con un aviso `MISSING TEXT:`: sus objetivos llevan `text: null` y `escape` es `null`. Si tiene entrada, la conversión falla cuando falta o sobra una frase. Las misiones de `LEVELS` no pueden llevar ningún `null` en los objetivos, y en `escape` solo si su MIS no tiene `.VEHICULOHUIDA` ni `.PUNTOHUIDA`: lo comprueba [missionTexts.spec.ts](../../src/engine/map/__tests__/missionTexts.spec.ts).

Quien enseñe un mensaje por su código mira primero `own` y después `common`: `MAPA0006.STR` vuelve a definir `IND2`, `INTE` e `IOK2`.

## Abierto

- Qué final del juego enseña cada código (FLU-01). La lista de códigos comunes se ha elegido por su texto.
- `AMUC` no está en ningún STR, aunque la cadena sí está en el ejecutable.
- Cómo pinta el original el cuaderno y trata `%k` y `#`: no se ha leído en el ejecutable.
