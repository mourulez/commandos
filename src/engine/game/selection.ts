// Which commandos are selected. Ours, not the game's: on a touch screen a short press on a
// commando (its portrait or its body) selects only that one, as the game's click did, and a long
// press adds it, as the game's Ctrl + click did.

/**
 * The selection after a press on `token`: only it, or (`add`) the ones there were and it. The last
 * one is the one the camera and the status follow, so a commando added again moves to the end.
 */
export function nextSelection(current: readonly string[], token: string, add: boolean): string[] {
  if (!add) return [token]
  return [...current.filter((t) => t !== token), token]
}

/**
 * The ones a patrol holds are in no group (FUN_005e19e0): of several selected, only the others stay,
 * and an order for all does not free them. OURS: if it holds them all, the last one stays.
 */
export function withoutHeld(selected: readonly string[], held: (token: string) => boolean) {
  if (selected.length < 2) return [...selected]
  const free = selected.filter((t) => !held(t))
  return free.length > 0 ? free : selected.slice(-1)
}

/**
 * The commandos in the order of their portraits: the game's own order (`order`, its table of
 * characters), then any other in the order given.
 */
export function squadOrder<T>(
  items: readonly T[],
  name: (item: T) => string,
  order: readonly string[],
): T[] {
  const rank = (item: T) => {
    const index = order.indexOf(name(item))
    return index < 0 ? order.length : index
  }
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
    .map(({ item }) => item)
}
