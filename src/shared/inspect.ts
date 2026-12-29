import type { InspectEntry, InspectNode } from './types'

interface InspectOptions {
  maxNodes?: number
  maxEntries?: number
  maxDepth?: number
  maxPreview?: number
}

const DEFAULT_OPTIONS: Required<InspectOptions> = {
  maxNodes: 220,
  maxEntries: 60,
  maxDepth: 8,
  maxPreview: 160
}

const CUSTOM_SYMBOL = Symbol.for('jssandbox.inspect')
const NODE_CUSTOM_SYMBOL = Symbol.for('nodejs.util.inspect.custom')

function clip(text: string, max: number): string {
  const singleLine = text.replace(/\s+/g, ' ').trim()
  return singleLine.length > max ? `${singleLine.slice(0, max - 1)}…` : singleLine
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function constructorName(value: object): string {
  try {
    const name = (value as { constructor?: { name?: string } }).constructor?.name
    return name && name !== 'Object' ? name : ''
  } catch {
    return ''
  }
}

function safeString(value: unknown): string {
  try {
    return String(value)
  } catch {
    return '[Unprintable]'
  }
}

/**
 * Converts a runtime value into a bounded, JSON-safe tree that the console can
 * expand lazily. Circular references are represented by dedicated leaf nodes so
 * the graph can never recurse forever, and values are only read up to a node
 * budget so logging a huge object cannot freeze a run.
 */
export function inspectValue(value: unknown, options?: InspectOptions): InspectNode {
  const settings = { ...DEFAULT_OPTIONS, ...options }
  let remaining = settings.maxNodes
  const ancestors = new Map<object, string>()

  const take = () => {
    if (remaining <= 0) return false
    remaining -= 1
    return true
  }

  const visit = (current: unknown, depth: number, path: string): InspectNode => {
    if (!take()) {
      return { kind: 'custom', preview: '…', truncated: true }
    }

    if (current === null) return { kind: 'null', preview: 'null' }
    const type = typeof current
    if (type === 'undefined') return { kind: 'undefined', preview: 'undefined' }
    if (type === 'string') {
      return { kind: 'string', preview: clip(JSON.stringify(current), settings.maxPreview) }
    }
    if (type === 'number') {
      const numeric = current as number
      return {
        kind: 'number',
        preview: Object.is(numeric, -0) ? '-0' : String(numeric)
      }
    }
    if (type === 'boolean') return { kind: 'boolean', preview: String(current) }
    if (type === 'bigint') return { kind: 'bigint', preview: `${String(current)}n` }
    if (type === 'symbol') {
      return { kind: 'symbol', preview: clip(safeString(current), settings.maxPreview) }
    }
    if (type === 'function') {
      const fn = current as { name?: string }
      return {
        kind: 'function',
        preview: `[Function${fn.name ? `: ${fn.name}` : ''}]`
      }
    }

    const object = current as object
    if (ancestors.has(object)) {
      return {
        kind: 'circular',
        circular: true,
        preview: `[Circular → ${ancestors.get(object) || 'root'}]`
      }
    }
    ancestors.set(object, path)

    try {
      if (current instanceof Error) {
        return {
          kind: 'error',
          preview: clip(`${current.name}: ${current.message}`, settings.maxPreview)
        }
      }
      if (current instanceof Date) {
        return { kind: 'date', preview: safeString(current) }
      }
      if (current instanceof RegExp) {
        return { kind: 'regexp', preview: safeString(current) }
      }
      if (current instanceof Promise) {
        return { kind: 'promise', preview: 'Promise { <pending> }' }
      }
      const nodeLike = current as {
        nodeType?: number
        nodeName?: string
        tagName?: string
        id?: string
        classList?: ArrayLike<string>
      }
      if (typeof nodeLike.nodeType === 'number' && typeof nodeLike.nodeName === 'string') {
        if (nodeLike.nodeType === 1) {
          const id = nodeLike.id ? `#${nodeLike.id}` : ''
          const classes =
            nodeLike.classList && nodeLike.classList.length
              ? `.${Array.from(nodeLike.classList).join('.')}`
              : ''
          return {
            kind: 'node',
            preview: `<${(nodeLike.tagName || 'element').toLowerCase()}${id}${classes}>`
          }
        }
        return { kind: 'node', preview: `[${nodeLike.nodeName}]` }
      }
      if (Array.isArray(current)) {
        if (depth >= settings.maxDepth) {
          return {
            kind: 'array',
            preview: `Array(${current.length})`,
            truncated: true,
            size: current.length
          }
        }
        const entries: InspectEntry[] = []
        const limit = Math.min(current.length, settings.maxEntries)
        for (let index = 0; index < limit; index += 1) {
          entries.push({
            key: String(index),
            value: visit(current[index], depth + 1, `${path}[${index}]`)
          })
        }
        return {
          kind: 'array',
          preview: `Array(${current.length})`,
          size: current.length,
          entries,
          truncated: current.length > limit || remaining <= 0
        }
      }
      if (current instanceof Map) {
        if (depth >= settings.maxDepth) {
          return {
            kind: 'map',
            preview: `Map(${current.size})`,
            truncated: true,
            size: current.size
          }
        }
        const entries: InspectEntry[] = []
        let index = 0
        for (const [key, entryValue] of current.entries()) {
          if (index >= settings.maxEntries) break
          const keyLabel =
            typeof key === 'string'
              ? key
              : typeof key === 'object' && key !== null
                ? `[${constructorName(key) || 'Object'}]`
                : safeString(key)
          entries.push({
            key: keyLabel,
            value: visit(entryValue, depth + 1, `${path}.get(${index})`)
          })
          index += 1
        }
        return {
          kind: 'map',
          preview: `Map(${current.size})`,
          size: current.size,
          entries,
          truncated: current.size > entries.length || remaining <= 0
        }
      }
      if (current instanceof Set) {
        if (depth >= settings.maxDepth) {
          return {
            kind: 'set',
            preview: `Set(${current.size})`,
            truncated: true,
            size: current.size
          }
        }
        const entries: InspectEntry[] = []
        let index = 0
        for (const item of current.values()) {
          if (index >= settings.maxEntries) break
          entries.push({
            key: String(index),
            value: visit(item, depth + 1, `${path}[${index}]`)
          })
          index += 1
        }
        return {
          kind: 'set',
          preview: `Set(${current.size})`,
          size: current.size,
          entries,
          truncated: current.size > entries.length || remaining <= 0
        }
      }
      if (ArrayBuffer.isView(current)) {
        if (current instanceof DataView) {
          return {
            kind: 'typedarray',
            preview: `DataView(${current.byteLength})`,
            size: current.byteLength
          }
        }
        const typed = current as unknown as ArrayLike<number | bigint>
        const limit = Math.min(typed.length, settings.maxEntries)
        const entries: InspectEntry[] = []
        for (let index = 0; index < limit; index += 1) {
          entries.push({
            key: String(index),
            value: visit(typed[index], depth + 1, `${path}[${index}]`)
          })
        }
        return {
          kind: 'typedarray',
          preview: `${constructorName(current) || 'TypedArray'}(${typed.length})`,
          size: typed.length,
          entries,
          truncated: typed.length > limit
        }
      }
      if (current instanceof ArrayBuffer) {
        return {
          kind: 'typedarray',
          preview: `ArrayBuffer(${current.byteLength})`,
          size: current.byteLength
        }
      }

      const customFormatter =
        (object as Record<symbol, unknown>)[CUSTOM_SYMBOL] ??
        (object as Record<symbol, unknown>)[NODE_CUSTOM_SYMBOL]
      let customPreview: string | undefined
      if (typeof customFormatter === 'function') {
        try {
          const formatted = (
            customFormatter as (depth: number, options: unknown, inspect: unknown) => unknown
          ).call(object, depth, {}, () => '')
          if (typeof formatted === 'string') customPreview = clip(formatted, settings.maxPreview)
        } catch {
          customPreview = undefined
        }
      }

      const keys = Object.keys(object)
      const entries: InspectEntry[] = []
      let skippedGetters = 0
      const limit = Math.min(keys.length, settings.maxEntries)
      for (let index = 0; index < limit; index += 1) {
        const key = keys[index]
        let entryValue: unknown
        try {
          entryValue = (object as Record<string, unknown>)[key]
        } catch (error) {
          skippedGetters += 1
          entries.push({
            key,
            value: {
              kind: 'custom',
              preview: `[Thrown: ${error instanceof Error ? error.message : safeString(error)}]`
            }
          })
          continue
        }
        entries.push({
          key,
          value: visit(entryValue, depth + 1, path ? `${path}.${key}` : key)
        })
      }
      const name = constructorName(object)
      const kind = customPreview !== undefined ? 'custom' : 'object'
      return {
        kind,
        preview:
          customPreview ??
          `${name || (isPlainObject(object) ? 'Object' : 'Object')}${
            keys.length
              ? ` { ${keys.slice(0, 4).join(', ')}${keys.length > 4 ? ', …' : ''} }`
              : ' {}'
          }`,
        entries,
        truncated: keys.length > limit || skippedGetters > 0 || remaining <= 0,
        custom: customPreview !== undefined
      }
    } catch (error) {
      return {
        kind: 'custom',
        preview: `[Uninspectable: ${error instanceof Error ? error.message : safeString(error)}]`
      }
    } finally {
      ancestors.delete(object)
    }
  }

  return visit(value, 0, '')
}

function isInspectable(value: unknown): boolean {
  if (value === null) return false
  const type = typeof value
  return type === 'object' || type === 'function'
}

/** Builds the console value tree for one log call. Primitive-only logs stay text. */
export function inspectConsoleArgs(args: unknown[]): InspectNode | undefined {
  if (!args.some(isInspectable)) return undefined
  if (args.length === 1) return inspectValue(args[0])
  return {
    kind: 'group',
    preview: `${args.length} arguments`,
    entries: args.map((arg, index) => ({
      key: `arg ${index}`,
      value: inspectValue(arg)
    }))
  }
}

/** Applies secret redaction to every preview string in a value tree. */
export function redactInspectNode(
  node: InspectNode,
  redact: (text: string) => string
): InspectNode {
  return {
    ...node,
    preview: redact(node.preview),
    entries: node.entries?.map((entry) => ({
      key: redact(entry.key),
      value: redactInspectNode(entry.value, redact)
    }))
  }
}
