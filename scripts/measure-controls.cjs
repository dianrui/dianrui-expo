/* Measure rendered control sizes in the running dev page (CDP). */
const http = require('node:http')
const WebSocket = require('ws')

const PORT = Number(process.argv[2] || 9222)
const NEEDLE = process.argv[3] || '8093'
const EXPR = `JSON.stringify(
  Array.from(document.querySelectorAll('[role=button], button'))
    .map((el) => { const r = el.getBoundingClientRect(); return { t: (el.innerText || '').trim().slice(0, 10), h: Math.round(r.height), w: Math.round(r.width) } })
    .filter((x) => x.t && x.h > 0)
    .slice(0, 14)
)`

function getJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = ''
        res.on('data', (chunk) => (data += chunk))
        res.on('end', () => resolve(JSON.parse(data)))
      })
      .on('error', reject)
  })
}

;(async () => {
  const targets = await getJson(`http://127.0.0.1:${PORT}/json/list`)
  const page = targets.find((t) => t.type === 'page' && t.url.includes(NEEDLE))
  if (!page) {
    console.log('page not found')
    return
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  ws.on('open', () => {
    ws.send(
      JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression: EXPR, returnByValue: true },
      })
    )
  })
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw)
    if (msg.id === 1) {
      console.log(msg.result.result.value)
      ws.close()
    }
  })
})()
