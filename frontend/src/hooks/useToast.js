import { useState, useCallback } from 'react'

let _setToasts = null

export function useToastProvider() {
  const [toasts, setToasts] = useState([])
  _setToasts = setToasts
  return toasts
}

export function toast(message, type = 'info', duration = 3000) {
  if (!_setToasts) return
  const id = Date.now()
  _setToasts(prev => [...prev, { id, message, type }])
  setTimeout(() => _setToasts(prev => prev.filter(t => t.id !== id)), duration)
}

export function useToast() {
  return { toast }
}
