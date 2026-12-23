import { ref } from 'vue'
import { defineStore } from 'pinia'

/** The merits of the campaign after a victory, and before it (`global+0x58`). */
export interface CampaignWin {
  before: number
  total: number
}

const KEY = 'commandos.campaign'
const VERSION = 1

/** The total after winning each mission, by its `.NUMMISION`. */
function read(): Record<string, number> {
  const out: Record<string, number> = {}
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as {
      version?: unknown
      after?: unknown
    } | null
    if (saved?.version !== VERSION || typeof saved.after !== 'object') return out
    for (const [mission, total] of Object.entries(saved.after ?? {}))
      if (Number.isInteger(total) && (total as number) >= 0) out[mission] = total as number
  } catch {
    // Nothing saved, broken, or the browser blocks storage: the campaign starts again.
  }
  return out
}

/**
 * The original carries the campaign's merits in each mission's password (FUN_005be270), so playing
 * a mission again starts from what there was before it. Without passwords, the total left by each
 * mission is kept, and mission N starts from N − 1's.
 */
export const useCampaignStore = defineStore('campaign', () => {
  const after = ref(read())

  function win(mission: number, merits: number): CampaignWin {
    const before = after.value[String(mission - 1)] ?? 0
    const total = before + merits
    after.value = { ...after.value, [mission]: total }
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: VERSION, after: after.value }))
    } catch {
      // It still counts until the page closes.
    }
    return { before, total }
  }

  return { after, win }
})
