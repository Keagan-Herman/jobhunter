import { Worker } from 'node:worker_threads'
import path from 'node:path'

export function extractPdfText(buffer: Uint8Array, timeoutMs = 12000): Promise<string> {
  return new Promise((resolve, reject) => {
    const workerPath = path.join(process.cwd(), 'lib', 'pdf-worker.mjs')

    // Transfer ownership of the underlying ArrayBuffer to avoid copying
    const transferBuffer = buffer.buffer.slice(0)
    const worker = new Worker(workerPath, {
      workerData: { buffer: transferBuffer },
      transferList: [transferBuffer],
    })

    const timer = setTimeout(() => {
      worker.terminate()
      reject(new Error('PDF parsing timed out after ' + timeoutMs + 'ms'))
    }, timeoutMs)

    worker.on('message', (msg: { success: boolean; text?: string; error?: string }) => {
      clearTimeout(timer)
      if (msg.success) {
        resolve(msg.text ?? '')
      } else {
        reject(new Error(msg.error ?? 'PDF extraction failed'))
      }
    })

    worker.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })

    worker.on('exit', (code) => {
      // Only reject on non-zero exit — normal exit after message is fine
      if (code !== 0) {
        clearTimeout(timer)
        reject(new Error('PDF worker exited unexpectedly (code ' + code + ')'))
      }
    })
  })
}
