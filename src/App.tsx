import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Boxes, Cable, Check, ClipboardList, Eye, LogOut, Menu, Pencil, Plus, Search, Settings, Trash2, UserPlus, Users, Wrench, X } from 'lucide-react'
import { api, errorMessage, hasSession, login, logout } from './lib/api'
import type { AccessoryOption, Asset, Checkout, CheckoutItem, Page, Person, UnitIssue, UnitIssueKind, UnitLabel, User } from './lib/types'
import { eventLabel, quantityName, unitName } from './lib/units'
import logo from './assets/tgc-logo.webp'

type Section = 'assets' | 'accessories' | 'people' | 'checkouts'

function usePage<T>(path: string, revision: number) {
  const [data, setData] = useState<Page<T> | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    setLoading(true)
    api<Page<T>>(path).then((result) => {
      if (active) { setData(result); setError('') }
    }).catch((reason: unknown) => {
      if (active) setError(errorMessage(reason instanceof Error ? reason.message : reason))
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [path, revision])
  return { data, error, loading }
}

async function allPages<T>(path: string): Promise<T[]> {
  const items: T[] = []
  let page = 1
  while (true) {
    const separator = path.includes('?') ? '&' : '?'
    const response = await api<Page<T>>(`${path}${separator}page=${page}`)
    items.push(...response.results)
    if (!response.next) return items
    page += 1
  }
}

function Notice({ children, tone = 'error' }: { children: ReactNode; tone?: 'error' | 'success' }) {
  return <div className={`notice ${tone}`} role="status">{children}</div>
}

type ToastTone = 'success' | 'error'
const ToastContext = createContext<(message: string, tone?: ToastTone) => void>(() => {})

function useToast() {
  return useContext(ToastContext)
}

function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string; tone: ToastTone } | null>(null)
  const nextId = useRef(0)
  const showToast = (message: string, tone: ToastTone = 'success') => setToast({ id: ++nextId.current, message, tone })
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3500)
    return () => window.clearTimeout(timer)
  }, [toast])
  return <ToastContext.Provider value={showToast}>{children}{toast && <div className={`toast ${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}><span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss notification">×</button></div>}</ToastContext.Provider>
}

function statusLabel(value: string) {
  return value.replaceAll('_', ' ')
}

function Badge({ value }: { value: string }) {
  return <span className={`badge badge-${value.replaceAll('_', '-')}`}>{statusLabel(value)}</span>
}

function Pager({ page, count, pageSize, onChange, onPageSizeChange }: { page: number; count: number; pageSize: number; onChange: (page: number) => void; onPageSizeChange: (size: number) => void }) {
  const pages = Math.max(1, Math.ceil(count / pageSize))
  if (count === 0) return null
  const first = (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, count)
  return <div className="pager">
    <span>Showing {first}–{last} of {count}</span>
    <div className="pager-controls">
      <label>Rows per page <select value={pageSize} onChange={event => onPageSizeChange(Number(event.target.value))}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label>
      <button disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
      <span>Page {page} of {pages}</span>
      <button disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button>
    </div>
  </div>
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

function dateTime(value: string | null) {
  return value ? new Date(value).toLocaleString() : '—'
}

function fullName(firstName: string, lastName: string) {
  return `${firstName.trim()} ${lastName.trim()}`.trim().toLocaleUpperCase()
}

function assetName(name: string) {
  return name.toLocaleUpperCase()
}

/**
 * Optional "Which one?" dropdown. Busy labels are left out.
 *
 * @param keepIds - Labels already on this checkout, which it may keep or swap.
 * @param takenIds - Labels chosen for other units in the same form.
 */
function UnitLabelSelect({ labels, value, keepIds = [], takenIds = [], onChange, label = 'Which one? (optional)' }: { labels: UnitLabel[]; value: number | null; keepIds?: (number | null)[]; takenIds?: (number | null)[]; onChange: (id: number | null) => void; label?: string }) {
  if (!labels.length) return null
  const choices = labels.filter(option => option.id === value || ((option.status === 'available' || keepIds.includes(option.id)) && !takenIds.includes(option.id)))
  return <Field label={label}><select value={value ?? ''} onChange={event => onChange(event.target.value ? Number(event.target.value) : null)}><option value="">Not specified</option>{choices.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></Field>
}

function toggled(ids: number[], id: number, checked: boolean) {
  return checked ? [...ids, id] : ids.filter(existing => existing !== id)
}

/**
 * Accessory checkboxes for the units of one checkout.
 *
 * @param available - How many of an accessory these units may still take; missing entries are unlimited.
 * @param needed - How many one tick uses, when the choice applies to several units.
 */
function AccessoryChoices({ legend, options, value, available, needed = 1, onChange }: { legend: string; options: AccessoryOption[]; value: number[]; available: Map<number, number>; needed?: number; onChange: (ids: number[]) => void }) {
  if (!options.length) return null
  return <fieldset className="accessory-field"><legend>{legend}</legend><div className="accessory-options">{options.map(option => {
    const left = available.get(option.id)
    const checked = value.includes(option.id)
    const short = left !== undefined && left < needed
    return <label className={`checkbox-line ${short && !checked ? 'accessory-missing' : ''}`} key={option.id}><input type="checkbox" checked={checked} disabled={short && !checked} onChange={event => onChange(toggled(value, option.id, event.currentTarget.checked))} />{option.name}{short && <small>{left ? `Only ${left} left` : 'None left'}</small>}</label>
  })}</div></fieldset>
}

function accessoryLimits(asset: Asset) {
  return new Map(asset.accessory_limits.map(entry => [entry.id, entry.remaining]))
}

/** Reduce the limits by what other units in the same form already use. */
function limitsAfter(limits: Map<number, number>, otherUnits: { accessoryIds: number[] }[]) {
  return new Map([...limits].map(([id, left]) => [id, left - otherUnits.filter(unit => unit.accessoryIds.includes(id)).length]))
}

/** Load a checkout with its asset, so a dialog never works from an outdated list row. */
function useCheckoutWithAsset(checkoutId: number) {
  const [data, setData] = useState<{ checkout: Checkout; asset: Asset } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api<Checkout>(`/checkouts/${checkoutId}/`)
      .then(async checkout => ({ checkout, asset: await api<Asset>(`/assets/${checkout.items[0].asset}/`) }))
      .then(result => { if (active) setData(result) })
      .catch((reason: unknown) => { if (active) setError(errorMessage(reason instanceof Error ? reason.message : reason)) })
    return () => { active = false }
  }, [checkoutId])
  return { data, error }
}

function dateOnly(value: string | null) {
  return value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Dar_es_Salaam', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value)) : '—'
}

function weekday(value: string | null) {
  return value ? new Intl.DateTimeFormat('en', { timeZone: 'Africa/Dar_es_Salaam', weekday: 'long' }).format(new Date(value)) : ''
}

function todayDateInput() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Dar_es_Salaam', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

function firstDayOfMonthInput() {
  return `${todayDateInput().slice(0, 8)}01`
}

function PageHeader({ title, description, action, className = '' }: { title: string; description: string; action?: ReactNode; className?: string }) {
  return <div className={`page-header ${className}`}><div className="page-heading"><h1>{title}</h1><p>{description}</p></div>{action}</div>
}

function Assets({ revision, reload }: { revision: number; reload: () => void }) {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [editing, setEditing] = useState<Asset | 'new' | null>(null)
  const [viewing, setViewing] = useState<{ id: number; repair: boolean } | null>(null)
  const path = `/assets/?page=${page}&page_size=${pageSize}&q=${encodeURIComponent(q)}&status=${status}`
  const { data, error, loading } = usePage<Asset>(path, revision)
  // The listed row may be out of date, for example right after a write-off.
  async function editAsset(asset: Asset) {
    try { setEditing(await api<Asset>(`/assets/${asset.id}/`)) }
    catch (reason) { toast(errorMessage(reason instanceof Error ? reason.message : reason), 'error') }
  }
  async function deleteAsset(asset: Asset) {
    if (!window.confirm(`Delete ${assetName(asset.name)}? Assets with checkout history must be retired instead.`)) return
    try { await api(`/assets/${asset.id}/`, { method: 'DELETE' }); toast('Asset deleted.'); reload() }
    catch (reason) { toast(errorMessage(reason instanceof Error ? reason.message : reason), 'error') }
  }
  return <>
    <PageHeader className="assets-page-header" title="Assets" description="Each kind of device or tool has one name, a total quantity, and its included accessories." action={<button className="primary" onClick={() => setEditing('new')}><Plus size={17} /> Add asset</button>} />
    <div className="toolbar assets-toolbar"><div className="search"><Search size={18} /><input aria-label="Search assets" placeholder="Search by name" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />{q && <button type="button" className="search-clear" aria-label="Clear asset search" title="Clear search" onClick={() => { setQ(''); setPage(1) }}><X size={16} /></button>}</div><select aria-label="Filter assets" value={status} onChange={e => { setStatus(e.target.value); setPage(1) }}><option value="">All statuses</option>{['available', 'all_out', 'checked_out', 'needs_repair', 'lost', 'retired'].map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}</select></div>
    {error && <Notice>{error}</Notice>}
    <div className="panel table-wrap"><table><thead><tr><th className="table-serial">SN</th><th>Name</th><th>Availability</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data?.results.map((asset, index) => <tr key={asset.id} className="clickable-row" tabIndex={0} aria-label={`View details for ${assetName(asset.name)}`} onClick={event => { if (event.target instanceof Element && event.target.closest('button')) return; setViewing({ id: asset.id, repair: false }) }} onKeyDown={event => { if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return; event.preventDefault(); setViewing({ id: asset.id, repair: false }) }}><td className="table-serial" data-label="SN">{(page - 1) * pageSize + index + 1}</td><td className="strong" data-label="Name">{assetName(asset.name)}</td><td className="nowrap" data-label="Availability">{asset.available} of {asset.quantity} available{problemSummary(asset) && <small>{problemSummary(asset)}</small>}</td><td data-label="Status"><Badge value={asset.status} /></td><td className="row-actions" data-label="Actions"><button className="text-button action-open" onClick={() => setViewing({ id: asset.id, repair: false })}><Eye size={14} /> View</button><button className="text-button action-edit" onClick={() => editAsset(asset)}><Pencil size={14} /> Edit</button><button className="text-button" onClick={() => setViewing({ id: asset.id, repair: true })}><Wrench size={14} /> Repair / lost</button><button className="text-button destructive" onClick={() => deleteAsset(asset)}><Trash2 size={14} /> Delete</button></td></tr>)}</tbody></table>{loading && <p className="empty">Loading assets…</p>}{!loading && !data?.results.length && <p className="empty">No assets found.</p>}</div>
    <Pager page={page} count={data?.count || 0} pageSize={pageSize} onChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
    {editing && <AssetForm asset={editing === 'new' ? null : editing} close={() => setEditing(null)} saved={() => { toast(editing === 'new' ? 'Asset added.' : 'Asset updated.'); setEditing(null); reload() }} />}
    {viewing && <AssetDetail assetId={viewing.id} showRepair={viewing.repair} close={() => setViewing(null)} changed={reload} edit={asset => { setViewing(null); setEditing(asset) }} />}
  </>
}

/** List the labels of several units, or an empty string when the asset uses none. */
function labelList(items: CheckoutItem[]) {
  if (!items.some(item => item.unit_label_name || item.asset_has_labels)) return ''
  const names = items.map(item => item.unit_label_name).filter(Boolean)
  const blanks = items.length - names.length
  return [...names, ...(blanks ? [`${blanks} not specified`] : [])].join(', ')
}

/**
 * Whether nothing tells these units apart, as with a pile of paper.
 *
 * Such units are handled by number, because one card per unit would be unusable for hundreds.
 */
function interchangeable(items: CheckoutItem[], asset: Asset) {
  return !asset.labels.length && !items.some(item => item.unit_label_name || item.accessory_snapshot.length)
}

/** Collect entries that would read the same, so they can be shown once with a count. */
function groupBy<T>(entries: T[], key: (entry: T) => string) {
  const groups = new Map<string, T[]>()
  for (const entry of entries) groups.set(key(entry), [...(groups.get(key(entry)) ?? []), entry])
  return [...groups.values()]
}

/** Describe the units of one checkout on one line, such as "PROJECTOR × 2 (1, 3)". */
function unitsSummary(items: CheckoutItem[], quantity: number) {
  const [first] = items
  if (quantity === 1) return unitName(assetName(first.asset_name), first.unit_label_name, first.asset_has_labels)
  const labels = labelList(items)
  return quantityName(assetName(first.asset_name), quantity) + (labels && ` (${labels})`)
}

/** Point out units that need attention, such as "1 in repair · 1 lost". */
function problemSummary(asset: Asset) {
  return [
    asset.needs_repair && `${asset.needs_repair} in repair`,
    asset.lost && `${asset.lost} lost`,
  ].filter(Boolean).join(' · ')
}

/** Show everything about an asset, and settle or report its damaged and lost units. */
function AssetDetail({ assetId, showRepair, close, changed, edit }: { assetId: number; showRepair: boolean; close: () => void; changed: () => void; edit: (asset: Asset) => void }) {
  const toast = useToast()
  const [asset, setAsset] = useState<Asset | null>(null)
  const [holders, setHolders] = useState<{ checkout: Checkout; items: CheckoutItem[] }[]>([])
  const [holdersError, setHoldersError] = useState('')
  const [reporting, setReporting] = useState(showRepair)
  const repairHeading = useRef<HTMLHeadingElement>(null)
  const loaded = asset !== null
  useEffect(() => { if (showRepair && loaded) repairHeading.current?.scrollIntoView() }, [showRepair, loaded])
  const [writingOff, setWritingOff] = useState<UnitIssue | null>(null)
  const [writeOffLabelId, setWriteOffLabelId] = useState<number | null>(null)
  const [kind, setKind] = useState<UnitIssueKind>('needs_repair')
  const [labelId, setLabelId] = useState<number | null>(null)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { api<Asset>(`/assets/${assetId}/`).then(setAsset).catch((reason: unknown) => setError(errorMessage(reason instanceof Error ? reason.message : reason))) }, [assetId])
  useEffect(() => {
    let active = true
    allPages<Checkout>('/checkouts/?status=checked_out&page_size=100')
      .then(checkouts => { if (active) setHolders(checkouts.map(checkout => ({ checkout, items: checkout.items.filter(item => item.asset === assetId) })).filter(holder => holder.items.length > 0)) })
      .catch((reason: unknown) => { if (active) setHoldersError(errorMessage(reason instanceof Error ? reason.message : reason)) })
    return () => { active = false }
  }, [assetId])
  async function send(path: string, body: object, message: string) {
    setBusy(true); setError('')
    try {
      setAsset(await api<Asset>(path, { method: 'POST', body: JSON.stringify(body) }))
      setWritingOff(null); setReporting(false); setWriteOffLabelId(null); setLabelId(null); setNotes('')
      toast(message); changed()
    } catch (reason) { setError(errorMessage(reason instanceof Error ? reason.message : reason)) } finally { setBusy(false) }
  }
  const settle = (issue: UnitIssue, resolution: 'repaired' | 'found' | 'written_off') => send(
    `/unit-issues/${issue.id}/resolve/`,
    { resolution, ...(resolution === 'written_off' && !issue.unit_label ? { unit_label_id: writeOffLabelId } : {}) },
    resolution === 'written_off' ? 'Unit written off. The total is one lower.' : `Unit marked ${resolution}.`,
  )
  const title = asset ? assetName(asset.name) : 'Asset details'
  return <div className="overlay" role="presentation" onClick={event => { if (event.target === event.currentTarget && !busy) close() }}><div className="dialog wide" role="dialog" aria-modal="true" aria-label={title}><div className="dialog-head"><h2>{title}</h2><button type="button" disabled={busy} onClick={close} aria-label="Close">×</button></div><div className="form-stack">
    {error && <Notice>{error}</Notice>}
    {!asset ? !error && <p>Loading…</p> : <>
      <div className="asset-detail-status"><Badge value={asset.status} /><button type="button" className="text-button action-edit" disabled={busy} onClick={() => edit(asset)}><Pencil size={14} /> Edit asset</button></div>
      <dl className="stock-counts">{([['Total', asset.quantity], ['Available', asset.available], ['Checked out', asset.checked_out], ['Needs repair', asset.needs_repair], ['Lost', asset.lost]] as const).map(([name, count]) => <div key={name}><dt>{name}</dt><dd>{count}</dd></div>)}</dl>
      <h3>Included accessories</h3>
      {asset.accessory_items.length ? <ul className="chip-list">{asset.accessory_items.map(item => <li key={item.id}>{item.name}{asset.missing_accessory_ids.includes(item.id) && ' (none left)'}</li>)}</ul> : <p className="hint">No accessories are assigned to this asset.</p>}
      <h3>Unit labels</h3>
      {asset.labels.length ? <ul className="chip-list">{asset.labels.map(label => <li key={label.id}><strong>{label.name}</strong><Badge value={label.status} /></li>)}</ul> : <p className="hint">No unit labels.</p>}
      {asset.checked_out > 0 && <><h3>Checked out to</h3>{holdersError ? <p className="hint">Could not load the open checkouts: {holdersError}</p> : <div className="event-list">{holders.map(({ checkout, items }) => <div key={checkout.id}><strong>{fullName(checkout.recipient_first_name, checkout.recipient_last_name)}</strong><span>{unitsSummary(items, items.length)} · Checkout #{checkout.id} · {dateOnly(checkout.issued_at)}</span></div>)}</div>}</>}
      <h3 ref={repairHeading}>Repair and lost units</h3>
      {asset.open_issues.length ? <div className="item-list">{asset.open_issues.map(issue => <div className="item-row" key={issue.id}>
        <div className="item-row-heading"><strong>{unitName(assetName(asset.name), issue.unit_label_name, asset.labels.length > 0)}</strong><Badge value={issue.kind} /></div>
        <small>Since {dateOnly(issue.opened_at)}{issue.checkout ? ` · Checkout #${issue.checkout}` : ''}</small>
        {issue.notes && <small className="note-text">{issue.notes}</small>}
        {writingOff?.id === issue.id ? <>
          <p className="hint">Writing off removes this unit for good and lowers the total from {asset.quantity} to {asset.quantity - 1}. Its history is kept.</p>
          {!issue.unit_label && <UnitLabelSelect label="Which label goes with it?" labels={asset.labels} value={writeOffLabelId} onChange={setWriteOffLabelId} />}
          <div className="form-actions"><button type="button" disabled={busy} onClick={() => setWritingOff(null)}>Cancel</button><button type="button" className="primary" disabled={busy} onClick={() => settle(issue, 'written_off')}>{busy ? 'Saving…' : 'Confirm write-off'}</button></div>
        </> : <div className="item-row-actions"><button type="button" className="text-button action-return" disabled={busy} onClick={() => settle(issue, issue.kind === 'lost' ? 'found' : 'repaired')}><Check size={14} /> {issue.kind === 'lost' ? 'Mark found' : 'Mark repaired'}</button><button type="button" className="text-button destructive" disabled={busy} onClick={() => { setWritingOff(issue); setWriteOffLabelId(null) }}>Write off</button></div>}
      </div>)}</div> : <p className="hint">No units are in repair or lost.</p>}
      {asset.available > 0 && !reporting && <button type="button" className="text-button align-start label-add" onClick={() => setReporting(true)}>Report a damaged or lost unit</button>}
      {asset.available > 0 && reporting && <form className="resolve-panel" onSubmit={event => { event.preventDefault(); void send(`/assets/${asset.id}/report-issue/`, { kind, unit_label_id: labelId, notes }, 'Unit marked unavailable.') }}>
        <h3>Report a unit that is not checked out</h3>
        <Field label="Problem"><select value={kind} onChange={event => setKind(event.target.value as UnitIssueKind)}><option value="needs_repair">Needs repair</option><option value="lost">Lost</option></select></Field>
        <UnitLabelSelect labels={asset.labels} value={labelId} onChange={setLabelId} />
        <Field label="Notes (optional)"><textarea value={notes} onChange={event => setNotes(event.target.value)} /></Field>
        <div className="form-actions"><button type="button" disabled={busy} onClick={() => setReporting(false)}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Mark unavailable'}</button></div>
      </form>}
    </>}
  </div></div></div>
}

function AssetForm({ asset, close, saved }: { asset: Asset | null; close: () => void; saved: () => void }) {
  const toast = useToast()
  const [name, setName] = useState(asset?.name || '')
  const [accessoryIds, setAccessoryIds] = useState<number[]>(asset?.accessory_ids || [])
  const [accessories, setAccessories] = useState<AccessoryOption[]>([])
  const [quantity, setQuantity] = useState(String(asset?.quantity ?? 1))
  const [labels, setLabels] = useState<{ key: number; id?: number; name: string; status: UnitLabel['status'] }[]>(asset?.labels.map(label => ({ ...label, key: label.id })) || [])
  const nextLabelKey = useRef(-1)
  const [isRetired, setIsRetired] = useState(asset?.is_retired || false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { allPages<AccessoryOption>('/accessories/').then(setAccessories).catch((reason: unknown) => setError(String(reason))) }, [])
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    const nextLabels = labels.filter(label => label.name.trim()).map(({ id, name: labelName }) => ({ ...(id ? { id } : {}), name: labelName.trim() }))
    const labelsChanged = JSON.stringify(nextLabels) !== JSON.stringify((asset?.labels ?? []).map(({ id, name: labelName }) => ({ id, name: labelName })))
    try {
      // Send stock fields only when edited, so saving a rename cannot undo a stock change made elsewhere.
      await api(asset ? `/assets/${asset.id}/` : '/assets/', {
        method: asset ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name, accessory_ids: accessoryIds,
          ...(Number(quantity) !== asset?.quantity ? { quantity: Number(quantity) } : {}),
          ...(labelsChanged ? { labels: nextLabels } : {}),
          ...(asset && isRetired !== asset.is_retired ? { is_retired: isRetired } : {}),
        }),
      })
      saved()
    } catch (reason) { const message = errorMessage(reason instanceof Error ? reason.message : reason); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  return <div className="overlay" role="presentation" onClick={event => { if (event.target === event.currentTarget) close() }}><div className="dialog" role="dialog" aria-modal="true" aria-label={asset ? 'Edit asset' : 'Add asset'}><div className="dialog-head"><h2>{asset ? 'Edit asset' : 'Add asset'}</h2><button onClick={close} aria-label="Close">×</button></div><form onSubmit={submit} className="form-stack">
    {error && <Notice>{error}</Notice>}
    <Field label="Name *"><input required autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="For example, Projector" /></Field>
    <Field label="Total quantity *"><input required type="number" min={asset ? asset.checked_out + asset.needs_repair + asset.lost : 1} step={1} value={quantity} onChange={e => setQuantity(e.target.value)} /></Field>
    <fieldset className="accessory-field"><legend>Unit labels (optional)</legend><p className="hint">Name units, such as 1, 2, 3 or serial numbers, to record which one went out.</p>
      {labels.map((label, index) => <div className="label-row" key={label.key}><input aria-label={`Unit label ${index + 1}`} maxLength={80} autoFocus={!label.id} value={label.name} onChange={event => { const nextName = event.target.value; setLabels(current => current.map(entry => entry.key === label.key ? { ...entry, name: nextName } : entry)) }} />{label.status === 'available' ? <button type="button" className="text-button destructive" aria-label={`Remove unit label ${label.name || index + 1}`} onClick={() => setLabels(current => current.filter(entry => entry.key !== label.key))}><X size={14} /></button> : <Badge value={label.status} />}</div>)}
      <button type="button" className="text-button align-start label-add" disabled={labels.length >= Number(quantity)} onClick={() => { const key = nextLabelKey.current--; setLabels(current => [...current, { key, name: '', status: 'available' }]) }}><Plus size={14} /> Add label</button>
    </fieldset>
    <fieldset className="accessory-field"><legend>Included accessories</legend>{accessories.length ? <div className="accessory-options">{accessories.map(option => <label className="checkbox-line" key={option.id}><input type="checkbox" checked={accessoryIds.includes(option.id)} onChange={event => { const checked = event.currentTarget.checked; setAccessoryIds(current => checked ? [...current, option.id] : current.filter(id => id !== option.id)) }} />{option.name}</label>)}</div> : <p className="hint">No accessory options yet. Add them from Accessories.</p>}</fieldset>
    {asset && <><label className="checkbox-line"><input type="checkbox" checked={isRetired} disabled={!isRetired && asset.checked_out > 0} onChange={e => setIsRetired(e.target.checked)} />Retired (cannot be checked out)</label>{asset.checked_out > 0 && !isRetired && <p className="hint">Record the return of every unit before retiring this asset.</p>}</>}
    <div className="form-actions"><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save asset'}</button></div>
  </form></div></div>
}

function Accessories({ saved }: { saved: () => void }) {
  const toast = useToast()
  const [options, setOptions] = useState<AccessoryOption[]>([])
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  async function reloadOptions() {
    setOptions(await allPages<AccessoryOption>('/accessories/'))
  }
  useEffect(() => { allPages<AccessoryOption>('/accessories/').then(setOptions).catch((reason: unknown) => setError(String(reason))) }, [])
  async function createOption(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try { await api('/accessories/', { method: 'POST', body: JSON.stringify({ name }) }); setName(''); await reloadOptions(); toast('Accessory option added.'); setAdding(false); saved() }
    catch (reason) { const message = errorMessage(reason instanceof Error ? reason.message : reason); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  async function updateOption(option: AccessoryOption, nextName: string) {
    setError('')
    try { await api(`/accessories/${option.id}/`, { method: 'PATCH', body: JSON.stringify({ name: nextName }) }); await reloadOptions(); toast('Accessory option updated.'); saved(); return true }
    catch (reason) { const message = errorMessage(reason instanceof Error ? reason.message : reason); setError(message); toast(message, 'error'); return false }
  }
  async function deleteOption(option: AccessoryOption) {
    if (!window.confirm(`Delete ${option.name}? It must first be removed from every asset that uses it.`)) return
    setError('')
    try { await api(`/accessories/${option.id}/`, { method: 'DELETE' }); await reloadOptions(); toast('Accessory option deleted.'); saved() }
    catch (reason) { const message = errorMessage(reason instanceof Error ? reason.message : reason); setError(message); toast(message, 'error') }
  }
  const filteredOptions = options.filter(option => option.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))
  const firstIndex = (page - 1) * pageSize
  const pagedOptions = filteredOptions.slice(firstIndex, firstIndex + pageSize)
  useEffect(() => {
    const lastPage = Math.max(1, Math.ceil(filteredOptions.length / pageSize))
    if (page > lastPage) setPage(lastPage)
  }, [filteredOptions.length, page, pageSize])
  return <>
    <PageHeader title="Accessories" description="Manage shared accessory options available to assign to assets." action={<button className="primary" onClick={() => { setName(''); setError(''); setAdding(true) }}><Plus size={17} /> Add accessory</button>} />
    {!adding && error && <Notice>{error}</Notice>}
    <div className="panel accessory-management-page">
      <div className="search"><Search size={18} /><input aria-label="Search accessories" placeholder="Search by name" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />{q && <button type="button" className="search-clear" aria-label="Clear accessory search" title="Clear search" onClick={() => { setQ(''); setPage(1) }}><X size={16} /></button>}</div>
      {pagedOptions.length > 0 && <div className="table-wrap"><table><thead><tr><th className="table-serial">SN</th><th>Accessory</th><th>Actions</th></tr></thead><tbody>{pagedOptions.map((option, index) => <AccessoryOptionRow key={option.id} serialNumber={firstIndex + index + 1} option={option} save={updateOption} remove={deleteOption} />)}</tbody></table></div>}
      {options.length > 0 && !filteredOptions.length && <p className="empty">No accessories match “{q.trim()}”.</p>}
      {!options.length && !error && <p className="empty">No accessory options found.</p>}
      <Pager page={page} count={filteredOptions.length} pageSize={pageSize} onChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
    </div>
    {adding && <div className="overlay" role="presentation" onClick={event => { if (event.target === event.currentTarget && !busy) setAdding(false) }}><div className="dialog" role="dialog" aria-modal="true" aria-label="Add accessory"><div className="dialog-head"><h2>Add accessory</h2><button type="button" disabled={busy} onClick={() => setAdding(false)} aria-label="Close">×</button></div><form className="form-stack" onSubmit={createOption}>{error && <Notice>{error}</Notice>}<Field label="Accessory name"><input required autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="For example, Power cable" /></Field><div className="form-actions"><button type="button" disabled={busy} onClick={() => setAdding(false)}>Cancel</button><button className="primary" disabled={busy || !name.trim()}><Plus size={16} /> {busy ? 'Adding…' : 'Add accessory'}</button></div></form></div></div>}
  </>
}

function AccessoryOptionRow({ serialNumber, option, save, remove }: { serialNumber: number; option: AccessoryOption; save: (option: AccessoryOption, name: string) => Promise<boolean>; remove: (option: AccessoryOption) => Promise<void> }) {
  const [name, setName] = useState(option.name)
  const [editing, setEditing] = useState(false)
  const hasNameChange = name.trim() !== option.name
  async function submitSave() {
    if (hasNameChange && name.trim() && await save(option, name.trim())) setEditing(false)
  }
  return <tr><td className="table-serial" data-label="SN">{serialNumber}</td><td data-label="Accessory">{editing ? <input aria-label={`Accessory name ${option.name}`} autoFocus value={name} onChange={e => setName(e.target.value)} /> : option.name}</td><td className="row-actions" data-label="Actions">{editing ? <><button type="button" className="text-button action-edit" disabled={!hasNameChange || !name.trim()} onClick={submitSave}>Save</button><button type="button" className="text-button" onClick={() => { setName(option.name); setEditing(false) }}>Cancel</button></> : <button type="button" className="text-button" onClick={() => setEditing(true)}>Edit</button>}<button type="button" className="text-button destructive" onClick={() => remove(option)}><Trash2 size={14} /> Delete</button></td></tr>
}

function People({ revision, reload }: { revision: number; reload: () => void }) {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [editing, setEditing] = useState<Person | 'new' | null>(null)
  const { data, error, loading } = usePage<Person>(`/people/?page=${page}&page_size=${pageSize}&q=${encodeURIComponent(q)}`, revision)
  async function deletePerson(person: Person) {
    if (!window.confirm(`Delete ${fullName(person.first_name, person.last_name)}? People with checkout history cannot be deleted.`)) return
    try { await api(`/people/${person.id}/`, { method: 'DELETE' }); toast('Person deleted.'); reload() }
    catch (reason) { toast(errorMessage(reason instanceof Error ? reason.message : reason), 'error') }
  }
  return <>
    <PageHeader title="People" description="Save recipient contact details for future checkouts." action={<button className="primary" onClick={() => setEditing('new')}><Plus size={17} /> Add person</button>} />
    <div className="toolbar"><div className="search"><Search size={18} /><input aria-label="Search people" placeholder="Search name or phone" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />{q && <button type="button" className="search-clear" aria-label="Clear people search" title="Clear search" onClick={() => { setQ(''); setPage(1) }}><X size={16} /></button>}</div></div>
    {error && <Notice>{error}</Notice>}
    <div className="panel table-wrap"><table><thead><tr><th>Full name</th><th>Phone</th><th>Recipient type</th><th></th></tr></thead><tbody>{data?.results.map(person => <tr key={person.id}><td className="strong" data-label="Full name">{fullName(person.first_name, person.last_name)}</td><td data-label="Phone">{person.phone}</td><td data-label="Recipient type">{person.recipient_type || '—'}</td><td className="row-actions" data-label="Actions"><button className="text-button" onClick={() => setEditing(person)}>Edit</button><button className="text-button destructive" onClick={() => deletePerson(person)}><Trash2 size={14} /> Delete</button></td></tr>)}</tbody></table>{loading && <p className="empty">Loading people…</p>}{!loading && !data?.results.length && <p className="empty">No people found.</p>}</div><Pager page={page} count={data?.count || 0} pageSize={pageSize} onChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
    {editing && <PersonForm person={editing === 'new' ? null : editing} close={() => setEditing(null)} saved={() => { toast(editing === 'new' ? 'Person added.' : 'Person updated.'); setEditing(null); reload() }} />}
  </>
}

function PersonForm({ person, close, saved }: { person: Person | null; close: () => void; saved: () => void }) {
  const toast = useToast()
  const [firstName, setFirstName] = useState(person?.first_name || '')
  const [lastName, setLastName] = useState(person?.last_name || '')
  const [phone, setPhone] = useState(person?.phone || '')
  const [type, setType] = useState(person?.recipient_type || 'employee')
  const [possibleMatches, setPossibleMatches] = useState<Person[]>([])
  const [checkingMatches, setCheckingMatches] = useState(false)
  const [matchCheckError, setMatchCheckError] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const first = firstName.trim()
    const last = lastName.trim()
    const digits = phone.replace(/\D/g, '')
    if (person || !first || !last || !digits) {
      setPossibleMatches([])
      setCheckingMatches(false)
      setMatchCheckError(false)
      return
    }
    let active = true
    setCheckingMatches(true)
    setMatchCheckError(false)
    setPossibleMatches([])
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        duplicate_check: '1', first_name: first, last_name: last,
        phone: phone.trim(), recipient_type: type,
      })
      api<Page<Person>>(`/people/?${params.toString()}`)
        .then(result => {
          if (!active) return
          const normalizedFirst = first.toLocaleLowerCase()
          const normalizedLast = last.toLocaleLowerCase()
          setPossibleMatches(result.results.filter(existing => {
            return existing.first_name.trim().toLocaleLowerCase() === normalizedFirst &&
              existing.last_name.trim().toLocaleLowerCase() === normalizedLast &&
              existing.phone.replace(/\D/g, '') === digits &&
              existing.recipient_type === type
          }))
        })
        .catch(() => { if (active) { setPossibleMatches([]); setMatchCheckError(true) } })
        .finally(() => { if (active) setCheckingMatches(false) })
    }, 300)
    return () => { active = false; window.clearTimeout(timer) }
  }, [firstName, lastName, phone, type, person])
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      await api(person ? `/people/${person.id}/` : '/people/', {
        method: person ? 'PATCH' : 'POST', body: JSON.stringify({ first_name: firstName.trim(), last_name: lastName.trim(), phone, recipient_type: type }),
      })
      saved()
    } catch (reason) { const message = errorMessage(reason instanceof Error ? reason.message : reason); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  return <div className="overlay" role="presentation" onClick={event => { if (event.target === event.currentTarget) close() }}><div className="dialog" role="dialog" aria-modal="true" aria-label={person ? 'Edit person' : 'Add person'}><div className="dialog-head"><h2>{person ? 'Edit person' : 'Add person'}</h2><button onClick={close} aria-label="Close">×</button></div><form onSubmit={submit} className="form-stack">
    {error && <Notice>{error}</Notice>}<div className="person-name-grid"><Field label="First name"><input required value={firstName} onChange={e => setFirstName(e.target.value)} /></Field><Field label="Last name"><input required value={lastName} onChange={e => setLastName(e.target.value)} /></Field></div><div className="person-contact-grid"><Field label="Phone number"><input required type="tel" value={phone} onChange={e => setPhone(e.target.value)} /></Field><Field label="Recipient type"><select required value={type} onChange={e => setType(e.target.value)}>{['employee', 'student', 'guest'].map(value => <option key={value} value={value}>{value.charAt(0).toUpperCase() + value.slice(1)}</option>)}</select></Field></div>
    {checkingMatches && <p className="hint">Checking existing people…</p>}
    {matchCheckError && <p className="hint">Could not check for existing people. You can still save.</p>}
    {possibleMatches.length > 0 && <section className="duplicate-suggestions" aria-live="polite"><strong>Possible existing people</strong><p>All person details match this record.</p><ul>{possibleMatches.map(existing => <li key={existing.id}><span><strong>{fullName(existing.first_name, existing.last_name)}</strong><small>{existing.phone} · {existing.recipient_type}</small></span><small>Exact match</small></li>)}</ul></section>}
    <div className="form-actions"><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save person'}</button></div>
  </form></div></div>
}

function Checkouts({ revision, reload }: { revision: number; reload: () => void }) {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [dateFrom, setDateFrom] = useState(() => firstDayOfMonthInput())
  const [dateTo, setDateTo] = useState(() => todayDateInput())
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [creating, setCreating] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [returningId, setReturningId] = useState<number | null>(null)
  const query = new URLSearchParams({ page: String(page), page_size: String(pageSize), q, status })
  if (dateFrom) query.set('date_from', dateFrom)
  if (dateTo) query.set('date_to', dateTo)
  const { data, error, loading } = usePage<Checkout>(`/checkouts/?${query.toString()}`, revision)
  return <>
    <PageHeader title="Checkouts" description="Track issued items and partial returns." action={<button className="primary" onClick={() => setCreating(true)}><Plus size={17} /> New checkout</button>} />
    <div className="toolbar checkout-toolbar"><div className="search"><Search size={18} /><input aria-label="Search checkouts" placeholder="Search recipient, phone, or asset" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />{q && <button type="button" className="search-clear" aria-label="Clear checkout search" title="Clear search" onClick={() => { setQ(''); setPage(1) }}><X size={16} /></button>}</div><select aria-label="Filter checkout items by status" value={status} onChange={e => { setStatus(e.target.value); setPage(1) }}><option value="">All item statuses</option><option value="checked_out">Checked out</option><option value="returned">Returned</option><option value="partially_returned">Partially returned</option><option value="returned_damaged">Returned damaged</option><option value="lost">Lost</option></select><div className="date-range-filter"><label>From<input aria-label="Filter checkouts from date" type="date" value={dateFrom} max={dateTo || undefined} onChange={e => { setDateFrom(e.target.value); setPage(1) }} /></label><label>To<input aria-label="Filter checkouts to date" type="date" value={dateTo} min={dateFrom || undefined} onChange={e => { setDateTo(e.target.value); setPage(1) }} /></label><button type="button" className="clear-date-filter" disabled={dateFrom === firstDayOfMonthInput() && dateTo === todayDateInput()} onClick={() => { setDateFrom(firstDayOfMonthInput()); setDateTo(todayDateInput()); setPage(1) }}>Clear dates</button></div></div>
    {error && <Notice>{error}</Notice>}
    <div className="panel table-wrap"><table><thead><tr><th className="checkout-serial">SN</th><th>Full name</th><th>Phone number</th><th>Asset name</th><th>Issued on</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data?.results.filter(checkout => checkout.items.length > 0).map(checkout => {
      const { items, quantity } = checkout
      const name = assetName(items[0].asset_name)
      const labels = quantity > 1 ? labelList(items) : ''
      const statuses = [...new Set(items.map(item => item.status))]
      return <tr key={checkout.id} className="clickable-row" tabIndex={0} aria-label={`Open checkout #${checkout.id} details for ${quantityName(name, quantity)}`} onClick={event => { if (event.target instanceof Element && event.target.closest('button')) return; setSelectedId(checkout.id) }} onKeyDown={event => { if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return; event.preventDefault(); setSelectedId(checkout.id) }}>
        <td className="strong checkout-serial" data-label="SN">#{checkout.id}</td>
        <td data-label="Full name">{fullName(checkout.recipient_first_name, checkout.recipient_last_name)}</td>
        <td data-label="Phone number">{checkout.recipient_phone}</td>
        <td data-label="Asset name">{quantity > 1 ? quantityName(name, quantity) : unitsSummary(items, 1)}{labels && <small>{labels}</small>}</td>
        <td data-label="Issued on"><span>{dateOnly(checkout.issued_at)}</span><small className="issued-weekday">{weekday(checkout.issued_at)}</small></td>
        <td data-label="Status">{statuses.map(value => <div className="unit-status" key={value}><Badge value={value} />{quantity > 1 && <span>{items.filter(item => item.status === value).length} of {quantity}</span>}</div>)}</td>
        <td className="row-actions" data-label="Actions">{checkout.units_out > 0 && <><button className="text-button action-edit" onClick={() => setEditingId(checkout.id)}><Pencil size={14} /> Edit</button><button className="text-button action-return" onClick={() => setReturningId(checkout.id)}><Check size={14} /> Mark returned</button></>}<button className="text-button action-open" onClick={() => setSelectedId(checkout.id)}><Eye size={14} /> Open</button></td>
      </tr>
    })}</tbody></table>{loading && <p className="empty">Loading checkouts…</p>}{!loading && !data?.results.length && <p className="empty">No checkouts found.</p>}</div><Pager page={page} count={data?.count || 0} pageSize={pageSize} onChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
    {creating && <CheckoutForm close={() => setCreating(false)} saved={() => { toast('Checkout created.'); setCreating(false); reload() }} />}
    {editingId !== null && <CheckoutEditForm checkoutId={editingId} close={() => setEditingId(null)} saved={() => { setEditingId(null); toast('Checkout updated.'); reload() }} />}
    {returningId !== null && <ReturnDialog checkoutId={returningId} close={() => setReturningId(null)} saved={message => { setReturningId(null); toast(message); reload() }} />}
    {selectedId && <CheckoutDetail id={selectedId} revision={revision} close={() => setSelectedId(null)} reload={reload} />}
  </>
}

function CheckoutForm({ close, saved }: { close: () => void; saved: () => void }) {
  const toast = useToast()
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [personSearch, setPersonSearch] = useState('')
  const [searching, setSearching] = useState(false)
  const [assetSearch, setAssetSearch] = useState('')
  const [people, setPeople] = useState<Person[]>([])
  const [assets, setAssets] = useState<Asset[]>([])
  const [recipientId, setRecipientId] = useState(0)
  const [pickedPerson, setPickedPerson] = useState<Person | null>(null)
  const [newFirstName, setNewFirstName] = useState('')
  const [newLastName, setNewLastName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newType, setNewType] = useState('employee')
  const [recipientMatches, setRecipientMatches] = useState<Person[]>([])
  const [checkingRecipientMatches, setCheckingRecipientMatches] = useState(false)
  const [recipientMatchCheckError, setRecipientMatchCheckError] = useState(false)
  const [selectedAssetId, setSelectedAssetId] = useState<number | null>(null)
  const [selectedAccessoryIds, setSelectedAccessoryIds] = useState<number[]>([])
  const [quantity, setQuantity] = useState('1')
  const [unitLabelIds, setUnitLabelIds] = useState<(number | null)[]>([])
  // null while every unit takes the same accessories.
  const [unitAccessoryIds, setUnitAccessoryIds] = useState<number[][] | null>(null)
  const [issueNotes, setIssueNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (mode !== 'existing' || pickedPerson || personSearch.trim().length < 2) {
      setPeople([])
      setSearching(false)
      return
    }
    let active = true
    setPeople([])
    setSearching(true)
    const timer = setTimeout(() => {
      api<Page<Person>>(`/people/?q=${encodeURIComponent(personSearch.trim())}`)
        .then(data => { if (active) setPeople(data.results) })
        .catch((reason: unknown) => { if (active) setError(String(reason)) })
        .finally(() => { if (active) setSearching(false) })
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [personSearch, mode, pickedPerson])
  useEffect(() => {
    const first = newFirstName.trim()
    const last = newLastName.trim()
    const digits = newPhone.replace(/\D/g, '')
    if (mode !== 'new' || !first || !last || !digits) {
      setRecipientMatches([])
      setCheckingRecipientMatches(false)
      setRecipientMatchCheckError(false)
      return
    }
    let active = true
    setCheckingRecipientMatches(true)
    setRecipientMatchCheckError(false)
    setRecipientMatches([])
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        duplicate_check: '1', first_name: first, last_name: last,
        phone: newPhone.trim(), recipient_type: newType,
      })
      api<Page<Person>>(`/people/?${params.toString()}`)
        .then(result => {
          if (!active) return
          const normalizedFirst = first.toLocaleLowerCase()
          const normalizedLast = last.toLocaleLowerCase()
          setRecipientMatches(result.results.filter(existing => {
            return existing.first_name.trim().toLocaleLowerCase() === normalizedFirst &&
              existing.last_name.trim().toLocaleLowerCase() === normalizedLast &&
              existing.phone.replace(/\D/g, '') === digits &&
              existing.recipient_type === newType
          }))
        })
        .catch(() => { if (active) { setRecipientMatches([]); setRecipientMatchCheckError(true) } })
        .finally(() => { if (active) setCheckingRecipientMatches(false) })
    }, 300)
    return () => { active = false; window.clearTimeout(timer) }
  }, [newFirstName, newLastName, newPhone, newType, mode])
  useEffect(() => { allPages<Asset>('/assets/?status=available').then(setAssets).catch((reason: unknown) => setError(String(reason))) }, [])
  function switchMode(next: 'existing' | 'new') {
    if (next === 'new') {
      setPickedPerson(null)
      setRecipientId(0)
    }
    setError('')
    setMode(next)
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('')
    if (mode === 'existing' && !recipientId) { setError('Find a person or register a new one.'); return }
    if (mode === 'new' && (!newFirstName.trim() || !newLastName.trim() || !newPhone.trim())) { setError('First name, last name, and phone are required for a new person.'); return }
    if (selectedAssetId === null) { setError('Select one available asset.'); return }
    if (!Number.isInteger(count) || count < 1) { setError('Enter how many are being taken.'); return }
    setBusy(true)
    try {
      const units = Array.from({ length: count }, (_, index) => ({ unit_label_id: unitLabelIds[index] ?? null, ...(perUnit ? { accessory_ids: perUnit[index] } : {}) }))
      const who = mode === 'new'
        ? { recipient_data: { first_name: newFirstName.trim(), last_name: newLastName.trim(), phone: newPhone.trim(), recipient_type: newType } }
        : { recipient: recipientId }
      await api('/checkouts/', { method: 'POST', body: JSON.stringify({ ...who, asset_id: selectedAssetId, quantity: count, accessory_ids: selectedAccessoryIds, units, issue_notes: issueNotes }) })
      saved()
    } catch (reason) { const message = errorMessage(reason instanceof Error ? reason.message : reason); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  const unitsSection = useRef<HTMLElement>(null)
  // The quantity sits below the asset list, where it could be missed on a small screen.
  useEffect(() => { unitsSection.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [selectedAssetId])
  const selectedAsset = assets.find(asset => asset.id === selectedAssetId)
  const count = Number(quantity)
  const maximum = selectedAsset?.available ?? 1
  // Keep the form usable while the number is being typed or is too high.
  const shownUnits = Math.max(1, Math.min(Number.isInteger(count) ? count : 1, maximum))
  const labelCount = Math.min(shownUnits, selectedAsset?.labels.filter(label => label.status === 'available').length ?? 0)
  const limits = selectedAsset ? accessoryLimits(selectedAsset) : new Map<number, number>()
  const perUnit = unitAccessoryIds && shownUnits > 1 ? Array.from({ length: shownUnits }, (_, index) => unitAccessoryIds[index] ?? []) : null
  const visibleAssets = assets.filter(asset => asset.id === selectedAssetId || `${asset.name} ${asset.accessory_items.map(item => item.name).join(' ')}`.toLowerCase().includes(assetSearch.toLowerCase()))
  return <div className="overlay" role="presentation" onClick={event => { if (event.target === event.currentTarget) close() }}><div className="dialog checkout-dialog" role="dialog" aria-modal="true" aria-label="Create checkout">
    <div className="dialog-head"><h2>Create checkout</h2><button onClick={close} aria-label="Close">×</button></div>
    {error && <div className="checkout-dialog-error"><Notice>{error}</Notice></div>}
    <form onSubmit={submit} className="checkout-form">
      <div className="dialog-body form-stack">
        <section className="intake-section" aria-label="Recipient selection">
          <h3>Recipient <span className="required-mark">*</span></h3>
            {mode === 'existing' && pickedPerson ? <div className="selected-contact"><div><strong>{fullName(pickedPerson.first_name, pickedPerson.last_name)}</strong><small>{pickedPerson.phone}{pickedPerson.recipient_type ? ` · ${pickedPerson.recipient_type}` : ''}</small></div><button type="button" onClick={() => { setPickedPerson(null); setRecipientId(0) }}><X size={15} /> Change</button></div> : <>
            <div className="choice-tabs" role="tablist" aria-label="Recipient"><button type="button" role="tab" aria-selected={mode === 'existing'} className={mode === 'existing' ? 'selected' : ''} onClick={() => switchMode('existing')}><Search size={16} /> Existing person</button><button type="button" role="tab" aria-selected={mode === 'new'} className={mode === 'new' ? 'selected' : ''} onClick={() => switchMode('new')}><UserPlus size={16} /> New person</button></div>
            {mode === 'existing' ? <div className="form-stack picker-content"><div className="search"><Search size={17} /><input aria-label="Search people" autoComplete="off" placeholder="Search by name or phone…" value={personSearch} onChange={e => setPersonSearch(e.target.value)} />{personSearch && <button type="button" className="search-clear" aria-label="Clear person search" title="Clear search" onClick={() => setPersonSearch('')}><X size={16} /></button>}</div>
              {personSearch.trim().length < 2 && <p className="hint">Type at least 2 characters to search people.</p>}
              {searching && <p className="hint">Searching people…</p>}
              {personSearch.trim().length >= 2 && !searching && people.length > 0 && <ul className="people-results" aria-label="Matching people">{people.map(person => <li key={person.id}><button type="button" onClick={() => { setPickedPerson(person); setRecipientId(person.id); setError('') }}><Check size={16} /><span><strong>{fullName(person.first_name, person.last_name)}</strong><small>{person.phone}{person.recipient_type ? ` · ${person.recipient_type}` : ''}</small></span></button></li>)}</ul>}
              {personSearch.trim().length >= 2 && !searching && people.length === 0 && <div className="no-match"><span>No person matches “{personSearch.trim()}”.</span><button type="button" onClick={() => switchMode('new')}><UserPlus size={15} /> Register person</button></div>}
            </div> : <div className="inline-register"><div className="register-grid"><Field label="First name *"><input required value={newFirstName} onChange={e => setNewFirstName(e.target.value)} /></Field><Field label="Last name *"><input required value={newLastName} onChange={e => setNewLastName(e.target.value)} /></Field><Field label="Phone *"><input required type="tel" value={newPhone} onChange={e => setNewPhone(e.target.value)} /></Field><Field label="Recipient type"><select required value={newType} onChange={e => setNewType(e.target.value)}>{['employee', 'student', 'guest'].map(value => <option key={value} value={value}>{value.charAt(0).toUpperCase() + value.slice(1)}</option>)}</select></Field></div>
              {checkingRecipientMatches && <p className="hint">Checking existing people…</p>}
              {recipientMatchCheckError && <p className="hint">Could not check for existing people. You can still save.</p>}
              {recipientMatches.length > 0 && <section className="duplicate-suggestions" aria-live="polite"><strong>Possible existing people</strong><p>Select a person to use their saved details for this checkout.</p><ul>{recipientMatches.map(existing => <li key={existing.id}><button type="button" className="duplicate-suggestion" onClick={() => { setPickedPerson(existing); setRecipientId(existing.id); setPersonSearch(''); setMode('existing'); setRecipientMatches([]); setError('') }}><span><strong>{fullName(existing.first_name, existing.last_name)}</strong><small>{existing.phone} · {existing.recipient_type}</small></span><small>Exact match</small><b>Use this person</b></button></li>)}</ul></section>}
            </div>}
          </>}
        </section>
        <p className="hint">{selectedAsset ? `Selected: ${assetName(selectedAsset.name)}` : 'Select one available asset for this checkout.'}</p>
        <section className="intake-section" aria-label="Asset selection"><h3>Asset <span className="required-mark">*</span></h3><div className="search"><Search size={17} /><input aria-label="Search available assets" value={assetSearch} onChange={e => setAssetSearch(e.target.value)} placeholder="Search by asset name…" />{assetSearch && <button type="button" className="search-clear" aria-label="Clear asset search" title="Clear search" onClick={() => setAssetSearch('')}><X size={16} /></button>}</div><div className="asset-picker" aria-label="Available assets">{visibleAssets.length ? visibleAssets.map(asset => {
          const isSelected = selectedAssetId === asset.id
          return <div key={asset.id} className="pick-row">
            <label className="pick-main"><input type="radio" name="checkout-asset" required checked={isSelected} onChange={() => { setSelectedAssetId(asset.id); setSelectedAccessoryIds([]); setQuantity('1'); setUnitLabelIds([]); setUnitAccessoryIds(null) }} /><strong>{assetName(asset.name)}</strong><small className="pick-stock">{asset.available} of {asset.quantity} available</small></label>
          </div>
        }) : <p className="empty">No available assets found.</p>}</div></section>
        {selectedAsset && <section ref={unitsSection} className="intake-section" aria-label="Units"><h3>{assetName(selectedAsset.name)}</h3>
          <Field label={`How many? (${maximum} available)`}><input type="number" required min={1} max={maximum} step={1} value={quantity} onChange={event => setQuantity(event.target.value)} /></Field>
          {labelCount > 0 && <div className="register-grid">{Array.from({ length: labelCount }, (_, index) => <UnitLabelSelect key={index} label={shownUnits > 1 ? `Unit ${index + 1}: which one? (optional)` : undefined} labels={selectedAsset.labels} value={unitLabelIds[index] ?? null} takenIds={unitLabelIds.slice(0, labelCount)} onChange={id => setUnitLabelIds(current => Array.from({ length: Math.max(current.length, index + 1) }, (_, position) => position === index ? id : current[position] ?? null))} />)}</div>}
          {!perUnit && <AccessoryChoices legend={shownUnits > 1 ? 'Accessories going with each unit' : 'Accessories going with this asset'} options={selectedAsset.accessory_items} value={selectedAccessoryIds} available={limits} needed={shownUnits} onChange={setSelectedAccessoryIds} />}
          {shownUnits > 1 && selectedAsset.accessory_items.length > 0 && <label className="checkbox-line"><input type="checkbox" checked={Boolean(perUnit)} onChange={event => setUnitAccessoryIds(event.currentTarget.checked ? Array.from({ length: shownUnits }, () => selectedAccessoryIds) : null)} />Choose accessories for each unit separately</label>}
          {perUnit?.map((ids, index) => <AccessoryChoices key={index} legend={`Unit ${index + 1} accessories`} options={selectedAsset.accessory_items} value={ids} available={limitsAfter(limits, perUnit.filter((_, other) => other !== index).map(accessoryIds => ({ accessoryIds })))} onChange={next => setUnitAccessoryIds(perUnit.map((current, position) => position === index ? next : current))} />)}
        </section>}
        <Field label="Notes (optional)"><textarea value={issueNotes} onChange={event => setIssueNotes(event.target.value)} placeholder="Anything the form does not cover" /></Field>
      </div>
      <div className="dialog-footer"><button type="button" onClick={close} disabled={busy}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Creating…' : 'Create checkout'}</button></div>
    </form>
  </div></div>
}

function CheckoutDetail({ id, revision, close, reload }: { id: number; revision: number; close: () => void; reload: () => void }) {
  const toast = useToast()
  const [checkout, setCheckout] = useState<Checkout | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [returning, setReturning] = useState(false)
  const [restoringItemId, setRestoringItemId] = useState<number | null>(null)
  const [receivedAccessoryIds, setReceivedAccessoryIds] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api<Checkout>(`/checkouts/${id}/`).then(setCheckout).catch((reason: unknown) => setError(String(reason)))
  }, [id, revision])
  async function recordAccessoriesReceived(item: CheckoutItem) {
    if (!receivedAccessoryIds.length) return
    setBusy(true); setError('')
    try {
      await api(`/checkout-items/${item.id}/accessories-received/`, { method: 'POST', body: JSON.stringify({ received_accessory_ids: receivedAccessoryIds }) })
      toast('Returned accessories recorded.')
      setRestoringItemId(null)
      setReceivedAccessoryIds([])
      reload()
    } catch (reason) { const message = errorMessage(reason instanceof Error ? reason.message : reason); setError(message); toast(message, 'error') } finally { setBusy(false) }
  }
  const activityEvents = checkout?.events.filter(event => event.kind !== 'checkout_created') ?? []
  return <div className="overlay" role="presentation" onClick={event => { if (event.target === event.currentTarget) close() }}><div className="dialog wide" role="dialog" aria-modal="true" aria-label={`Checkout ${id}`}><div className="dialog-head"><h2>Checkout #{id}</h2><div className="detail-actions"><button onClick={close} aria-label="Close">×</button></div></div>{error && <Notice>{error}</Notice>}{!checkout ? <p>Loading…</p> : <div className="form-stack">
    <div className="detail-grid"><div><span className="label">Recipient</span><strong>{fullName(checkout.recipient_first_name, checkout.recipient_last_name)}</strong><span>{checkout.recipient_phone}</span></div><div><span className="label">Issued</span><strong>{dateTime(checkout.issued_at)}</strong><span>By {checkout.issued_by_name}</span></div>{checkout.issue_notes && <div className="detail-notes"><span className="label">Checkout notes</span><span className="note-text">{checkout.issue_notes}</span></div>}</div>
    <div className="asset-detail-status"><h3>{checkout.quantity > 1 ? `${checkout.quantity} units · ${checkout.units_out} still out` : 'Item'}</h3>{checkout.units_out > 0 && <div className="item-row-actions"><button className="text-button action-edit" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button><button className="text-button action-return" onClick={() => setReturning(true)}><Check size={14} /> Mark returned</button></div>}</div><div className="item-list">{groupBy(checkout.items, item => item.unit_label_name || item.missing_accessories.length ? String(item.id) : JSON.stringify([item.status, item.notes, item.accessory_snapshot])).map(group => { const [item] = group; return <div className="item-row" key={item.id}>
      <div className="item-row-heading"><strong>{quantityName(unitName(assetName(item.asset_name), item.unit_label_name, item.asset_has_labels), group.length)}</strong><Badge value={item.status} /></div>
      {(item.unit_label_name || item.asset_has_labels) && <small>Which one: {item.unit_label_name || 'Not specified'}</small>}
      {item.accessory_snapshot.length > 0 && <fieldset className="accessory-display"><legend>Accessories issued</legend><div className="accessory-display-options">{item.accessory_snapshot.map(accessory => { const missing = item.missing_accessories.some(entry => entry.id === accessory.id); return <span className={`accessory-display-item ${missing ? 'is-missing' : ''}`} key={accessory.id}><span>{accessory.name}</span><small>{missing ? 'Missing' : 'Included'}</small></span> })}</div></fieldset>}
      {item.missing_accessories.length > 0 && <div className="missing-accessories-alert"><strong>{item.missing_accessories.length} missing {item.missing_accessories.length === 1 ? 'accessory' : 'accessories'} · not received yet</strong></div>}
      {item.notes && <small className="note-text">Return notes: {item.notes}</small>}
      {item.missing_accessories.length > 0 && <div className="item-row-actions"><button className="text-button action-accessories" onClick={() => { setRestoringItemId(restoringItemId === item.id ? null : item.id); setReceivedAccessoryIds([]) }}>{restoringItemId === item.id ? 'Hide accessory update' : 'Record accessories received'}</button></div>}
      {restoringItemId === item.id && <fieldset className="accessory-field recovery-accessory-field"><legend>Accessories received now</legend><div className="accessory-options">{item.missing_accessories.map(accessory => <label className="checkbox-line" key={accessory.id}><input type="checkbox" checked={receivedAccessoryIds.includes(accessory.id)} onChange={event => { const checked = event.currentTarget.checked; setReceivedAccessoryIds(current => checked ? [...current, accessory.id] : current.filter(id => id !== accessory.id)) }} />{accessory.name}</label>)}</div><p className="hint">Tick each missing accessory that has now been returned.</p><div className="form-actions"><button type="button" disabled={busy} onClick={() => { setRestoringItemId(null); setReceivedAccessoryIds([]) }}>Cancel</button><button className="primary action-accessories-submit" disabled={busy || !receivedAccessoryIds.length} onClick={() => recordAccessoriesReceived(item)}>Save received accessories</button></div></fieldset>}
    </div> })}</div>
    {activityEvents.length > 0 && <><h3>Activity</h3><div className="event-list">{groupBy(activityEvents, event => `${eventLabel(event)}|${event.actor_name}|${dateTime(event.created_at)}`).map(group => { const [event] = group; return <div key={event.id}><strong>{quantityName(eventLabel(event), group.length)}</strong><span>{event.actor_name} · {dateTime(event.created_at)}</span></div> })}</div></>}
  </div>}</div>
    {editing && <CheckoutEditForm checkoutId={id} close={() => setEditing(false)} saved={() => { setEditing(false); toast('Checkout updated.'); reload() }} />}
    {returning && <ReturnDialog checkoutId={id} close={() => setReturning(false)} saved={message => { setReturning(false); toast(message); reload() }} />}
  </div>
}

type Outcome = 'returned' | 'returned_damaged' | 'lost'
interface UnitReturn { included: boolean; outcome: Outcome; labelId: number | null; receivedIds: number[]; notes: string }

function OutcomeSelect({ value, onChange }: { value: Outcome; onChange: (outcome: Outcome) => void }) {
  return <Field label="Return status"><select value={value} onChange={event => onChange(event.target.value as Outcome)}><option value="returned">Returned</option><option value="returned_damaged">Returned damaged</option><option value="lost">Lost</option></select></Field>
}

function OutcomeHint({ outcome }: { outcome: Outcome }) {
  if (outcome === 'returned') return null
  return <p className="hint">Stays unavailable until you mark it {outcome === 'lost' ? 'found' : 'repaired'} or write it off under Assets.</p>
}

/** Record how the units still out came back, all together or only some of them. */
function ReturnDialog({ checkoutId, close, saved }: { checkoutId: number; close: () => void; saved: (message: string) => void }) {
  const { data, error: loadError } = useCheckoutWithAsset(checkoutId)
  const [changes, setChanges] = useState<Record<number, Partial<UnitReturn>>>({})
  const [bulk, setBulk] = useState<{ count: string | null; outcome: Outcome; notes: string }>({ count: null, outcome: 'returned', notes: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const items = data?.checkout.items.filter(item => item.status === 'checked_out') ?? []
  const byNumber = data !== null && items.length > 1 && interchangeable(items, data.asset)
  const bulkCount = Number(bulk.count ?? items.length)
  const units = items.map((item, index) => ({
    item,
    // Everything starts as returned in full, so returning it all takes one click.
    state: { included: true, outcome: 'returned', labelId: item.unit_label, receivedIds: item.accessory_snapshot.map(accessory => accessory.id), notes: '', ...changes[item.id], ...(byNumber ? { included: index < bulkCount, outcome: bulk.outcome, notes: bulk.notes } : {}) } as UnitReturn,
  }))
  const chosen = units.filter(unit => unit.state.included)
  const several = units.length > 1
  const change = (id: number, next: Partial<UnitReturn>) => setChanges(current => ({ ...current, [id]: { ...current[id], ...next } }))
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await api(`/checkouts/${checkoutId}/resolve/`, { method: 'POST', body: JSON.stringify({ units: chosen.map(({ item, state }) => ({
        item_id: item.id, outcome: state.outcome, notes: state.notes, unit_label_id: state.labelId,
        missing_accessory_ids: state.outcome === 'lost' ? [] : item.accessory_snapshot.map(accessory => accessory.id).filter(id => !state.receivedIds.includes(id)),
      })) }) })
      const remaining = units.length - chosen.length
      saved(`${several ? `${chosen.length} of ${units.length} units recorded.` : 'Return recorded.'}${remaining ? ` ${remaining} still out.` : ''}`)
    } catch (reason) { setError(errorMessage(reason instanceof Error ? reason.message : reason)) } finally { setBusy(false) }
  }
  return <div className="overlay" role="presentation" onClick={event => { if (event.target === event.currentTarget && !busy) close() }}><div className="dialog" role="dialog" aria-modal="true" aria-label="Mark returned"><div className="dialog-head"><h2>Mark returned</h2><button type="button" disabled={busy} onClick={close} aria-label="Close">×</button></div><form className="form-stack" onSubmit={submit}>
    {(error || loadError) && <Notice>{error || loadError}</Notice>}
    {!data ? !loadError && <p>Loading…</p> : !units.length ? <p className="hint">Every unit of this checkout is already recorded.</p> : <>
      {byNumber ? <>
        <p><strong>{assetName(items[0].asset_name)}</strong>: {items.length} still out.</p>
        <div className="register-grid"><Field label="How many?"><input type="number" required min={1} max={items.length} step={1} value={bulk.count ?? items.length} onChange={event => setBulk({ ...bulk, count: event.target.value })} /></Field>
        <OutcomeSelect value={bulk.outcome} onChange={outcome => setBulk({ ...bulk, outcome })} /></div>
        <p className="hint">If only some were damaged or lost, record those first, then the rest.</p>
        <OutcomeHint outcome={bulk.outcome} />
        <Field label="Return notes (optional)"><textarea value={bulk.notes} onChange={event => setBulk({ ...bulk, notes: event.target.value })} /></Field>
      </> : <>
      {several && <p className="hint">{units.length} units are still out. Untick any that did not come back yet.</p>}
      {units.map(({ item, state }, index) => <fieldset className="unit-card" key={item.id}>
        <legend>{several ? <label className="checkbox-line"><input type="checkbox" checked={state.included} onChange={event => change(item.id, { included: event.currentTarget.checked })} />Unit {index + 1}: {unitsSummary([item], 1)}</label> : unitsSummary([item], 1)}</legend>
        {state.included && <>
          <div className="register-grid"><OutcomeSelect value={state.outcome} onChange={outcome => change(item.id, { outcome })} />
          <UnitLabelSelect labels={data.asset.labels} value={state.labelId} keepIds={[item.unit_label]} takenIds={chosen.map(unit => unit.state.labelId)} onChange={labelId => change(item.id, { labelId })} /></div>
          <OutcomeHint outcome={state.outcome} />
          {state.outcome !== 'lost' && item.accessory_snapshot.length > 0 && <><AccessoryChoices legend="Accessories received" options={item.accessory_snapshot} value={state.receivedIds} available={new Map()} onChange={receivedIds => change(item.id, { receivedIds })} /><p className="hint">Untick any accessory that did not come back. It stays recorded on this checkout until it is received.</p></>}
          <Field label="Return notes (optional)"><textarea value={state.notes} onChange={event => change(item.id, { notes: event.target.value })} /></Field>
        </>}
      </fieldset>)}
      </>}
      <div className="form-actions"><button type="button" disabled={busy} onClick={close}>Cancel</button><button className="primary action-return-submit" disabled={busy || !chosen.length}>{busy ? 'Saving…' : !several ? 'Confirm return' : chosen.length === units.length ? `Return all ${units.length} units` : `Return ${chosen.length} of ${units.length} units`}</button></div>
    </>}
  </form></div></div>
}

/** Load the checkout and assets, then show the edit form. */
function CheckoutEditForm({ checkoutId, close, saved }: { checkoutId: number; close: () => void; saved: () => void }) {
  const { data, error: loadError } = useCheckoutWithAsset(checkoutId)
  const [busy, setBusy] = useState(false)
  return <div className="overlay" role="presentation" onClick={event => { if (event.target === event.currentTarget && !busy) close() }}><div className="dialog edit-checkout-dialog" role="dialog" aria-modal="true" aria-label="Edit checkout"><div className="dialog-head"><h2>Edit checkout</h2><button type="button" onClick={close} disabled={busy} aria-label="Close">×</button></div>
    {loadError && <Notice>{loadError}</Notice>}
    {data ? <CheckoutEditFields checkout={data.checkout} currentAsset={data.asset} busy={busy} setBusy={setBusy} close={close} saved={saved} /> : !loadError && <p>Loading…</p>}
  </div></div>
}

interface UnitDraft { key: number; itemId?: number; labelId: number | null; accessoryIds: number[] }

/** Edit the asset, notes, and units still out; units can be added or removed to correct the quantity. */
function CheckoutEditFields({ checkout, currentAsset, busy, setBusy, close, saved }: { checkout: Checkout; currentAsset: Asset; busy: boolean; setBusy: (busy: boolean) => void; close: () => void; saved: () => void }) {
  const openItems = checkout.items.filter(item => item.status === 'checked_out')
  const originalUnits = openItems.map((item): UnitDraft => ({ key: item.id, itemId: item.id, labelId: item.unit_label, accessoryIds: item.accessory_snapshot.map(accessory => accessory.id) }))
  const [assets, setAssets] = useState<Asset[]>([])
  const [assetId, setAssetId] = useState(currentAsset.id)
  const [units, setUnits] = useState(originalUnits)
  const [issueNotes, setIssueNotes] = useState(checkout.issue_notes)
  const [error, setError] = useState('')
  const nextKey = useRef(-1)
  useEffect(() => {
    allPages<Asset>('/assets/?status=available').then(setAssets).catch((reason: unknown) => setError(errorMessage(reason instanceof Error ? reason.message : reason)))
  }, [])
  const resolved = checkout.quantity - openItems.length
  const selectable = [currentAsset, ...assets.filter(asset => asset.id !== currentAsset.id && asset.available >= openItems.length)]
  const asset = selectable.find(option => option.id === assetId) ?? currentAsset
  const moved = asset.id !== currentAsset.id
  const maximum = asset.available + (moved ? 0 : openItems.length)
  // What these units already hold is theirs to keep or pass on to each other.
  const limits = new Map(asset.accessory_limits.map(entry => [entry.id, entry.remaining + (moved ? 0 : openItems.filter(item => item.accessory_snapshot.some(accessory => accessory.id === entry.id)).length)]))
  const byNumber = !asset.accessory_items.length && interchangeable(moved ? [] : openItems, asset)
  const [amount, setAmount] = useState(String(openItems.length))
  /** Match the units to the typed number, keeping the ones already issued. */
  function changeAmount(value: string) {
    setAmount(value)
    const count = Number(value)
    if (!Number.isInteger(count) || count < 1 || count > maximum) return
    setUnits(current => Array.from({ length: count }, (_, index) => current[index] ?? originalUnits[index] ?? { key: nextKey.current--, labelId: null, accessoryIds: [] }))
  }
  const change = (key: number, next: Partial<UnitDraft>) => setUnits(current => current.map(unit => unit.key === key ? { ...unit, ...next } : unit))
  function chooseAsset(id: number) {
    setAssetId(id)
    // Any change to the number of units is dropped with the old asset's details.
    setAmount(String(openItems.length))
    setUnits(id === currentAsset.id ? originalUnits : originalUnits.map(unit => ({ ...unit, labelId: null, accessoryIds: [] })))
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setBusy(true)
    try {
      await api(`/checkouts/${checkout.id}/`, { method: 'PATCH', body: JSON.stringify({
        ...(moved ? { asset_id: asset.id } : {}),
        issue_notes: issueNotes,
        units: units.map(unit => ({ ...(unit.itemId ? { item_id: unit.itemId } : {}), unit_label_id: unit.labelId, accessory_ids: unit.accessoryIds })),
        remove_item_ids: openItems.map(item => item.id).filter(id => !units.some(unit => unit.itemId === id)),
      }) })
      saved()
    } catch (reason) { setError(errorMessage(reason instanceof Error ? reason.message : reason)) } finally { setBusy(false) }
  }
  return <form className="form-stack" onSubmit={submit}>
    {error && <Notice>{error}</Notice>}
    <Field label="Asset"><select value={asset.id} disabled={resolved > 0} onChange={event => chooseAsset(Number(event.target.value))}>{selectable.map(option => <option key={option.id} value={option.id}>{assetName(option.name)}{option.id === currentAsset.id ? ' (current)' : ''}</option>)}</select></Field>
    {resolved > 0 && <p className="hint">{resolved} of {checkout.quantity} units {resolved === 1 ? 'is' : 'are'} already recorded as returned or lost, so the asset cannot change.</p>}
    {byNumber ? <Field label={`How many are out? (up to ${maximum})`}><input type="number" required min={1} max={maximum} step={1} value={amount} onChange={event => changeAmount(event.target.value)} /></Field> : units.map((unit, index) => {
      const issued = moved ? [] : openItems.find(item => item.id === unit.itemId)?.accessory_snapshot ?? []
      const options = [...asset.accessory_items, ...issued.filter(entry => !asset.accessory_items.some(option => option.id === entry.id))]
      return <fieldset className="unit-card" key={unit.key}><legend>Unit {index + 1}{!unit.itemId && ' (new)'}</legend>
        <UnitLabelSelect labels={asset.labels} value={unit.labelId} keepIds={moved ? [] : openItems.map(item => item.unit_label)} takenIds={units.map(other => other.labelId)} onChange={labelId => change(unit.key, { labelId })} />
        {options.length ? <AccessoryChoices legend="Accessories issued" options={options} value={unit.accessoryIds} available={limitsAfter(limits, units.filter(other => other.key !== unit.key))} onChange={accessoryIds => change(unit.key, { accessoryIds })} /> : <p className="hint">No accessories are assigned to this asset.</p>}
        {units.length + resolved > 1 && <button type="button" className="text-button destructive label-add" onClick={() => setUnits(current => current.filter(other => other.key !== unit.key))}><Trash2 size={14} /> Remove unit</button>}
      </fieldset>
    })}
    {!byNumber && <button type="button" className="text-button label-add" disabled={units.length >= maximum} onClick={() => { const key = nextKey.current--; setUnits(current => [...current, { key, labelId: null, accessoryIds: [] }]) }}><Plus size={14} /> Add another unit ({Math.max(0, maximum - units.length)} available)</button>}
    <Field label="Notes (optional)"><textarea value={issueNotes} onChange={event => setIssueNotes(event.target.value)} /></Field>
    <p className="hint">{byNumber ? 'Lower the number only for units that were never taken.' : 'Remove a unit only if it was never taken.'} If it came back, use Mark returned.</p>
    <div className="form-actions"><button type="button" disabled={busy} onClick={close}>Cancel</button><button className="primary action-edit-submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div>
  </form>
}

function PasswordDialog({ close }: { close: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('')
    try { await api('/auth/password/', { method: 'POST', body: JSON.stringify({ current_password: current, new_password: next }) }); setDone(true) }
    catch (reason) { setError(String(reason)) }
  }
  return <div className="overlay" onClick={event => { if (event.target === event.currentTarget) close() }}><div className="dialog" role="dialog" aria-modal="true" aria-label="Change password"><div className="dialog-head"><h2>Change password</h2><button onClick={close} aria-label="Close">×</button></div>{done ? <><Notice tone="success">Password updated.</Notice><button onClick={close}>Close</button></> : <form onSubmit={submit} className="form-stack">{error && <Notice>{error}</Notice>}<Field label="Current password"><input type="password" required value={current} onChange={e => setCurrent(e.target.value)} /></Field><Field label="New password"><input type="password" required minLength={8} value={next} onChange={e => setNext(e.target.value)} /></Field><div className="form-actions"><button type="button" onClick={close}>Cancel</button><button className="primary">Update password</button></div></form>}</div></div>
}

function SignIn({ signedIn }: { signedIn: (user: User) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try { signedIn(await login(email, password)) }
    catch (reason) { setError(String(reason)) } finally { setBusy(false) }
  }
  return <div className="sign-in-page"><div className="sign-in-stack"><div className="sign-in-brand"><strong>IT STORE</strong><i /></div><form className="sign-in-card" onSubmit={submit}><h2>Sign in</h2>{error && <Notice>{error}</Notice>}<Field label="Email *"><input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></Field><Field label="Password *"><input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></Field><button className="primary full" disabled={busy}><LogOut size={16} className="login-icon" />{busy ? 'Signing in…' : 'Sign in'}</button></form></div></div>
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(hasSession())
  const [section, setSection] = useState<Section>('checkouts')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [revision, setRevision] = useState(0)
  const [changingPassword, setChangingPassword] = useState(false)
  useEffect(() => {
    if (!hasSession()) return
    api<User>('/auth/me/').then(setUser).catch(() => setUser(null)).finally(() => setLoading(false))
  }, [])
  useEffect(() => {
    const expired = () => setUser(null)
    window.addEventListener('itstore:session-expired', expired)
    return () => window.removeEventListener('itstore:session-expired', expired)
  }, [])
  useEffect(() => {
    if (!sidebarOpen) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSidebarOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [sidebarOpen])
  const reload = () => setRevision(value => value + 1)
  async function signOut() { try { await logout() } finally { setUser(null) } }
  if (loading) return <div className="loading-screen">Loading IT Store…</div>
  if (!user) return <SignIn signedIn={nextUser => { setSection('checkouts'); setUser(nextUser) }} />
  return <ToastProvider><div className="app-shell"><div className="mobile-topbar"><button type="button" className="mobile-menu-toggle" onClick={() => setSidebarOpen(true)} aria-label="Open navigation" aria-expanded={sidebarOpen}><Menu size={22} /></button><strong>IT STORE</strong><span>{section[0].toUpperCase() + section.slice(1)}</span></div>{sidebarOpen && <button type="button" className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" />}<aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}><div className="sidebar-brand"><img src={logo} alt="IT Store" /><div><strong>IT<br />STORE</strong></div><button type="button" className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close navigation"><X size={21} /></button></div><nav aria-label="Main navigation"><button className={`main-nav-link ${section === 'checkouts' ? 'active' : ''}`} onClick={() => { setSection('checkouts'); setSidebarOpen(false) }}><ClipboardList size={18} />Checkouts</button><div className="nav-separator" /><div className="nav-caption">Ref Data</div><button className={section === 'assets' ? 'active' : ''} onClick={() => { setSection('assets'); setSidebarOpen(false) }}><Boxes size={18} />Assets</button><div className="nav-submenu"><button className={section === 'accessories' ? 'active' : ''} onClick={() => { setSection('accessories'); setSidebarOpen(false) }}><Cable size={17} />Accessories</button></div><button className={section === 'people' ? 'active' : ''} onClick={() => { setSection('people'); setSidebarOpen(false) }}><Users size={18} />People</button></nav><div className="sidebar-profile"><div className="profile-initials">{user.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</div><div className="profile-details"><strong>{user.name}</strong><small>{user.email}</small></div><button className="profile-settings" onClick={() => { setChangingPassword(true); setSidebarOpen(false) }} title="Change password" aria-label="Change password"><Settings size={17} /></button><span className="profile-role">Superadmin</span><button className="profile-signout" onClick={signOut} title="Sign out"><LogOut size={14} /> Sign out</button></div></aside><div className="workspace"><main>{section === 'assets' && <Assets revision={revision} reload={reload} />}{section === 'accessories' && <Accessories saved={reload} />}{section === 'people' && <People revision={revision} reload={reload} />}{section === 'checkouts' && <Checkouts revision={revision} reload={reload} />}</main></div>{changingPassword && <PasswordDialog close={() => setChangingPassword(false)} />}</div></ToastProvider>
}
