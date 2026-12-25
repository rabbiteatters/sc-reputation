import { useEffect, useMemo, useRef, useState } from 'react'
import { FactionRepPanel } from './components/FactionRepPanel'
import { RepScanSettingsPanel } from './components/RepScanSettingsPanel'
import { ShareDialog } from './components/ShareDialog'
import {
  canPickFolder,
  captureTime,
  droppedFolder,
  droppedSource,
  folderPermission,
  folderSource,
  loadShotFolder,
  onceSource,
  openLocalSource,
  pickShotFolder,
  saveShotFolder,
  shotKey,
  startTicker,
  type Shot,
  type ShotFolder,
  type ShotSource,
} from './lib/gameScreenshots'
import { loadStoredLanguagePack, setLanguagePack } from './lib/languagePack'
import {
  canonicalFactionName,
  cropFactionLogo,
  imageLooksLikeRepPage,
  readFactionRepImage,
  summarizeRepReading,
} from './lib/repOcr'
import {
  LOOK_BACK,
  loadScanSettings,
  loadSeenShots,
  rememberSeenShot,
  saveScanSettings,
  type RepScanSettings,
} from './lib/repScanSettings'
import {
  loadFactionReps,
  recordFactionScan,
  saveFactionReps,
  toggleFactionTrack,
  type FactionRepStore,
} from './lib/repStore'
import { formatWhen } from './lib/repTime'

const AUTO_SCAN_MS = 2000

type ScanSource = 'upload' | 'print'

interface PickedFolder {
  folder: ShotFolder
  allowed: boolean
}

function imageFiles(files: Array<File | Blob | null | undefined>): File[] {
  return files.filter((file): file is File => {
    if (!(file instanceof File)) return false
    return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)
  })
}

/** Oldest first, so the newest screenshot is the last one read. */
async function readShots(shots: Shot[]): Promise<File[]> {
  const ordered = [...shots].sort((a, b) => a.at - b.at)
  const files = await Promise.all(ordered.map((shot) => shot.read().catch(() => null)))
  return imageFiles(files)
}

export function ReputationApp() {
  const [store, setStore] = useState<FactionRepStore>(() => {
    const loaded = loadFactionReps(canonicalFactionName)
    saveFactionReps(loaded)
    return loaded
  })
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [settings, setSettings] = useState<RepScanSettings>(loadScanSettings)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [local, setLocal] = useState<ShotSource | null>(null)
  const [picked, setPicked] = useState<PickedFolder | null>(null)
  /** A folder the browser cannot remember: dragged onto the page, or read once. */
  const [session, setSession] = useState<ShotSource | null>(null)
  const [sourceReady, setSourceReady] = useState(false)
  const queueRef = useRef<File[]>([])
  const processingRef = useRef(false)
  const seenRef = useRef<Set<string>>(new Set())
  const hasRanksRef = useRef(store.factions.length > 0)
  const fileRef = useRef<HTMLInputElement>(null)
  const enqueueFilesRef = useRef<(files: File[], source: ScanSource) => void>(() => {})

  const pickedSource = useMemo(() => (picked ? folderSource(picked.folder) : null), [picked])
  const source = session ?? (picked ? (picked.allowed ? pickedSource : null) : local)
  const needsPermission = Boolean(picked && !picked.allowed && !session)
  const watching = Boolean(settings.auto && source?.live)

  useEffect(() => {
    void loadStoredLanguagePack().then((pack) => {
      if (pack) setLanguagePack(pack)
    })
  }, [])

  useEffect(() => {
    let cancelled = false
    seenRef.current = loadSeenShots()
    void Promise.all([openLocalSource(), loadShotFolder()]).then(async ([localSource, folder]) => {
      const allowed = folder ? await folderPermission(folder, false) : false
      if (cancelled) return
      setLocal(localSource)
      if (folder) setPicked({ folder, allowed })
      setSourceReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  async function scanFactionRep(file: File, batchLabel = ''): Promise<string> {
    const reading = await readFactionRepImage(file, (progress) => {
      setStatus(batchLabel ? `${batchLabel} · ${progress.status}` : progress.status)
    })
    const faction = canonicalFactionName(reading.faction)
    if (!reading.isRepPage || !faction) {
      return 'Could not read faction reputation from that screenshot'
    }
    const summary = summarizeRepReading({ ...reading, faction })
    const logo = await cropFactionLogo(file)
    setStore((prev) =>
      recordFactionScan(
        prev,
        {
          at: captureTime(file.name, file.lastModified),
          faction,
          track: reading.track,
          standing: reading.standing,
          rank: reading.rank,
          nextRank: reading.nextRank,
          progress: reading.progress,
          screenshot: file.name,
          logo,
        },
        summary,
      ),
    )
    return summary
  }

  async function processQueue(from: ScanSource) {
    if (processingRef.current) return
    processingRef.current = true
    setBusy(true)
    let scanned = 0
    let skipped = 0
    let failed = 0
    let lastSummary = ''
    try {
      while (queueRef.current.length) {
        const file = queueRef.current.shift()
        if (!file) break
        const done = scanned + skipped + failed
        const total = done + 1 + queueRef.current.length
        setStatus(total > 1 ? `Scanning ${done + 1} of ${total}…` : 'Scanning Reputation & Career…')
        try {
          if (!(await imageLooksLikeRepPage(file))) {
            skipped++
            continue
          }
          const summary = await scanFactionRep(
            file,
            total > 1 ? `Scanning ${done + 1} of ${total}` : '',
          )
          if (summary.startsWith('Could not read')) failed++
          else {
            scanned++
            lastSummary = summary
          }
        } catch (err) {
          failed++
          lastSummary = err instanceof Error ? err.message : 'Reputation scan failed'
        } finally {
          rememberSeenShot(shotKey(file.name, file.lastModified))
        }
      }
      if (scanned + failed === 0 && skipped > 1) {
        setStatus(`None of the ${skipped} screenshots show the Reputation & Career page`)
      } else if (scanned + skipped + failed > 1) {
        const parts = [`Scanned ${scanned} reputation screenshot${scanned === 1 ? '' : 's'}`]
        if (skipped) parts.push(`skipped ${skipped}`)
        if (failed) parts.push(`${failed} unread`)
        setStatus(parts.join(', '))
      } else if (scanned === 1) {
        setStatus(lastSummary)
      } else if (failed === 1) {
        setStatus(lastSummary || 'Could not read faction reputation from that screenshot')
      } else if (skipped === 1) {
        setStatus(
          from === 'print'
            ? 'The new screenshot does not show the Reputation & Career page'
            : 'That image is not the Reputation & Career page',
        )
      }
    } finally {
      processingRef.current = false
      setBusy(false)
      if (queueRef.current.length) void processQueue(from)
    }
  }

  function enqueueFiles(files: File[], from: ScanSource) {
    if (!files.length) return
    for (const file of files) seenRef.current.add(shotKey(file.name, file.lastModified))
    queueRef.current.push(...files)
    void processQueue(from)
  }

  /** The browser only shows its permission prompt from a click. */
  async function allowPickedFolder(): Promise<ShotSource | null> {
    if (!picked) return null
    const allowed = await folderPermission(picked.folder, true)
    setPicked({ folder: picked.folder, allowed })
    if (!allowed) setStatus(`The browser did not allow access to ${picked.folder.name}`)
    return allowed ? pickedSource : null
  }

  async function scanLatest() {
    if (!source && !picked) {
      setSettingsOpen(true)
      setStatus('Choose your Star Citizen screenshot folder in Scan settings first')
      return
    }
    try {
      const from = source ?? (await allowPickedFolder())
      if (!from) return
      const { shots, newestAt } = await from.list(settings)
      if (shots.length) {
        enqueueFiles(await readShots(shots), 'print')
      } else if (newestAt) {
        const span = settings.minutes === 1 ? 'minute' : `${settings.minutes} minutes`
        setStatus(
          `No screenshots in the last ${span}. The newest is from ${formatWhen(newestAt)}. Use Scan older screenshots in Scan settings to go further back`,
        )
      } else {
        setStatus(`No screenshots found in ${from.label}`)
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not scan the latest screenshots')
    }
  }

  async function scanOlder() {
    try {
      const from = source ?? (await allowPickedFolder())
      if (!from) return
      const { shots } = await from.list(LOOK_BACK)
      const unread = shots.filter((shot) => !seenRef.current.has(shot.key))
      if (unread.length) enqueueFiles(await readShots(unread), 'print')
      else if (shots.length) setStatus(`The newest ${shots.length} screenshots have already been read`)
      else setStatus(`No screenshots found in ${from.label}`)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not scan the older screenshots')
    }
  }

  /** Says what happens next, then lets auto scan take over. */
  async function startUsing(from: ShotSource, apply: () => void) {
    if (!settings.auto) setStatus(`Using ${from.label}. Auto scan is off, so press Scan latest`)
    else if (!hasRanksRef.current) setStatus(`Using ${from.label}. Looking for your ranks…`)
    else setStatus(`Using ${from.label}. New screenshots are scanned automatically`)
    apply()
    const { newestAt } = await from.list({ minutes: 0, maxImages: 1 })
    if (!newestAt) {
      setStatus(`No screenshots found in ${from.label}. Choose the folder that holds the images, not the one above it`)
    }
  }

  async function chooseFolder() {
    try {
      const folder = await pickShotFolder()
      if (!folder) return
      const allowed = await folderPermission(folder, true)
      await saveShotFolder(folder)
      if (!allowed) {
        setStatus(`The browser did not allow access to ${folder.name}`)
        setPicked({ folder, allowed })
        return
      }
      await startUsing(folderSource(folder), () => {
        setSession(null)
        setPicked({ folder, allowed })
      })
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not open that folder')
    }
  }

  async function forgetFolder() {
    setSession(null)
    setPicked(null)
    await saveShotFolder(null).catch(() => {})
  }

  /** Browsers without a folder picker hand over the folder's files once. */
  async function scanFolderFiles(files: File[]) {
    if (!files.length) return
    const from = onceSource(files)
    setSession(from)
    setStatus(`Looking through ${from.label}…`)
    try {
      const { shots, newestAt } = await from.list(hasRanksRef.current ? settings : LOOK_BACK)
      if (shots.length) enqueueFiles(await readShots(shots), 'print')
      else if (!newestAt) setStatus(`No screenshots found in ${from.label}`)
      else {
        setStatus(
          `Nothing in ${from.label} matches the scan settings. The newest is from ${formatWhen(newestAt)}. Use Scan older screenshots to go further back`,
        )
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not read that folder')
    }
  }

  function dropFiles(data: DataTransfer) {
    const folder = droppedFolder(data)
    if (!folder) {
      enqueueFiles(imageFiles([...data.files]), 'upload')
      return
    }
    const from = droppedSource(folder)
    startUsing(from, () => setSession(from)).catch(() => {
      setStatus(`Could not read ${from.label}`)
    })
  }

  useEffect(() => {
    enqueueFilesRef.current = enqueueFiles
    hasRanksRef.current = store.factions.length > 0
  })

  useEffect(() => {
    if (!settings.auto || !source?.live) return
    let stopped = false
    let checking = false
    let failing = false
    // With no ranks saved yet, look past the limits once to find the existing ones.
    let limits = hasRanksRef.current ? settings : LOOK_BACK
    const check = async () => {
      if (checking || stopped) return
      checking = true
      try {
        const { shots } = await source.list(limits)
        if (stopped) return
        limits = settings
        if (failing) setStatus('')
        failing = false
        const fresh = shots.filter((shot) => !seenRef.current.has(shot.key))
        if (!fresh.length) return
        for (const shot of fresh) seenRef.current.add(shot.key)
        enqueueFilesRef.current(await readShots(fresh), 'print')
      } catch {
        // The folder may be back on the next check.
        if (stopped) return
        failing = true
        setStatus(`Could not read ${source.label}. Trying again…`)
      } finally {
        checking = false
      }
    }
    void check()
    const stopTicker = startTicker(AUTO_SCAN_MS, () => void check())
    return () => {
      stopped = true
      stopTicker()
    }
  }, [settings, source])

  useEffect(() => {
    const onPrintScreen = (event: KeyboardEvent) => {
      if (event.key !== 'PrintScreen') return
      setStatus(
        watching
          ? 'Print Screen pressed — waiting for the screenshot…'
          : 'Print Screen pressed — press Ctrl+V to scan it',
      )
    }
    const onPaste = (event: ClipboardEvent) => {
      const files = imageFiles(
        [...(event.clipboardData?.items ?? [])]
          .filter((item) => item.type.startsWith('image/'))
          .map((item) => item.getAsFile()),
      )
      if (!files.length) return
      event.preventDefault()
      enqueueFilesRef.current(files, 'upload')
    }
    window.addEventListener('keyup', onPrintScreen)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keyup', onPrintScreen)
      window.removeEventListener('paste', onPaste)
    }
  }, [watching])

  const folderLabel = session ? session.label : picked ? picked.folder.name : (local?.label ?? '')
  const tagline = needsPermission
    ? 'Auto scan is paused until you allow access to the screenshot folder'
    : watching
      ? 'Auto scan is on · Print Screen on the Reputation & Career page to update'
      : 'Scan, drop, or paste Reputation & Career screenshots'

  return (
    <div
      className="rep-app"
      onDragOver={(event) => {
        event.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragOver(false)
        dropFiles(event.dataTransfer)
      }}
    >
      <div className="atmosphere" aria-hidden />
      <header
        className={`rep-topbar${dragOver ? ' is-over' : ''}`}
      >
        <div>
          <p className="brand">SC Faction Reputation</p>
          <p className="tagline">{sourceReady ? tagline : '\u00a0'}</p>
        </div>
        <div className="rep-scan-actions">
          {needsPermission ? (
            <button type="button" className="ghost" onClick={() => void allowPickedFolder()}>
              Allow folder
            </button>
          ) : null}
          <button
            type="button"
            className="ghost"
            disabled={busy || !sourceReady}
            onClick={() => void scanLatest()}
          >
            {busy ? 'Scanning…' : 'Scan latest'}
          </button>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            Scan screenshot
          </button>
          <button
            type="button"
            className="ghost"
            aria-expanded={settingsOpen}
            aria-controls="rep-scan-settings"
            onClick={() => setSettingsOpen(!settingsOpen)}
          >
            Scan settings
          </button>
          <button
            type="button"
            className="ghost"
            aria-haspopup="dialog"
            disabled={!store.factions.length}
            onClick={() => setShareOpen(true)}
          >
            Share
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            const files = imageFiles([...(event.target.files ?? [])])
            event.target.value = ''
            enqueueFiles(files, 'upload')
          }}
        />
      </header>

      <main className="rep-shell">
        {settingsOpen ? (
          <RepScanSettingsPanel
            settings={settings}
            folderLabel={folderLabel}
            needsPermission={needsPermission}
            picked={Boolean(picked || session)}
            watching={watching}
            canPick={canPickFolder()}
            onChange={(next) => {
              setSettings(next)
              saveScanSettings(next)
            }}
            onPickFolder={() => void chooseFolder()}
            onForgetFolder={() => void forgetFolder()}
            onAllowFolder={() => void allowPickedFolder()}
            onScanFiles={(files) => void scanFolderFiles(files)}
            onScanOlder={() => void scanOlder()}
            canScanOlder={Boolean(source || picked) && !busy}
            onClose={() => setSettingsOpen(false)}
          />
        ) : null}
        <FactionRepPanel
          store={store}
          status={status}
          onToggleTrack={(faction) => setStore((prev) => toggleFactionTrack(prev, faction))}
        />
      </main>
      {shareOpen ? <ShareDialog store={store} onClose={() => setShareOpen(false)} /> : null}
    </div>
  )
}
