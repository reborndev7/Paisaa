import { useState, useEffect, useRef, useCallback } from 'react'
import { Icon3D } from '../Icon3D.jsx'
import { createPortal } from 'react-dom'
import { get, post, patch, del } from '../../api/client.js'
import { Card, CardTitle, Btn, PInput } from '../ui.jsx'
import { refreshVocabulary } from '../../hooks/useVocabulary.js'

const ALL_EMOJIS = [
  // Food & Dining
  '🍔', '🍕', '🍱', '☕', '🍷', '🧃', '🍜', '🥗', '🍣', '🧁', '🚬',
  // Groceries & Home
  '🛒', '🏠', '🧹', '🔑', '🪴', '💡', '🚪', '🪥', '🧺', '🛋️',
  // Transport
  '🚗', '🏍️', '🚌', '✈️', '🚂', '⛽', '🛵', '🚕', '🚢', '🚍',
  // Shopping & Fashion
  '🛍️', '👗', '👟', '💍', '⌚', '🕶️', '👜', '🧣', '💄', '🎩',
  // Health & Wellness
  '💊', '🏥', '🧘', '🏋️', '🩺', '🧬', '🩹', '🏃', '🛁', '🌡️',
  // Entertainment & Leisure
  '🎬', '🎮', '🎵', '🎭', '🎨', '🏖️', '🎯', '🎲', '📺', '🎤',
  // Family & Social
  '👨\u200d👩\u200d👧', '❤️', '🤝', '🎁', '🐾', '👶', '🥂', '💐', '🎂', '💑',
  // Education & Work
  '📚', '🎓', '📝', '🖥️', '📱', '🔧', '🛠️', '📷', '📐', '🖨️',
  // Finance & Bills
  '💳', '🏦', '📈', '💸', '🪙', '💎', '📊', '🏧', '📬', '💵',
  // Misc & Others
  '📦', '🌿', '🌱', '♻️', '🧱', '🏆', '🏅', '🌐', '💫', '📲',
  '🏗️', '🍿', '🧾', '🧳', '🔁', '↩️', '👛', '🍽️', '🧴', '🐶',
]
const EXPENSE_EMOJIS = ALL_EMOJIS
const INCOME_EMOJIS  = ALL_EMOJIS

// ── Portal emoji picker — renders at document root to avoid any overflow clipping ──
function EmojiPicker({ emojis, value, anchorRef, onChange, onClose }) {
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const pickerRef = useRef(null)

  useEffect(() => {
    if (anchorRef.current) {
      const r = anchorRef.current.getBoundingClientRect()
      setPos({ top: r.bottom + window.scrollY + 4, left: r.left + window.scrollX })
    }
    const onDown = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target) &&
          anchorRef.current && !anchorRef.current.contains(e.target)) {
        onClose()
      }
    }
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [anchorRef, onClose])

  return createPortal(
    <div ref={pickerRef} style={{
      position: 'absolute', zIndex: 99999,
      top: pos.top, left: pos.left,
      background: 'var(--surface)', border: '1px solid var(--border)',
      borderRadius: 14, padding: 10, boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
      display: 'flex', flexWrap: 'wrap', gap: 4, width: 240, maxHeight: 220, overflowY: 'auto',
    }}>
      {emojis.map(e => (
        <button key={e} type="button" onClick={() => { onChange(e); onClose() }}
          style={{
            width: 36, height: 36, borderRadius: 8,
            border: e === value ? '2px solid var(--accent)' : '1px solid transparent',
            background: e === value ? 'var(--accent-light)' : 'transparent',
            cursor: 'pointer', fontSize: 20, display: 'grid', placeItems: 'center',
            transition: 'background 0.1s',
          }}>
          <Icon3D emoji={e} size={26} />
        </button>
      ))}
    </div>,
    document.body
  )
}

// ── Pencil SVG icon ──
function PencilIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  )
}

function CategoryRow({ item, emojis, onSave, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState(item.label)
  const [emoji, setEmoji] = useState(item.emoji)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const emojiAnchor = useRef(null)

  const cancel = () => {
    setLabel(item.label)
    setEmoji(item.emoji)
    setEditing(false)
    setPickerOpen(false)
  }

  const save = async () => {
    if (!label.trim()) return
    setSaving(true)
    await patch(`/settings/categories/${item.id}`, { label: label.trim(), emoji })
    setSaving(false)
    setEditing(false)
    setPickerOpen(false)
    refreshVocabulary()
    onSave()
  }

  const closePickerCb = useCallback(() => setPickerOpen(false), [])

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8,
      background: editing ? 'var(--surface)' : 'var(--surface-2)',
      borderRadius: 12, padding: '8px 12px',
      border: `1px solid ${editing ? 'var(--accent)' : 'var(--border)'}`,
      transition: 'border-color 0.15s, background 0.15s',
    }}>
      {/* Emoji button — only clickable when editing */}
      <button ref={emojiAnchor} type="button"
        onClick={() => { if (editing) setPickerOpen(p => !p) }}
        style={{
          width: 36, height: 36, borderRadius: 8,
          border: `1px solid ${pickerOpen ? 'var(--accent)' : 'var(--border)'}`,
          background: 'var(--surface)', flexShrink: 0,
          cursor: editing ? 'pointer' : 'default',
          fontSize: 20, display: 'grid', placeItems: 'center',
        }}>
        <Icon3D emoji={emoji} size={24} />
      </button>
      {pickerOpen && (
        <EmojiPicker emojis={emojis} value={emoji} anchorRef={emojiAnchor}
          onChange={setEmoji} onClose={closePickerCb} />
      )}

      {/* Label */}
      {editing ? (
        <PInput value={label} onChange={e => setLabel(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') cancel() }}
          style={{ flex: 1, fontSize: 13 }} autoFocus />
      ) : (
        <span style={{ flex: 1, fontSize: 13, fontWeight: 500, color: 'var(--text)' }}>
          {label}
        </span>
      )}

      {/* Edit / Save / Cancel */}
      {editing ? (
        <>
          <Btn onClick={save} disabled={saving} style={{ padding: '4px 12px', fontSize: 12, flexShrink: 0 }}>
            {saving ? '…' : 'Save'}
          </Btn>
          <button type="button" onClick={cancel}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-3)', fontSize: 15, padding: '0 2px', flexShrink: 0 }}>
            ✕
          </button>
        </>
      ) : (
        <>
          <button type="button" onClick={() => setEditing(true)}
            title="Edit"
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-2)', padding: '0 4px', flexShrink: 0, display: 'grid', placeItems: 'center' }}>
            <PencilIcon />
          </button>
          <button type="button" onClick={onDelete}
            title="Delete"
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-3)', fontSize: 15, lineHeight: 1, padding: '0 2px', flexShrink: 0 }}>
            ✕
          </button>
        </>
      )}
    </div>
  )
}

export function CategoryManager() {
  const [items, setItems] = useState([])
  const [tab, setTab] = useState('expense')
  const [newLabel, setNewLabel] = useState('')
  const [newEmoji, setNewEmoji] = useState(EXPENSE_EMOJIS[0])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const pickerRef = useRef(null)

  const load = () => get('/settings/categories').then(setItems).catch(() => {})
  useEffect(() => { load() }, [])

  const emojis = tab === 'expense' ? EXPENSE_EMOJIS : INCOME_EMOJIS
  const filtered = items.filter(i => i.type === tab)

  const addCategory = async () => {
    if (!newLabel.trim()) return
    setAdding(true)
    await post('/settings/categories', { type: tab, label: newLabel.trim(), emoji: newEmoji })
    setNewLabel('')
    setNewEmoji(emojis[0])
    setAdding(false)
    load()
    refreshVocabulary()
  }

  const deleteCategory = async (id) => {
    await del(`/settings/categories/${id}`)
    load()
    refreshVocabulary()
  }

  const closePickerCb = useCallback(() => setPickerOpen(false), [])

  return (
    <Card>
      <CardTitle>Categories</CardTitle>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 16, background: 'var(--surface-2)', borderRadius: 10, padding: 3, width: 'fit-content' }}>
        {['expense', 'income'].map(t => (
          <button key={t} type="button" onClick={() => setTab(t)}
            style={{
              padding: '5px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
              background: tab === t ? 'var(--surface)' : 'transparent',
              color: tab === t ? 'var(--text)' : 'var(--text-2)',
              boxShadow: tab === t ? 'var(--shadow-xs)' : 'none',
              transition: 'all 0.15s',
            }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icon3D emoji={t === 'expense' ? '💸' : '💰'} size={20} />{t === 'expense' ? 'Expense' : 'Income'}</span>
          </button>
        ))}
      </div>

      {/* List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
        {filtered.length === 0 && (
          <div style={{ fontSize: 13, color: 'var(--text-2)', padding: '8px 0' }}>No categories yet. Add one below.</div>
        )}
        {filtered.map(item => (
          <CategoryRow key={item.id} item={item} emojis={emojis}
            onSave={load} onDelete={() => deleteCategory(item.id)} />
        ))}
      </div>

      {/* Add row */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button ref={pickerRef} type="button" onClick={() => setPickerOpen(p => !p)}
          style={{
            width: 36, height: 36, borderRadius: 8,
            border: `1px solid ${pickerOpen ? 'var(--accent)' : 'var(--border)'}`,
            background: 'var(--surface)', cursor: 'pointer', fontSize: 20,
            display: 'grid', placeItems: 'center', flexShrink: 0,
          }}>
          <Icon3D emoji={newEmoji} size={24} />
        </button>
        {pickerOpen && (
          <EmojiPicker emojis={emojis} value={newEmoji} anchorRef={pickerRef}
            onChange={setNewEmoji} onClose={closePickerCb} />
        )}
        <PInput
          value={newLabel}
          onChange={e => setNewLabel(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && addCategory()}
          placeholder={`New ${tab} category…`}
          style={{ flex: 1, fontSize: 13 }}
        />
        <Btn onClick={addCategory} disabled={adding || !newLabel.trim()} style={{ flexShrink: 0 }}>
          {adding ? '…' : '+ Add'}
        </Btn>
      </div>
    </Card>
  )
}
