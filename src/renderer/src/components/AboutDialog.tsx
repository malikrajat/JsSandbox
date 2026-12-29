import { useEffect, useState } from 'react'
import type { AppInfo } from '../../../shared/types'
import { DEVELOPER } from '../developer'
import { PROJECT_SPONSOR_URL } from '../lib/project'
import { DownloadIcon, ExternalLinkIcon, HeartIcon, LogoMark, MailIcon } from './icons'
import { Modal } from './Modal'

export type AboutTab = 'jssandbox' | 'developer' | 'references'

interface AboutDialogProps {
  open: boolean
  initialTab?: AboutTab
  appInfo: AppInfo | null
  onClose: () => void
}

const FEATURES = [
  {
    title: 'Instant JavaScript',
    description:
      'Run JavaScript, TypeScript, JSX and TSX as you type, with results in milliseconds.'
  },
  {
    title: 'Browser & Node.js',
    description: 'Mix Node APIs with a real DOM, or switch to a fully interactive browser preview.'
  },
  {
    title: 'Real npm packages',
    description:
      'Install packages in the current workspace and get declarations, completions and types.'
  },
  {
    title: 'Live diagnostics',
    description:
      'Error Lens-style inline messages, Monaco squiggles and TypeScript feedback while you type.'
  },
  {
    title: 'AI assistant',
    description:
      'Bring your own key for 40+ OpenAI- and Anthropic-compatible providers. Your code and keys never go through a JsSandbox server.'
  },
  {
    title: 'Made to fit',
    description:
      'Twenty themes, configurable typography, Prettier formatting, Vim keys and a resizable workspace.'
  }
]

const TABS: Array<{ id: AboutTab; label: string }> = [
  { id: 'jssandbox', label: 'JsSandbox' },
  { id: 'developer', label: 'Developer & hire' },
  { id: 'references', label: 'References' }
]

function openExternal(url: string) {
  void window.jssandbox.openExternal(url).catch((error) => {
    console.error('Could not open link', error)
  })
}

export function AboutDialog({
  open,
  initialTab = 'jssandbox',
  appInfo,
  onClose
}: AboutDialogProps) {
  const [tab, setTab] = useState<AboutTab>(initialTab)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (open) {
      setTab(initialTab)
      setCopied(false)
    }
  }, [open, initialTab])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(timer)
  }, [copied])

  if (!open) return null

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(DEVELOPER.email)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Modal
      title="About JsSandbox"
      subtitle="A free, local-first JavaScript playground — and the engineer behind it."
      className="modal-about"
      onClose={onClose}
      footer={
        <div className="about-footer">
          <span>JsSandbox is free and open source under the MIT License.</span>
          <span className="about-footer-author">
            Built by{' '}
            <button
              type="button"
              className="link-button"
              onClick={() => openExternal(DEVELOPER.website)}
            >
              {DEVELOPER.name}
            </button>
          </span>
        </div>
      }
    >
      <div className="about-tabs" role="tablist" aria-label="About sections">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            className={`about-tab ${tab === entry.id ? 'is-active' : ''}`}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === 'jssandbox' && (
        <div className="about-view">
          <section className="about-app-hero">
            <LogoMark width={72} height={72} className="about-logo" />
            <div className="about-app-copy">
              <div className="about-app-title">
                <h3>JsSandbox</h3>
                <span className="about-version">v{appInfo?.version ?? '—'}</span>
              </div>
              <p>
                A desktop JavaScript playground with instant evaluation, real npm packages and
                TypeScript intelligence. No account, no subscription, no telemetry.
              </p>
              <div className="about-badges">
                <span>Free</span>
                <span>MIT licensed</span>
                <span>Local-first</span>
                <span>Bring your own AI key</span>
              </div>
            </div>
          </section>

          <div className="about-feature-grid">
            {FEATURES.map((feature) => (
              <div className="about-feature" key={feature.title}>
                <strong>{feature.title}</strong>
                <p>{feature.description}</p>
              </div>
            ))}
          </div>

          <section className="about-sponsor">
            <span className="about-sponsor-icon" aria-hidden="true">
              <HeartIcon width={17} height={17} />
            </span>
            <div className="about-sponsor-copy">
              <h4>Sponsor JsSandbox on GitHub</h4>
              <p>
                JsSandbox is free and MIT-licensed. If it saves you time, consider sponsoring its
                development on GitHub Sponsors — every contribution helps keep it going.
              </p>
              <div className="about-sponsor-actions">
                <button
                  type="button"
                  className="sponsor-button"
                  onClick={() => openExternal(PROJECT_SPONSOR_URL)}
                  title="Open GitHub Sponsors"
                >
                  <HeartIcon className="sponsor-heart-icon" />
                  <span>Sponsor on GitHub</span>
                  <ExternalLinkIcon />
                </button>
              </div>
            </div>
          </section>

          <section className="about-made-by">
            <img src={DEVELOPER.photo} alt={DEVELOPER.name} className="about-made-photo" />
            <div>
              <span className="about-kicker">Designed and built by</span>
              <h3>{DEVELOPER.name}</h3>
              <p>{DEVELOPER.role}</p>
            </div>
            <div className="about-made-actions">
              <button
                type="button"
                className="primary-button small"
                onClick={() => setTab('developer')}
              >
                Developer &amp; hire
              </button>
              <button
                type="button"
                className="ghost-button small"
                onClick={() => setTab('references')}
              >
                References
              </button>
            </div>
          </section>

          <div className="about-runtime">
            <span>Tauri {appInfo?.tauri ?? '—'}</span>
            <span>Node.js {appInfo?.node ?? '—'}</span>
            <span>WebView {appInfo?.webview ?? '—'}</span>
            <span>{appInfo?.platform ?? '—'}</span>
          </div>
        </div>
      )}

      {tab === 'developer' && (
        <div className="about-view">
          <section className="developer-hero">
            <img src={DEVELOPER.photo} alt={DEVELOPER.name} className="developer-photo" />
            <div className="developer-head">
              <span className="availability-chip">
                <span className="availability-dot" />
                {DEVELOPER.availability}
              </span>
              <h3>{DEVELOPER.name}</h3>
              <p className="developer-role">
                {DEVELOPER.headline} · {DEVELOPER.role}
              </p>
              <p className="developer-location">{DEVELOPER.location}</p>
              <p className="developer-bio">{DEVELOPER.bio}</p>
              <div className="developer-cta">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() =>
                    openExternal(
                      `mailto:${DEVELOPER.email}?subject=${encodeURIComponent(
                        'Project inquiry from JsSandbox'
                      )}`
                    )
                  }
                >
                  <MailIcon />
                  Contact Rajat
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => openExternal(DEVELOPER.website)}
                >
                  <ExternalLinkIcon />
                  rajatmalik.dev
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => openExternal(DEVELOPER.resume)}
                >
                  <DownloadIcon />
                  Resume
                </button>
              </div>
            </div>
          </section>

          <div className="developer-stats">
            {DEVELOPER.stats.map((stat) => (
              <div key={stat.label}>
                <strong>{stat.value}</strong>
                <span>{stat.label}</span>
              </div>
            ))}
          </div>

          <section className="developer-section">
            <div className="developer-section-head">
              <span className="about-kicker">The short version</span>
              <h4>15+ years of building products that hold up in production.</h4>
            </div>
            <p>{DEVELOPER.intro}</p>
            <p>{DEVELOPER.focus}</p>
          </section>

          <section className="developer-section">
            <div className="developer-section-head">
              <span className="about-kicker">How I can help</span>
              <h4>Architecture, performance and delivery — hands-on.</h4>
            </div>
            <div className="developer-service-grid">
              {DEVELOPER.services.map((service) => (
                <div className="developer-service" key={service.title}>
                  <strong>{service.title}</strong>
                  <p>{service.description}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="developer-hire">
            <div className="developer-hire-copy">
              <span className="about-kicker">For recruiters &amp; project managers</span>
              <h4>Looking for a senior frontend lead?</h4>
              <p>{DEVELOPER.nextRole}</p>
              <p className="developer-response">
                <span>{DEVELOPER.responseTime}</span>
                <button type="button" className="link-button" onClick={() => void copyEmail()}>
                  {copied ? 'Email copied' : DEVELOPER.email}
                </button>
              </p>
            </div>
            <dl className="developer-facts">
              {DEVELOPER.roleFit.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="developer-section">
            <div className="developer-section-head">
              <span className="about-kicker">Find me online</span>
              <h4>Portfolio, code and writing.</h4>
            </div>
            <div className="developer-links">
              {DEVELOPER.links.map((link) => (
                <button
                  key={link.label}
                  type="button"
                  className="developer-link"
                  onClick={() => openExternal(link.url)}
                >
                  <span>
                    <strong>{link.label}</strong>
                    <small>{link.detail}</small>
                  </span>
                  <ExternalLinkIcon />
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'references' && (
        <div className="about-view">
          <div className="references-intro">
            <span className="about-kicker">References</span>
            <h3>Feedback from the people Rajat has worked with.</h3>
            <p>
              Selected recommendations from engineering managers, product owners and project
              managers, published at{' '}
              <button
                type="button"
                className="link-button"
                onClick={() => openExternal(`${DEVELOPER.website}#testimonials`)}
              >
                rajatmalik.dev
              </button>
              .
            </p>
          </div>

          <div className="reference-grid">
            {DEVELOPER.references.map((reference) => (
              <blockquote className="reference-card" key={reference.name}>
                <p>“{reference.quote}”</p>
                <footer>
                  <strong>{reference.name}</strong>
                  <span>{reference.role}</span>
                </footer>
              </blockquote>
            ))}
          </div>

          <div className="references-cta">
            <div>
              <strong>Hiring for a senior frontend role?</strong>
              <p>Share the role details and Rajat will reply with a straight answer.</p>
            </div>
            <button
              type="button"
              className="primary-button"
              onClick={() =>
                openExternal(
                  `mailto:${DEVELOPER.email}?subject=${encodeURIComponent(
                    'Role details from JsSandbox'
                  )}`
                )
              }
            >
              <MailIcon />
              Email Rajat
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
