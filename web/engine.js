// Runs the check-up: on the server when there is one, otherwise the same Python code inside the browser.

async function answer(response) {
  if (response.ok) return response
  const { error } = await response.json().catch(() => ({}))
  throw new Error(error ?? 'The server could not check this file.')
}

async function onServer(file) {
  const send = () => {
    const body = new FormData()
    body.append('file', file)
    return { method: 'POST', body }
  }
  const [report, csv] = await Promise.all([
    fetch('api/report', send()).then(answer).then((r) => r.json()),
    fetch('api/clean', send()).then(answer).then((r) => r.text()),
  ])
  return { ...report, csv }
}

let worker
async function inBrowser(file) {
  worker ??= new Worker('worker.js', { type: 'module' })
  const data = await file.arrayBuffer()
  return new Promise((resolve, reject) => {
    const fail = (message) => {
      worker.terminate()
      worker = undefined // The next try starts afresh.
      reject(new Error(message))
    }
    worker.onmessage = ({ data }) => (data.error ? reject(new Error(data.error)) : data.broken ? fail(data.broken) : resolve(JSON.parse(data.result)))
    worker.onerror = () => fail('Python could not be loaded. Check your internet connection and try again.')
    worker.postMessage(data, [data])
  })
}

export const isServer = document.body.dataset.engine === 'server'
export const check = isServer ? onServer : inBrowser
