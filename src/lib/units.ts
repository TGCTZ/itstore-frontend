import type { Event } from './types'

/**
 * Name one unit for display, such as "PROJECTOR (2)".
 *
 * Checkouts made before quantities existed were issued as "PROJECTOR 2", so the label is
 * not repeated when the name already ends with it.
 *
 * @param showBlank - Whether the asset uses labels, which makes a blank worth pointing out.
 */
export function unitName(assetName: string, label: string, showBlank = false): string {
  if (!label) return showBlank ? `${assetName} (Not specified)` : assetName
  return assetName.endsWith(` ${label.toLocaleUpperCase()}`) ? assetName : `${assetName} (${label})`
}

/** Name all units of a checkout for display, such as "PROJECTOR × 2". */
export function quantityName(assetName: string, quantity: number): string {
  return quantity > 1 ? `${assetName} × ${quantity}` : assetName
}

/** Describe an activity event, naming the unit when the event recorded one. */
export function eventLabel(event: Event): string {
  const kind = event.kind.replaceAll('_', ' ')
  const { unit_label: label, previous_quantity: before, quantity: after } = event.details
  if (typeof before === 'number' && typeof after === 'number' && before !== after) return `${kind} (quantity ${before} to ${after})`
  return typeof label === 'string' && label ? `${kind} (${label})` : kind
}
