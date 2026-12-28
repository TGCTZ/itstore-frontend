import { describe, expect, it } from 'vitest'
import { eventLabel, quantityName, unitName } from './units'

describe('unitName', () => {
  it('shows the label after the asset name', () => {
    expect(unitName('PROJECTOR', '2', true)).toBe('PROJECTOR (2)')
  })

  it('points out a blank label only when the asset uses labels', () => {
    expect(unitName('PROJECTOR', '', true)).toBe('PROJECTOR (Not specified)')
    expect(unitName('LAPTOP', '', false)).toBe('LAPTOP')
  })

  it('does not repeat the number in names from before quantities', () => {
    expect(unitName('PROJECTOR 2', '2', true)).toBe('PROJECTOR 2')
    expect(unitName('PROJECTOR 12', '2', true)).toBe('PROJECTOR 12 (2)')
  })
})

describe('quantityName', () => {
  it('shows the quantity only for several units', () => {
    expect(quantityName('PROJECTOR', 2)).toBe('PROJECTOR × 2')
    expect(quantityName('PROJECTOR', 1)).toBe('PROJECTOR')
  })
})

describe('eventLabel', () => {
  it('shows a changed quantity', () => {
    const event = { id: 1, actor_name: 'Admin', created_at: '', kind: 'checkout_updated', details: { previous_quantity: 2, quantity: 3 } }
    expect(eventLabel(event)).toBe('checkout updated (quantity 2 to 3)')
    expect(eventLabel({ ...event, details: { previous_quantity: 2, quantity: 2 } })).toBe('checkout updated')
  })

  it('names the unit when the event recorded one', () => {
    const event = { id: 1, actor_name: 'Admin', created_at: '', kind: 'unit_repaired', details: { unit_label: '2' } }
    expect(eventLabel(event)).toBe('unit repaired (2)')
    expect(eventLabel({ ...event, details: {} })).toBe('unit repaired')
  })
})
