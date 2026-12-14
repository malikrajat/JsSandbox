import net from 'node:net'

let socket: net.Socket | null = null
let connected = false
let closed = false
let buffer = ''

export function connectRunner(): Promise<void> {
  const port = Number(process.env.JSSANDBOX_PORT)
  const token = process.env.JSSANDBOX_TOKEN ?? ''

  return new Promise((resolve, reject) => {
    if (!Number.isFinite(port) || port <= 0 || port > 65535) {
      reject(new Error('No runner port was provided.'))
      return
    }

    const client = net.connect({ host: '127.0.0.1', port }, () => {
      socket = client
      connected = true
      delete process.env.JSSANDBOX_TOKEN
      client.write(`${JSON.stringify({ type: 'hello', token })}\n`)
      resolve()
    })

    client.setEncoding('utf8')
    client.on('data', (chunk: string) => {
      buffer += chunk
      // The runner only receives cancel acknowledgements on this channel. Keep
      // the reader alive so backpressure cannot build up.
      const newline = buffer.lastIndexOf('\n')
      if (newline >= 0) buffer = buffer.slice(newline + 1)
    })
    client.on('error', (error) => {
      if (!connected) reject(error)
    })
    client.on('close', () => {
      closed = true
      socket = null
      process.exit(0)
    })
  })
}

export function send(message: Record<string, unknown>): void {
  if (!socket || closed) {
    process.exit(0)
    return
  }
  try {
    socket.write(`${JSON.stringify(message)}\n`)
  } catch {
    process.exit(0)
  }
}
