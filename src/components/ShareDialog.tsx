import { useEffect, useMemo, useRef, useState } from 'react'
import { renderShareImage, shareText } from '../lib/repShare'
import { groupFactionReps, isFactionTracked, type FactionRepStore } from '../lib/repStore'

const ALL = '*'
const STARRED = '*starred'
const FILE_NAME = 'sc-faction-ranks.png'

interface Picture {
  blob: Blob
  url: string
}

function canShareFiles(): boolean {
  const file = new File([], FILE_NAME, { type: 'image/png' })
  return Boolean(navigator.canShare?.({ files: [file] }))
}

export function ShareDialog({ store, onClose }: { store: FactionRepStore; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [choice, setChoice] = useState(ALL)
  const [picture, setPicture] = useState<Picture | null>(null)
  const [message, setMessage] = useState('')
  const groups = useMemo(() => groupFactionReps(store), [store])
  const starred = useMemo(
    () => groups.filter((group) => isFactionTracked(store, group.faction)),
    [groups, store],
  )
  const shown = useMemo(() => {
    if (choice === ALL) return groups
    if (choice === STARRED) return starred
    return groups.filter((group) => group.faction === choice)
  }, [choice, groups, starred])

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  useEffect(() => {
    let cancelled = false
    let url = ''
    renderShareImage(shown)
      .then((blob) => {
        if (cancelled) return
        url = URL.createObjectURL(blob)
        setPicture({ blob, url })
      })
      .catch((err: unknown) => {
        if (!cancelled) setMessage(err instanceof Error ? err.message : 'Could not make the picture')
      })
    return () => {
      cancelled = true
      setPicture(null)
      if (url) URL.revokeObjectURL(url)
    }
  }, [shown])

  async function copyImage() {
    if (!picture) return
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture.blob })])
      setMessage('Image copied. Paste it into a chat with Ctrl+V.')
    } catch {
      setMessage('This browser did not allow copying the image. Use Save image instead.')
    }
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(shareText(shown))
      setMessage('Text copied.')
    } catch {
      setMessage('This browser did not allow copying the text.')
    }
  }

  async function sendImage() {
    if (!picture) return
    try {
      await navigator.share({ files: [new File([picture.blob], FILE_NAME, { type: 'image/png' })] })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setMessage('Could not open the share menu. Use Copy image or Save image instead.')
    }
  }

  return (
    <dialog ref={dialogRef} className="panel rep-share" aria-labelledby="rep-share-title" onClose={onClose}>
      <div className="panel-head">
        <h2 id="rep-share-title">Share ranks</h2>
        <button type="button" className="ghost" onClick={() => dialogRef.current?.close()}>
          Close
        </button>
      </div>
      <label className="faction-rep-sort">
        Show
        <select
          value={choice}
          onChange={(event) => {
            setChoice(event.target.value)
            setMessage('')
          }}
        >
          <option value={ALL}>All factions ({groups.length})</option>
          {starred.length ? <option value={STARRED}>Starred ({starred.length})</option> : null}
          {groups.map((group) => (
            <option key={group.faction} value={group.faction}>
              {group.faction}
            </option>
          ))}
        </select>
      </label>
      <div className="rep-share-preview">
        {picture ? <img src={picture.url} alt={shareText(shown)} /> : <p className="empty">Making the picture…</p>}
      </div>
      <div className="rep-share-actions">
        <button type="button" className="ghost" disabled={!picture} onClick={() => void copyImage()}>
          Copy image
        </button>
        {picture ? (
          <a className="ghost" href={picture.url} download={FILE_NAME}>
            Save image
          </a>
        ) : null}
        <button type="button" className="ghost" onClick={() => void copyText()}>
          Copy text
        </button>
        {canShareFiles() ? (
          <button type="button" className="ghost" disabled={!picture} onClick={() => void sendImage()}>
            Send to an app
          </button>
        ) : null}
      </div>
      <p className="hint" role="status">
        {message || 'The picture is made in your browser. Nothing is uploaded.'}
      </p>
    </dialog>
  )
}
