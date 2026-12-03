import { workerData, parentPort } from 'node:worker_threads'
import { extractText } from 'unpdf'

try {
  const buffer = new Uint8Array(workerData.buffer)
  const { text } = await extractText(buffer, { mergePages: true })
  parentPort.postMessage({ success: true, text: text ?? '' })
} catch (err) {
  parentPort.postMessage({ success: false, error: err instanceof Error ? err.message : String(err) })
}
