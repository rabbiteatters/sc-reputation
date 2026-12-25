import { useRef, useState } from 'react'
import {
  cleanScanSettings,
  MAX_IMAGES,
  MAX_MINUTES,
  type RepScanSettings,
} from '../lib/repScanSettings'

interface Props {
  settings: RepScanSettings
  /** Folder in use, or empty when none is available. */
  folderLabel: string
  /** A picked folder that the browser wants confirmed again. */
  needsPermission: boolean
  picked: boolean
  watching: boolean
  canPick: boolean
  onChange: (settings: RepScanSettings) => void
  onPickFolder: () => void
  onForgetFolder: () => void
  onAllowFolder: () => void
  onScanFiles: (files: File[]) => void
  onScanOlder: () => void
  canScanOlder: boolean
  onClose: () => void
}

/** Keeps the typed text while editing, then saves a value inside the limits. */
function NumberField({
  label,
  hint,
  value,
  min,
  max,
  onSave,
}: {
  label: string
  hint: string
  value: number
  min: number
  max: number
  onSave: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="rep-settings-field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={draft ?? value}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => {
          const typed = event.target.value.trim()
          if (typed && Number(typed) !== value) onSave(Number(typed))
          setDraft(null)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
      <small>{hint}</small>
    </label>
  )
}

const isBrave = 'brave' in navigator

export function RepScanSettingsPanel({
  settings,
  folderLabel,
  needsPermission,
  picked,
  watching,
  canPick,
  onChange,
  onPickFolder,
  onForgetFolder,
  onAllowFolder,
  onScanFiles,
  onScanOlder,
  canScanOlder,
  onClose,
}: Props) {
  const folderRef = useRef<HTMLInputElement>(null)
  const save = (patch: Partial<RepScanSettings>) =>
    onChange(cleanScanSettings({ ...settings, ...patch }))

  return (
    <section className="panel rep-settings" id="rep-scan-settings">
      <div className="panel-head">
        <h2>Scan settings</h2>
        <button type="button" className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="rep-settings-grid">
        <div className="rep-settings-folder">
          <span className="rep-settings-label">Screenshot folder</span>
          <strong>{folderLabel || 'No folder chosen'}</strong>
          <div className="rep-settings-buttons">
            {needsPermission ? (
              <button type="button" className="ghost" onClick={onAllowFolder}>
                Allow access
              </button>
            ) : null}
            <button
              type="button"
              className="ghost"
              onClick={() => (canPick ? onPickFolder() : folderRef.current?.click())}
            >
              {canPick ? 'Choose folder' : 'Scan a folder once'}
            </button>
            <button type="button" className="ghost" disabled={!canScanOlder} onClick={onScanOlder}>
              Scan older screenshots
            </button>
            {picked ? (
              <button type="button" className="ghost" onClick={onForgetFolder}>
                Stop using this folder
              </button>
            ) : null}
          </div>
          {!canPick && isBrave && !watching ? (
            <p className="rep-settings-drop">
              For auto scan in Brave, drag this folder from File Explorer onto this page.
            </p>
          ) : null}
          <small>
            {canPick
              ? 'Screenshots are read in this browser and are not uploaded.'
              : isBrave
                ? 'Brave forgets the folder when you reload or close the page. To make it remember, open brave://flags/#file-system-access-api, choose Enabled, and restart Brave. Screenshots are not uploaded.'
                : 'This browser cannot keep watching a folder. Use Chrome or Edge for auto scan.'}
          </small>
          <input
            ref={(node) => {
              folderRef.current = node
              node?.setAttribute('webkitdirectory', '')
            }}
            type="file"
            multiple
            hidden
            onChange={(event) => {
              const files = [...(event.target.files ?? [])]
              event.target.value = ''
              onScanFiles(files)
            }}
          />
        </div>
        <label className="rep-settings-toggle">
          <input
            type="checkbox"
            checked={settings.auto}
            onChange={(event) => save({ auto: event.target.checked })}
          />
          <span>
            Auto scan new screenshots
            <small>Runs while this page is open.</small>
          </span>
        </label>
        <NumberField
          label="Only the last (minutes)"
          hint="0 means any age."
          value={settings.minutes}
          min={0}
          max={MAX_MINUTES}
          onSave={(minutes) => save({ minutes })}
        />
        <NumberField
          label="Most images per scan"
          hint={`Newest first, up to ${MAX_IMAGES}.`}
          value={settings.maxImages}
          min={1}
          max={MAX_IMAGES}
          onSave={(maxImages) => save({ maxImages })}
        />
      </div>
    </section>
  )
}
