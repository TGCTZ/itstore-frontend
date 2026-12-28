/** Overall state of an asset, derived by the API from its unit counts. */
export type AssetStatus = 'available' | 'all_out' | 'retired'
export type UnitIssueKind = 'needs_repair' | 'lost'
export type ItemStatus = 'checked_out' | 'returned' | 'partially_returned' | 'returned_damaged' | 'lost'

export interface AccessoryOption {
  id: number
  name: string
}

export interface AccessorySnapshot {
  id: number
  name: string
}

export interface User {
  id: number
  name: string
  email: string
  is_active: boolean
}

/** Optional name for one unit, such as "2" or a serial number. */
export interface UnitLabel {
  id: number
  name: string
  status: 'available' | 'checked_out' | UnitIssueKind
}

/** A damaged or lost unit that stays unavailable until someone settles it. */
export interface UnitIssue {
  id: number
  kind: UnitIssueKind
  unit_label: number | null
  unit_label_name: string
  notes: string
  opened_at: string
  checkout: number | null
}

export interface Asset {
  id: number
  asset_id: string
  name: string
  accessory_ids: number[]
  accessory_items: AccessoryOption[]
  missing_accessory_ids: number[]
  /** How many can still go out, only for accessories with some missing. */
  accessory_limits: { id: number; remaining: number }[]
  status: AssetStatus
  is_retired: boolean
  quantity: number
  available: number
  checked_out: number
  needs_repair: number
  lost: number
  labels: UnitLabel[]
  open_issues: UnitIssue[]
}

export interface Person {
  id: number
  first_name: string
  last_name: string
  phone: string
  recipient_type: string
}

export interface CheckoutItem {
  id: number
  asset: number
  asset_label: string
  asset_name: string
  asset_has_labels: boolean
  unit_label: number | null
  unit_label_name: string
  accessory_snapshot: AccessorySnapshot[]
  missing_accessories: AccessorySnapshot[]
  status: ItemStatus
  closed_at: string | null
  closed_by_name: string | null
  notes: string
}

export interface Event {
  id: number
  kind: string
  actor_name: string
  details: Record<string, unknown>
  created_at: string
}

export interface Checkout {
  id: number
  recipient: number
  recipient_first_name: string
  recipient_last_name: string
  recipient_phone: string
  /** Written at checkout; return notes live on the item. */
  issue_notes: string
  /** One item per unit; a status filter on the list leaves out the others. */
  items: CheckoutItem[]
  /** All units in this checkout, whatever the filter. */
  quantity: number
  units_out: number
  events: Event[]
  issued_at: string
  issued_by_name: string
}

export interface Page<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

