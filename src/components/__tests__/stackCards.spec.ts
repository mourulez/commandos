import { afterEach, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'

import PortraitCard from '../PortraitCard.vue'
import VerbCard from '../VerbCard.vue'

enableAutoUnmount(afterEach)

it('keeps the portrait square and its own energy track visible even when empty', async () => {
  const member = {
    token: 'green',
    name: 'COMANDO',
    energy: 100,
    maxEnergy: 200,
    selected: false,
    crouched: false,
  }
  const card = mount(PortraitCard, { props: { member, scale: 2 } })
  expect(card.element.style.width).toBe('124px')
  expect(card.element.style.height).toBe('96px')
  expect(card.element.style.gap).toBe('6px')
  expect(card.get<HTMLElement>('.portrait').element.style.width).toBe('96px')
  // Half energy shows the bottom 18 of 37 rows, with the original rounding.
  const fill = card.get<HTMLElement>('.energy .bar').element
  expect(parseFloat(fill.style.clipPath.slice('inset('.length))).toBeCloseTo((19 / 37) * 100)

  await card.setProps({ member: { ...member, energy: 0 } })
  expect(card.find('.energy').exists()).toBe(true)
  expect(card.find('.bar').exists()).toBe(false)
  expect(card.classes()).toContain('dead')
})

it('sizes the verb icon to the full height minus two fixed border pixels at each scale', async () => {
  const verb = {
    id: 'PISTOLA',
    icon: 'IT_PISTOLA',
    kind: 'held' as const,
    count: null,
    armed: false,
  }
  const card = mount(VerbCard, { props: { verb, scale: 1 } })
  expect(card.element.style.width).toBe('48px')
  expect(card.element.style.height).toBe('48px')
  expect(card.get('img').attributes('sizes')).toBe('46px')
  await card.setProps({ scale: 57 / 48 })
  expect(card.get('img').attributes('sizes')).toBe('55px')
  await card.setProps({ scale: 2 })
  expect(card.get('img').attributes('sizes')).toBe('94px')
})
