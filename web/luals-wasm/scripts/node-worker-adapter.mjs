import { parentPort } from 'node:worker_threads'

const queued = []
globalThis.postMessage = (message) => parentPort.postMessage(message)
parentPort.on('message', (data) => {
  if (globalThis.onmessage) globalThis.onmessage({ data })
  else queued.push(data)
})

await import('../build/browser/luals-worker.js')
for (const data of queued) globalThis.onmessage({ data })
