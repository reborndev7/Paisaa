import { useState, useRef, useCallback } from 'react'
import { post } from '../api/client.js'

const BFF = import.meta.env.VITE_BFF_URL ?? ''

export function useAI(monthKey) {
  const [report, setReport]     = useState(null)
  const [loading, setLoading]   = useState(false)
  const [messages, setMessages] = useState([])
  const [streaming, setStreaming] = useState(false)
  const sessionId = useRef(crypto.randomUUID())

  const fetchReport = useCallback(async (force = false) => {
    setLoading(true)
    try {
      const data = await post('/ai/monthly-report', { month_key: monthKey, ...(force ? { force: true } : {}) })
      setReport(data.content)
    } catch (e) {
      setReport('AI insights unavailable — ensure Ollama is running.')
    } finally {
      setLoading(false)
    }
  }, [monthKey])

  const sendMessage = useCallback(async (message) => {
    setMessages(prev => [...prev, { role: 'user', content: message }])
    setStreaming(true)
    let assistant = ''
    setMessages(prev => [...prev, { role: 'assistant', content: '' }])

    try {
      const resp = await fetch(`${BFF}/api/ai/chat`, {
        method:      'POST',
        headers:     { 'Content-Type': 'application/json' },
        credentials: 'include',
        body:        JSON.stringify({ message, session_id: sessionId.current, month_key: monthKey }),
      })
      const reader  = resp.body.getReader()
      const decoder = new TextDecoder()

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const lines = decoder.decode(value).split('\n')
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const payload = line.slice(6).trim()
          if (payload === '[DONE]') break
          try {
            const { content } = JSON.parse(payload)
            assistant += content
            setMessages(prev => {
              const updated = [...prev]
              updated[updated.length - 1] = { role: 'assistant', content: assistant }
              return updated
            })
          } catch { /* skip malformed */ }
        }
      }
    } catch (e) {
      setMessages(prev => {
        const updated = [...prev]
        updated[updated.length - 1] = { role: 'assistant', content: 'Error: ' + e.message }
        return updated
      })
    } finally {
      setStreaming(false)
    }
  }, [monthKey])

  return { report, loading, messages, streaming, fetchReport, sendMessage }
}
