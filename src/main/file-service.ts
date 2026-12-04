import {
  app,
  dialog,
  type BrowserWindow,
  type OpenDialogOptions,
  type SaveDialogOptions
} from 'electron'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import type { OpenFileResult, SaveFileRequest, SaveFileResult } from '../shared/types'

const MAX_FILE_BYTES = 5 * 1024 * 1024

const FILE_FILTERS = [
  {
    name: 'JavaScript and TypeScript',
    extensions: ['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'mts', 'cts']
  },
  { name: 'JSON', extensions: ['json'] },
  { name: 'Text', extensions: ['txt', 'md'] },
  { name: 'All files', extensions: ['*'] }
]

function parentFor(window: BrowserWindow | null): BrowserWindow | undefined {
  return window ?? undefined
}

export async function openTextFile(window: BrowserWindow | null): Promise<OpenFileResult | null> {
  const options: OpenDialogOptions = {
    title: 'Open file',
    buttonLabel: 'Open',
    properties: ['openFile'],
    filters: FILE_FILTERS
  }
  const parent = parentFor(window)
  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || !result.filePaths[0]) return null

  const filePath = result.filePaths[0]
  const info = await stat(filePath)
  if (!info.isFile()) throw new Error('That path is not a file.')
  if (info.size > MAX_FILE_BYTES) {
    throw new Error('That file is larger than 5 MB. Open a smaller snippet.')
  }
  const content = await readFile(filePath, 'utf8')
  return { path: filePath, name: basename(filePath), content }
}

function safeSuggestedName(value: unknown): string {
  if (typeof value !== 'string') return 'snippet.js'
  const cleaned = basename(value.trim()).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').slice(0, 120)
  return cleaned || 'snippet.js'
}

export async function saveTextFile(
  window: BrowserWindow | null,
  request: SaveFileRequest
): Promise<SaveFileResult | null> {
  if (!request || typeof request.content !== 'string') {
    throw new Error('Invalid save request.')
  }
  if (request.content.length > MAX_FILE_BYTES) {
    throw new Error('That snippet is larger than 5 MB and cannot be saved.')
  }

  let target =
    typeof request.path === 'string' && request.path.trim()
      ? request.path.trim()
      : ''

  if (target && !isAbsolute(target)) {
    throw new Error('The save path must be absolute.')
  }

  if (!target) {
    const suggested = safeSuggestedName(request.suggestedName)
    const options: SaveDialogOptions = {
      title: 'Save file',
      buttonLabel: 'Save',
      defaultPath: join(app.getPath('documents'), suggested),
      filters: FILE_FILTERS
    }
    const parent = parentFor(window)
    const result = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return null
    target = result.filePath
  }

  await writeFile(target, request.content, 'utf8')
  return { path: target, name: basename(target) }
}
