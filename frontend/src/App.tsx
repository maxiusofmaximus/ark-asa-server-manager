import { startProfiles } from './services/profileStartup'
import { useEffect, useState, useCallback, useRef, type ReactNode } from 'react'
import { initializeTauri, invoke, getTauriStatus } from './services/tauri'
import { logger } from './services/logger'
import { useConfigStore, type ConfigStore } from './stores/configStore'
import { useUiStore, type UiStore } from './stores/uiStore'
import { useBackupStore, type BackupStore } from './stores/backupStore'
import { useShallow } from 'zustand/react/shallow'
import { useServerLifecycle } from './hooks/useServerLifecycle'
import { useServerVersion } from './hooks/useServerVersion'
import { useAutoSave } from './hooks/useAutoSave'
import { useTauriEvents } from './hooks/useTauriEvents'
import { useInternetStatus } from './hooks/useInternetStatus'
import { useI18n } from './i18n/useI18n'

// Layout & chrome
import ArkLayout from './components/ArkLayout'
import PrimaryNav, { type Area } from './components/PrimaryNav'
import './styles/editor.css'
import SubNav from './components/SubNav'
import ActionBar from './components/ActionBar'
import ServerSwitcher from './components/ServerSwitcher'
import DifficultyModal from './components/DifficultyModal'
import OptionsModal from './components/OptionsModal'
import ConfigDiffViewer from './components/ConfigDiffViewer'
import ServerLogsPanel from './components/ServerLogsPanel'
import LogsViewer from './components/LogsViewer'
import ErrorBoundary from './components/ErrorBoundary'
import VersionBadge from './components/VersionBadge'

import { computeDiff } from './utils/configDiff'
import type { DiffEntry } from './utils/configDiff'

// Local tabs mount immediately. Only the selected page renders.
import ArksTab from './pages/arks/ArksTab'
import SettingsPanel from './components/SettingsPanel'
import ActiveModsTab from './pages/mod-settings/ActiveModsTab'
import AvailableModsTab from './pages/mod-settings/AvailableModsTab'
import EngramsTab from './pages/engrams/EngramsTab'
import AnalyticsTab from './pages/analytics/AnalyticsTab'

import type { ServerConfig } from './types'

function App() {
  const [section, setSection] = useState<Area>('arks')
  const [search, setSearch] = useState('')
  const finder = useRef<HTMLInputElement>(null)
  const query = search.trim()
  const [profileName, setProfileName] = useState('')
  const [directory, setDirectory] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error,   setErrorRaw] = useState<string | null>(null)
  const [wakeInfo, setWakeInfoRaw] = useState<string | null>(null)
  const [showDifficultyModal, setShowDifficultyModal] = useState(false)
  const [showOptionsModal,    setShowOptionsModal]    = useState(false)
  const [showLogsPanel,       setShowLogsPanel]       = useState(false)

  const { config, savedConfig, setConfig, setSavedConfig, isSaving, setSaving,
          undo, redo, historyIndex, history } = useConfigStore(
            useShallow((s: ConfigStore) => ({
              config: s.config, savedConfig: s.savedConfig,
              setConfig: s.setConfig, setSavedConfig: s.setSavedConfig,
              isSaving: s.isSaving, setSaving: s.setSaving,
              undo: s.undo, redo: s.redo,
              historyIndex: s.historyIndex, history: s.history,
            }))
          )
  const { primaryTab, setPrimaryTab, modSettingsSubTab } = useUiStore(
            useShallow((s: UiStore) => ({
              primaryTab: s.primaryTab, setPrimaryTab: s.setPrimaryTab,
              modSettingsSubTab: s.modSettingsSubTab,
            }))
          )
  const { minimizeToTray, manualSave } = useBackupStore(
            useShallow((s: BackupStore) => ({
              minimizeToTray: s.minimizeToTray, manualSave: s.manualSave,
            }))
          )
  const { tk } = useI18n()

  const internet = useInternetStatus()
  const online = internet.online

  // ── Diff viewer state ─────────────────────────────────────────────────────
  const [diffEntries,  setDiffEntries]  = useState<DiffEntry[]>([])
  const [diffTitle,    setDiffTitle]    = useState<string>()
  const [diffApplyLabel, setDiffApplyLabel] = useState<string>(tk('apply_changes', 'Apply Changes'))
  const [pendingApply, setPendingApply] = useState<(() => void) | null>(null)

  // ── Auto-dismiss error after 3 s ──────────────────────────────────────────
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const setError = useCallback((msg: string | null) => {
    setErrorRaw(msg)
    if (errorTimerRef.current !== null) {
      clearTimeout(errorTimerRef.current)
      errorTimerRef.current = null
    }
    if (msg !== null) {
      errorTimerRef.current = setTimeout(() => {
        setErrorRaw(null)
        errorTimerRef.current = null
      }, 3_000)
    }
  }, [])

  // Cleanup the timer on unmount.
  useEffect(() => () => {
    if (errorTimerRef.current !== null) clearTimeout(errorTimerRef.current)
  }, [])

  // ── Auto-dismiss wake notification after 30 s ─────────────────────────────
  const wakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const setWakeInfo = useCallback((msg: string | null) => {
    setWakeInfoRaw(msg)
    if (wakeTimerRef.current !== null) {
      clearTimeout(wakeTimerRef.current)
      wakeTimerRef.current = null
    }
    if (msg !== null) {
      wakeTimerRef.current = setTimeout(() => {
        setWakeInfoRaw(null)
        wakeTimerRef.current = null
      }, 30_000)
    }
  }, [])
  useEffect(() => () => {
    if (wakeTimerRef.current !== null) clearTimeout(wakeTimerRef.current)
  }, [])

  // ── Hooks ──────────────────────────────────────────────────────────────────
  const {
    serverRunning, stubsRunning,
    isServerStarting, isServerStopping,
    mapStatuses,
    handleStartServer, handleStopServer,
  } = useServerLifecycle({ config: directory ? null : config, setSaving, setError, online })

  const startupTaken = useRef(false)
  const [booting, setBooting] = useState(true)
  const [startupMessage, setStartupMessage] = useState('')
  useEffect(() => {
    if (loading || startupTaken.current) return
    startupTaken.current = true
    void startProfiles(handleStartServer)
      .then(setStartupMessage)
      .catch(error => setStartupMessage('Inicio automático · ' + String(error)))
      .finally(() => setBooting(false))
  }, [loading, handleStartServer])

  useAutoSave(config, !manualSave && !directory && !loading && config !== savedConfig)
  useTauriEvents({
    config: directory || config === savedConfig ? null : config,
    minimizeToTray,
    onError: setError,
    onDemandWaking: (map) => setWakeInfo(`⏳ ${tk('on_demand_waking', '{{name}} is starting… reconnect in ~5 min').replace('{{name}}', map.replace('_WP', ''))}`),
    onDemandReady:  (map) => setWakeInfo(`✅ ${tk('on_demand_ready', '{{name}} is ready — connect now').replace('{{name}}', map.replace('_WP', ''))}`),
  })

  // ── Server version badge ──────────────────────────────────────────────────────
  const version = useServerVersion(directory ? null : config)

  // ── Background scroll lock while a modal is open ────────────────────────────
  // Prevent the body / main page from being scrollable underneath an open
  // Options or Difficulty modal. The main view is fixed-height; preventing
  // the inner element from scrolling also catches overscroll (Windows trackpad
  // pull-down) that otherwise bleeds through.
  useEffect(() => {
    const anyModalOpen = showOptionsModal || showDifficultyModal
    const prevOverflow = document.body.style.overflow
    if (anyModalOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = prevOverflow || ''
    }
    return () => {
      document.body.style.overflow = prevOverflow || ''
    }
  }, [showOptionsModal, showDifficultyModal])

  // Escape → toggle Options (unless DifficultyModal is open).
  // Ctrl+Z → undo, Ctrl+Y / Ctrl+Shift+Z → redo
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (directory) return
      if (!showOptionsModal && !showDifficultyModal && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        finder.current?.focus()
        finder.current?.select()
        return
      }
      if (e.key === 'Escape') {
        if (showDifficultyModal) return
        if (showOptionsModal) { setShowOptionsModal(false); return }
        setShowOptionsModal((p) => !p)
        return
      }
      const ctrl = e.ctrlKey || e.metaKey
      if (!ctrl || (e.target instanceof HTMLElement && e.target.matches('input, textarea, [contenteditable]'))) return
      if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return }
      if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) { e.preventDefault(); redo(); return }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [directory, showOptionsModal, showDifficultyModal, undo, redo])

  // ── Init ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    logger.info('App mounted')
    initAppAndConfig()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function initAppAndConfig() {
    try {
      const tauriReady = await initializeTauri()
      logger.info(`Tauri init: ${tauriReady}`, getTauriStatus())
      await loadConfig()
    } catch (err) {
      logger.error('App init failed', err)
      setError(`Failed to initialize: ${err instanceof Error ? err.message : String(err)}`)
      setLoading(false)
    }
  }

  async function loadConfig() {
    try {
      setLoading(true)
      const saved: ServerConfig = await invoke('load_config_or_default')
      setConfig(saved)
      setSavedConfig(saved)
      setError(null)
    } catch (err) {
      logger.warn('Failed to load saved config, keeping localStorage version', err)
      if (!config) setError(`Failed to load config: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setLoading(false)
    }
  }

  // ── Config actions ─────────────────────────────────────────────────────────
  const doSave = async () => {
    if (!config) return
    try {
      setSaving(true)
      await invoke('save_config', { config })
      setSavedConfig(config)
      setError(null)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.error('Failed to save config', err)
      setError(`Failed to save: ${msg}`)
      throw err
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async () => {
    if (!config) return
    // In manual save mode, show diff if 6+ fields changed vs last saved state
    if (manualSave && savedConfig) {
      const diffs = computeDiff(savedConfig, config)
      if (diffs.length >= 6) {
        setDiffEntries(diffs)
        setDiffTitle(`${tk('save_settings', 'Save Settings')} — ${diffs.length} ${diffs.length === 1 ? tk('save_count_singular', 'change') : tk('save_count_plural', 'changes')}`)
        setDiffApplyLabel(tk('save_all', 'SAVE ALL'))
        setPendingApply(() => doSave)
        return
      }
    }
    await doSave()
  }

  const handleReset = async () => {
    if (!confirm('Reset to defaults?')) return
    try {
      setConfig(await invoke('get_default_config'))
    } catch (err) {
      setError(`Failed to load defaults: ${err}`)
    }
  }

  const handleImportConfig = async (tomlText: string) => {
    if (!config) return
    try {
      const imported: ServerConfig = await invoke('parse_config_from_toml', { tomlStr: tomlText })
      const diffs = computeDiff(config, imported)
      if (diffs.length === 0) {
        setError(tk('import_identical', 'The imported file is identical to the current configuration.'))
        return
      }
      setDiffEntries(diffs)
      setDiffTitle(`${tk('import_config', 'Import Config')} — ${diffs.length} ${diffs.length === 1 ? tk('save_count_singular', 'change') : tk('save_count_plural', 'changes')}`)
      setDiffApplyLabel(tk('apply_changes', 'Apply Changes'))
      setPendingApply(() => () => {
        setConfig(imported)
        setSavedConfig(imported)
        invoke('save_config', { config: imported }).catch((e) =>
          setError(`Failed to save: ${e}`)
        )
      })
    } catch (err) {
      setError(`${tk('import_error', 'Import error')}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const handleDiffApply = () => {
    if (pendingApply) pendingApply()
    setPendingApply(null)
    setDiffEntries([])
  }

  const handleDiffCancel = () => {
    setPendingApply(null)
    setDiffEntries([])
  }

  const handleDifficultySelect = (value: number) => {
    if (!config) return
    setConfig({ ...config, gameplay: { ...config.gameplay, override_official_difficulty: value } })
  }

  // ── Page renderer (registry pattern — OCP) ────────────────────────────────
  const renderPage = useCallback((): ReactNode => {
    if (!config) return null
    if (query) return <SettingsPanel config={config} query={query} />
    switch (primaryTab) {
      case 'arks':         return <ArksTab config={config} section={section} />
      case 'engrams':      return <EngramsTab />
      case 'analytics':    return <AnalyticsTab config={config} maps={mapStatuses} paused={showOptionsModal || showDifficultyModal} />
      case 'mod_settings': return modSettingsSubTab === 'active_mods' ? <ActiveModsTab /> : <AvailableModsTab />
      case 'game_rules':
      case 'advanced':     return <SettingsPanel config={config} query="" />
      default:             return null
    }
  }, [config, primaryTab, section, query, modSettingsSubTab, mapStatuses, showOptionsModal, showDifficultyModal])

  // ── Render ────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <ArkLayout>
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-ark-cyan text-2xl">Cargando configuración…</div>
        </div>
      </ArkLayout>
    )
  }

  if (directory) {
    return (
      <ArkLayout directory>
        <ErrorBoundary>
          <ServerSwitcher startupMessage={startupMessage} starting={booting || isServerStarting || isServerStopping}
            onStart={async next => {
              setConfig(next)
              setSavedConfig(next)
              return handleStartServer(undefined, next)
            }}
            onOpen={(next, name) => {
            setProfileName(name)
            setSection('arks')
            setSearch('')
            setConfig(next)
            setSavedConfig(next)
            setPrimaryTab('arks')
            setError(null)
            setDirectory(false)
          }} />
        </ErrorBoundary>
      </ArkLayout>
    )
  }

  if (!config) {
    return (
      <ArkLayout>
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-ark-accent text-xl">{error}</div>
        </div>
      </ArkLayout>
    )
  }

  return (
    <ArkLayout pauseScene={showOptionsModal || showDifficultyModal}>
      <ErrorBoundary>
        <div className="editor">
        <header className="editor-toolbar">
          <button className="directory-back" disabled={isSaving || isServerStarting || isServerStopping}
            onClick={async () => {
              if (savedConfig && JSON.stringify(savedConfig) !== JSON.stringify(config)) {
                if (manualSave) {
                  if (!window.confirm('¿Volver a la lista y descartar los cambios sin guardar?')) return
                  setConfig(savedConfig)
                } else {
                  try { await doSave() } catch { return }
                }
              }
              setDirectory(true)
            }}>‹ Servidores</button>
          <strong title={profileName}>{profileName}</strong>
          <input type="search" ref={finder} placeholder="Buscar ajustes   Ctrl + K" aria-label="Buscar ajustes"
            value={search} onChange={e => setSearch(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setSearch('') } }} />
          <button onClick={() => setShowOptionsModal(true)}>Opciones</button>
          <VersionBadge
            info={version.info}
            loading={version.loading}
            updating={version.updating}
            onRefresh={() => { void version.refresh() }}
            onUpdate={() => version.runUpdate()}
          />
        </header>
        <div className="editor-body">
          <aside>
            <PrimaryNav area={query ? null : primaryTab === 'arks' ? section : primaryTab} change={area => {
              setSearch('')
              setSection(area)
              setPrimaryTab(area === 'maps' || area === 'network' ? 'arks' : area)
            }} />
            <div className="desk-status">
              <span>{mapStatuses.filter(m => m.running).length} / {config.cluster_maps.length || 1} mapas en línea</span>
              <span>{config.mods.active_mods.length} mods activos</span>
            </div>
          </aside>
          <main className="editor-content" data-area={query ? 'search' : primaryTab}>
            {!query && <SubNav primaryTab={primaryTab} />}
            {renderPage()}
          </main>
        </div>
        </div>

      {error && (
        <div className="fixed top-20 right-8 bg-ark-accent/20 border border-ark-accent text-ark-accent p-4 rounded z-50 max-w-sm">
          {error}
        </div>
      )}

      {wakeInfo && (
        <div className="fixed top-36 right-8 bg-ark-cyan/10 border border-ark-cyan text-ark-cyan p-4 rounded z-50 max-w-sm text-sm">
          {wakeInfo}
        </div>
      )}

      {!online && mapStatuses.some((s) => !s.running) && (
        <div className="fixed bottom-20 right-8 bg-ark-accent/20 border border-ark-accent text-ark-accent p-4 rounded z-50 max-w-sm text-sm flex items-start gap-3">
          <span className="text-lg leading-none">⚠</span>
          <div>
            <p className="font-bold tracking-widest text-xs uppercase">
              {tk('no_internet_title', 'Sin conexión a internet')}
            </p>
            <p className="text-ark-accent/80 mt-1">
              {tk('no_internet_body', 'No se detecta internet. Los servidores no iniciarán hasta que se restablezca la conexión.')}
            </p>
            <button
              onClick={() => internet.refresh()}
              disabled={internet.loading}
              className="mt-2 text-[10px] uppercase tracking-widest px-2 py-1 rounded border border-ark-accent/40 hover:border-ark-accent transition-colors disabled:opacity-40"
            >
              {internet.loading ? tk('no_internet_checking', '⏳ Comprobando…') : tk('no_internet_retry', '↻ Reintentar')}
            </button>
          </div>
        </div>
      )}

      <ActionBar
        onSave={handleSave}
        onStartServer={handleStartServer}
        onStopServer={handleStopServer}
        mapStatuses={mapStatuses}
        canUndo={historyIndex > 0}
        canRedo={historyIndex < history.length - 1}
        onUndo={undo}
        onRedo={redo}
        isSaving={isSaving}
        autoSave={!manualSave}
        isServerRunning={serverRunning || stubsRunning}
        isServerStarting={isServerStarting}
        isServerStopping={isServerStopping}
        online={online || config.network.allow_start_without_internet}
        variant="default"
      />

      {diffEntries.length > 0 && (
        <ConfigDiffViewer
          title={diffTitle}
          entries={diffEntries}
          applyLabel={diffApplyLabel}
          onApply={handleDiffApply}
          onCancel={handleDiffCancel}
        />
      )}

      {showDifficultyModal && config && (
        <DifficultyModal
          currentValue={config.gameplay.override_official_difficulty}
          onSelect={handleDifficultySelect}
          onClose={() => setShowDifficultyModal(false)}
        />
      )}

      {showOptionsModal && (
        <OptionsModal
          onClose={() => setShowOptionsModal(false)}
          onReset={handleReset}
          onChooseDifficulty={() => setShowDifficultyModal(true)}
          onImportConfig={handleImportConfig}
          isSaving={isSaving}
          onToggleLogs={() => setShowLogsPanel((p) => !p)}
          isLogsOpen={showLogsPanel}
        />
      )}

      {showLogsPanel && config && (
        <ServerLogsPanel
          serverDir={config.paths.server_dir}
          maps={config.cluster_maps?.length ? config.cluster_maps : ['TheIsland_WP']}
          onClose={() => setShowLogsPanel(false)}
        />
      )}

      {!showOptionsModal && <LogsViewer />}
      </ErrorBoundary>
    </ArkLayout>
  )
}

export default App
