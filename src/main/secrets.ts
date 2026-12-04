import { app, safeStorage } from 'electron'
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

interface SecretRecord {
  value: string
  encrypted: boolean
}

type SecretFile = Record<string, SecretRecord>

function secretsPath(): string {
  return join(app.getPath('userData'), 'secrets.json')
}

async function readSecrets(): Promise<SecretFile> {
  try {
    const raw = await readFile(secretsPath(), 'utf8')
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as SecretFile) : {}
  } catch {
    return {}
  }
}

async function writeSecrets(secrets: SecretFile): Promise<void> {
  const path = secretsPath()
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.tmp`
  await writeFile(temporary, `${JSON.stringify(secrets, null, 2)}\n`, 'utf8')
  try {
    await chmod(temporary, 0o600)
  } catch {
    // Windows does not use POSIX permissions.
  }
  await rename(temporary, path)
  try {
    await chmod(path, 0o600)
  } catch {
    // Ignore permission errors on platforms that do not support them.
  }
}

export async function setSecret(name: string, value: string): Promise<void> {
  const secrets = await readSecrets()
  const encrypted = safeStorage.isEncryptionAvailable()
  secrets[name] = {
    value: encrypted ? safeStorage.encryptString(value).toString('base64') : value,
    encrypted
  }
  await writeSecrets(secrets)
}

export async function getSecret(name: string): Promise<string | null> {
  const secrets = await readSecrets()
  const record = secrets[name]
  if (!record || typeof record.value !== 'string') return null
  if (!record.encrypted) return record.value
  try {
    return safeStorage.decryptString(Buffer.from(record.value, 'base64'))
  } catch {
    return null
  }
}

export async function hasSecret(name: string): Promise<boolean> {
  return (await getSecret(name)) !== null
}

export async function clearSecret(name: string): Promise<void> {
  const secrets = await readSecrets()
  if (!(name in secrets)) return
  delete secrets[name]
  await writeSecrets(secrets)
}
