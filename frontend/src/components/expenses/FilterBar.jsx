import { useVocabulary } from '../../hooks/useVocabulary.js'
import { fmtMonthKey } from '../../utils/formatters.js'
import { PInput, PSelect, Btn } from '../ui.jsx'
import { Icon } from '../icons.jsx'

export function FilterBar({ months = [], filters, onChange, onAdd }) {
  const { categories, paymentModes } = useVocabulary()
  return (
    <div style={{
      display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
      background: 'rgba(255,255,255,0.7)',
      backdropFilter: 'saturate(180%) blur(14px)',
      WebkitBackdropFilter: 'saturate(180%) blur(14px)',
      border: '1px solid var(--border)',
      borderRadius: 18,
      padding: 12,
      boxShadow: 'var(--shadow-xs)',
    }}>
      {/* Search */}
      <div style={{ flex: '2 1 220px', position: 'relative', minWidth: 0 }}>
        <span style={{
          position: 'absolute', left: 12, top: '50%',
          transform: 'translateY(-50%)', pointerEvents: 'none',
          color: 'var(--text-2)', display: 'inline-flex',
        }}>
          <Icon.search size={15} strokeWidth={2} />
        </span>
        <PInput
          value={filters.q ?? ''}
          onChange={e => onChange({ ...filters, q: e.target.value || undefined })}
          placeholder="Search descriptions, merchants…"
          style={{ paddingLeft: 36 }} />
      </div>

      <PSelect value={filters.month ?? ''} onChange={e => onChange({ ...filters, month: e.target.value || undefined })}
        style={{ flex: '1 1 150px' }}
        options={[{ value: '', label: 'All months' }, ...months.map(m => ({ value: m, label: fmtMonthKey(m) }))]} />

      <PSelect value={filters.category ?? ''} onChange={e => onChange({ ...filters, category: e.target.value || undefined })}
        style={{ flex: '1 1 150px' }}
        options={[{ value: '', label: 'All categories' }, ...categories.map(c => ({ value: c, label: c }))]} />

      <PSelect value={filters.mode ?? ''} onChange={e => onChange({ ...filters, mode: e.target.value || undefined })}
        style={{ flex: '1 1 130px' }}
        options={[{ value: '', label: 'All modes' }, ...paymentModes.map(m => ({ value: m, label: m }))]} />

      <Btn onClick={onAdd}><Icon.plus size={14} strokeWidth={2.4} /> Add expense</Btn>
    </div>
  )
}
