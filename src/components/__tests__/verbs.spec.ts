import { describe, it, expect } from 'vitest'

import ui from '@assets/ui/ui.json'
import { VERB_IDS } from '@/sim/verbs'
import { iconSrcset, VERB_LABELS } from '../verbs'

describe('iconSrcset', () => {
  it('lists each file the browser can take, with its width', () => {
    const urls: Record<string, string> = { 'a-38.png': '/a38', 'a-76.png': '/a76' }
    const files = [
      { width: 38, file: 'a-38.png' },
      { width: 76, file: 'a-76.png' },
      { width: 114, file: 'a-114.png' },
    ]
    expect(iconSrcset(files, (f) => urls[f])).toBe('/a38 38w, /a76 76w')
  })
})

describe('the verbs of the catalog', () => {
  it('all have a label and an icon', () => {
    const icons = ui.verbs.icons as Record<string, unknown>
    expect(VERB_IDS.filter((id) => !VERB_LABELS[id])).toEqual([])
    expect(VERB_IDS.filter((id) => !icons[`IT_${id}`])).toEqual([])
  })
})
