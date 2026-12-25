import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/useI18n'
import { invoke } from '../../services/tauri'

export default function WindowsStartup() {
  const { tk } = useI18n()
  const [enabled, setEnabled] = useState<boolean | null>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    invoke<boolean | null>('windows_startup', { enabled: null })
      .then(value => { if (active) setEnabled(value) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [])

  async function change(next: boolean | null) {
    setBusy(true)
    setError(false)
    try {
      const actual = await invoke<boolean | null>('windows_startup', { enabled: next })
      setEnabled(actual)
      if (next !== null && actual !== next) setError(true)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  if (enabled === null) return null
  return (
    <div className="startup-option">
      <label>
        <input type="checkbox" checked={enabled === true} disabled={busy || enabled === undefined}
          onChange={e => void change(e.target.checked)} />
        <span>
          <strong>{tk('windows_startup_title', 'Start with Windows')}</strong>
          <small>{tk('windows_startup_description', 'Open the manager in the system tray at sign-in. This does not start ARK servers.')}</small>
        </span>
      </label>
      {error && <p role="alert">
        {tk('windows_startup_error', 'Unable to verify the Windows startup setting.')}
        <button type="button" onClick={() => void change(null)}>{tk('startup_retry', 'Retry')}</button>
      </p>}
    </div>
  )
}
