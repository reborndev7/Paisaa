import { useState, useEffect, useCallback } from 'react'
import { get, put } from '../api/client.js'

const DEFAULT_BANKS = [
  { id: 'hdfc', name: 'HDFC', role: 'primary' },
  { id: 'sbi',  name: 'SBI',  role: 'secondary' },
]

const DEFAULT_CREDIT_GROUPS = [
  { key: 'scapia',  label: 'Scapia',  pattern: 'scapia' },
  { key: 'jupiter', label: 'Jupiter', pattern: 'jupiter' },
  { key: 'hdfc',    label: 'HDFC CC', pattern: 'credit|rupay' },
]

const DEFAULT_SETTINGS = {
  banks: DEFAULT_BANKS,
  credit_groups: DEFAULT_CREDIT_GROUPS,
}

/** Derive display name of the primary-role bank (used for column headers). */
export function getPrimaryBank(settings) {
  return settings.banks?.find(b => b.role === 'primary')?.name || 'Primary'
}

/** Derive display name of the secondary-role bank. */
export function getSecondaryBank(settings) {
  return settings.banks?.find(b => b.role === 'secondary')?.name || 'Secondary'
}

export function useUserSettings() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    setLoading(true)
    get('/settings')
      .then(data => {
        const merged = { ...DEFAULT_SETTINGS }
        if (Array.isArray(data.banks) && data.banks.length > 0) merged.banks = data.banks
        if (Array.isArray(data.credit_groups)) merged.credit_groups = data.credit_groups
        setSettings(merged)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [load])

  const save = useCallback(async (patch) => {
    await put('/settings', patch)
    setSettings(s => ({ ...s, ...patch }))
  }, [])

  return { settings, loading, save, reload: load }
}
