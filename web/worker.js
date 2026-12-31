// Python in the browser. It works in the background, so the page never freezes.
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs'

const FILES = ['__init__.py', 'table.py', 'report.py', 'clean.py']

async function start() {
  const python = await loadPyodide()
  python.FS.mkdir('datapulse')
  await Promise.all(FILES.map(async (name) => {
    const response = await fetch(`datapulse/${name}`)
    if (!response.ok) throw new Error(`${name} is missing`)
    python.FS.writeFile(`datapulse/${name}`, await response.text())
  }))
  python.runPython(`
import json, sys
sys.path.insert(0, ".")
from datapulse import DataError, check

def answer(data):
    try:
        return json.dumps({"result": check(data.to_bytes())})
    except DataError as error:
        return json.dumps({"error": str(error)})
`)
  return python.globals.get('answer')
}

const ready = start()
ready.catch(() => {}) // Reported with the first file.

onmessage = async ({ data }) => {
  try {
    const { result, error } = JSON.parse((await ready)(new Uint8Array(data)))
    postMessage(error ? { error } : { result: JSON.stringify(result) })
  } catch {
    postMessage({ broken: 'The check-up stopped. Check your internet connection and try again.' })
  }
}
