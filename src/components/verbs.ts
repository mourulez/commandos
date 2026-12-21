// The rules behind the verb stack, apart from the components so they can be tested.

/** What the stack says of each verb (its title and its label for screen readers). */
export const VERB_LABELS: Readonly<Record<string, string>> = {
  AGACHARSE: 'Agacharse',
  LEVANTARSE: 'Levantarse',
  PISTOLA: 'Pistola',
  MANO: 'Mano',
  CUCHILLO: 'Cuchillo',
  JERINGUILLALETAL: 'Jeringuilla',
  MIRILLA: 'Rifle con mira',
  ARPON: 'Arpón',
  METRALLETA: 'Metralleta',
  GRANADA: 'Granada',
  SEGNUELO: 'Señuelo',
  BALSA: 'Balsa',
  BOMBATIEMPO: 'Bomba de tiempo',
  CARTUCHO: 'Carga remota',
  BOTIQUIN: 'Botiquín',
  UNIFORME: 'Uniforme',
  ACTSENUELOOFF: 'Encender el señuelo',
  ACTSENUELOON: 'Apagar el señuelo',
  ACTIVADOR: 'Detonador',
  CEPO: 'Cepo',
  CAMUFLARSE: 'Camuflarse',
  TRAJEBUZO: 'Traje de buzo',
  INSIGNIA: 'Insignia',
  ALICATE: 'Alicates',
  PIOLET: 'Piolet',
  BARCA: 'Bajar de la balsa',
  CAMION: 'Bajar del camión',
  NIDO: 'Dejar la ametralladora',
  CASA: 'Salir de la casa',
}

/**
 * The `srcset` of an icon: each of its files with its width. `urlOf` turns a file of `ui.json`
 * into the URL Vite serves; files it does not know are left out.
 */
export function iconSrcset(
  files: readonly { width: number; file: string }[],
  urlOf: (file: string) => string | undefined,
): string {
  return files
    .flatMap(({ width, file }) => {
      const url = urlOf(file)
      return url ? [`${url} ${width}w`] : []
    })
    .join(', ')
}
