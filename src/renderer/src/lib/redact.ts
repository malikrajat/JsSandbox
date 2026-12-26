import type { ConsoleEntry, EnvVar } from '../types'

export const REDACTED = '[REDACTED]'

export function secretRedactionList(envVars: EnvVar[]): string[] {
  const values = envVars
    .filter((entry) => entry.enabled && entry.secret && entry.value.length >= 3)
    .map((entry) => entry.value)
  return [...new Set(values)].sort((left, right) => right.length - left.length)
}

export function redactText(text: string, secrets: string[]): string {
  let result = text
  for (const secret of secrets) {
    if (!secret) continue
    if (result.includes(secret)) result = result.split(secret).join(REDACTED)
  }
  return result
}

export function redactEntries(entries: ConsoleEntry[], secrets: string[]): ConsoleEntry[] {
  if (secrets.length === 0) return entries.map((entry) => ({ ...entry }))
  return entries.map((entry) => ({
    ...entry,
    text: redactText(entry.text, secrets),
    title: entry.title ? redactText(entry.title, secrets) : entry.title
  }))
}
