import type { AiChatRequest } from '../../../shared/types'
import { REDACTED } from './redact'

export interface SecretFinding {
  label: string
  count: number
}

export interface RedactionSummary {
  findings: SecretFinding[]
  total: number
}

export interface RedactedAiRequest extends RedactionSummary {
  request: AiChatRequest
}

interface SecretRule {
  label: string
  pattern: RegExp
  replacement?: (match: string, groups: string[]) => string
}

const SECRET_RULES: SecretRule[] = [
  {
    label: 'Private key',
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g
  },
  {
    label: 'Provider API key',
    pattern: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}\b/g
  },
  {
    label: 'GitHub token',
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g
  },
  {
    label: 'AWS access key',
    pattern: /\bAKIA[0-9A-Z]{16}\b/g
  },
  {
    label: 'Slack token',
    pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g
  },
  {
    label: 'Google API key',
    pattern: /\bAIza[0-9A-Za-z_-]{30,}\b/g
  },
  {
    label: 'JWT',
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g
  },
  {
    label: 'Authorization header',
    pattern: /\b((?:Bearer|Basic)\s+)[A-Za-z0-9._~+/=-]{12,}/g,
    replacement: (_match, groups) => `${groups[0]}${REDACTED}`
  },
  {
    label: 'Credential assignment',
    pattern:
      /\b(password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token)\b(\s*[:=]\s*)(['"])([^'"\s]{4,})\3/gi,
    replacement: (_match, groups) => `${groups[0]}${groups[1]}${groups[2]}${REDACTED}${groups[2]}`
  }
]

function mergeFindings(target: Map<string, number>, findings: SecretFinding[]): void {
  for (const finding of findings) {
    target.set(finding.label, (target.get(finding.label) ?? 0) + finding.count)
  }
}

export function redactSecrets(
  text: string,
  envSecrets: string[] = []
): { text: string } & RedactionSummary {
  let result = text
  const counts = new Map<string, number>()

  for (const rule of SECRET_RULES) {
    let count = 0
    result = result.replace(rule.pattern, (...args: unknown[]) => {
      count += 1
      const match = String(args[0])
      const groups = args.slice(1, -2).map((value) => String(value ?? ''))
      return rule.replacement ? rule.replacement(match, groups) : REDACTED
    })
    if (count > 0) counts.set(rule.label, (counts.get(rule.label) ?? 0) + count)
  }

  const values = [...new Set(envSecrets.filter((value) => value.length >= 3))].sort(
    (left, right) => right.length - left.length
  )
  for (const secret of values) {
    const parts = result.split(secret)
    if (parts.length > 1) {
      counts.set('Environment secret', (counts.get('Environment secret') ?? 0) + parts.length - 1)
      result = parts.join(REDACTED)
    }
  }

  const findings = [...counts.entries()].map(([label, count]) => ({ label, count }))
  return {
    text: result,
    findings,
    total: findings.reduce((sum, finding) => sum + finding.count, 0)
  }
}

export function summarizeRedactions(results: RedactionSummary[]): RedactionSummary {
  const counts = new Map<string, number>()
  for (const result of results) mergeFindings(counts, result.findings)
  const findings = [...counts.entries()].map(([label, count]) => ({ label, count }))
  return {
    findings,
    total: findings.reduce((sum, finding) => sum + finding.count, 0)
  }
}

export function redactAiRequest(
  request: AiChatRequest,
  envSecrets: string[] = []
): RedactedAiRequest {
  const results: RedactionSummary[] = []
  let system = request.system
  if (typeof system === 'string') {
    const redacted = redactSecrets(system, envSecrets)
    system = redacted.text
    results.push(redacted)
  }
  const messages = request.messages.map((message) => {
    const redacted = redactSecrets(message.content, envSecrets)
    results.push(redacted)
    return { ...message, content: redacted.text }
  })
  const summary = summarizeRedactions(results)
  return {
    request: {
      ...request,
      system,
      messages
    },
    ...summary
  }
}
