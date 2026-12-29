import { useEffect, useState } from 'react'
import type { UpdateCheckResult, UpdateDownloadProgress } from '../../../shared/types'
import { DownloadIcon } from './icons'
import { Modal } from './Modal'

interface UpdatePromptProps {
  open: boolean
  update: UpdateCheckResult | null
  installing?: boolean
  progress?: UpdateDownloadProgress | null
  error?: string | null
  onRemind: () => void
  onSkip: () => void
  onUpdate: () => Promise<void> | void
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

export function UpdatePrompt({
  open,
  update,
  installing = false,
  progress = null,
  error = null,
  onRemind,
  onSkip,
  onUpdate
}: UpdatePromptProps) {
  const [opening, setOpening] = useState(false)

  useEffect(() => {
    if (!open) setOpening(false)
  }, [open])

  if (!open || !update) return null

  const latest = update.latestVersion ?? update.currentVersion
  const hasDownload = Boolean(update.url)
  const busy = installing || opening
  const percent = progress?.percent ?? 0
  const transferred = progress?.received ? formatBytes(progress.received) : ''
  const total = progress?.total ? formatBytes(progress.total) : ''

  const handleUpdate = async () => {
    if (busy) return
    setOpening(true)
    try {
      await onUpdate()
    } finally {
      setOpening(false)
    }
  }

  return (
    <Modal
      title="Update available"
      subtitle={`JsSandbox ${latest} is ready when you are.`}
      className="modal-update"
      onClose={installing ? () => undefined : onRemind}
      footer={
        <div className="update-prompt-actions">
          <button type="button" className="ghost-button" onClick={onSkip} disabled={busy}>
            Skip this version
          </button>
          <button type="button" className="ghost-button" onClick={onRemind} disabled={busy}>
            Remind me later
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => void handleUpdate()}
            disabled={!hasDownload || busy}
            title={
              hasDownload
                ? update.autoInstall
                  ? 'Download and open the installer'
                  : 'Open the download in your browser'
                : 'This release does not include a download URL'
            }
          >
            <DownloadIcon />
            {installing
              ? percent > 0
                ? `Downloading… ${percent}%`
                : 'Downloading…'
              : opening
                ? 'Opening…'
                : update.autoInstall
                  ? 'Update now'
                  : 'Open download'}
          </button>
        </div>
      }
    >
      <div className="update-prompt">
        <div className="update-hero">
          <div className="update-glyph" aria-hidden="true">
            <DownloadIcon />
          </div>
          <div className="update-hero-copy">
            <span className="update-kicker">
              {update.source === 'github' ? 'New GitHub release' : 'A newer version is available'}
            </span>
            <h3>
              JsSandbox <span>{latest}</span>
            </h3>
            <p>
              You are running {update.currentVersion}. Download the latest build to pick up the
              newest fixes and features.
            </p>
          </div>
        </div>

        <div className="update-versions">
          <div>
            <span>Current</span>
            <strong>{update.currentVersion}</strong>
          </div>
          <span className="update-arrow" aria-hidden="true">
            →
          </span>
          <div>
            <span>Latest</span>
            <strong>{latest}</strong>
          </div>
          {update.publishedAt && (
            <div className="update-date">
              <span>Published</span>
              <strong>{update.publishedAt}</strong>
            </div>
          )}
        </div>

        {update.notes && (
          <div className="update-notes-wrap">
            <span className="update-section-label">What’s new</span>
            <div className="update-notes">{update.notes}</div>
          </div>
        )}

        {installing && (
          <div className="update-progress">
            <div className="update-progress-track">
              <span
                className={`update-progress-bar ${percent > 0 ? '' : 'is-indeterminate'}`}
                style={percent > 0 ? { width: `${percent}%` } : undefined}
              />
            </div>
            <span className="update-progress-label">
              {percent > 0
                ? `${percent}%${transferred ? ` · ${transferred}${total ? ` of ${total}` : ''}` : ''}`
                : 'Starting download…'}
            </span>
          </div>
        )}

        {error && <p className="update-warning">{error}</p>}

        <p className="update-footnote">
          Your tabs, snippets, settings and workspace stay on this machine.{' '}
          {update.autoInstall
            ? 'JsSandbox downloads the installer over HTTPS, verifies its SHA-256 checksum and opens it; the app closes so the installer can replace it.'
            : 'The download opens in your browser; the installer is not run automatically.'}
          {update.releaseUrl && update.releaseUrl !== update.url && (
            <>
              {' '}
              You can also{' '}
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  if (update.releaseUrl) void window.jssandbox.openExternal(update.releaseUrl)
                }}
              >
                view the release page
              </button>
              .
            </>
          )}
        </p>

        {!hasDownload && (
          <p className="update-warning">
            This release did not include a download URL. Check the release page or ask the
            distributor for the installer.
          </p>
        )}
      </div>
    </Modal>
  )
}
