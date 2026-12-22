import { onUnmounted } from 'vue'

import { bus, type BridgeEvents } from '@/bridge/bus'

/** Contribute to this mission's load without exposing Vue or its assets to the engine. */
export function useMissionPreload(prepare: () => Promise<void>) {
  const register = (waitFor: BridgeEvents['engine:prepare']) => waitFor(prepare())
  bus.on('engine:prepare', register)
  onUnmounted(() => bus.off('engine:prepare', register))
}

export async function decodeImage(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
}
