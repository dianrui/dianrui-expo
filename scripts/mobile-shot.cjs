#!/usr/bin/env node
/**
 * 手机视口截图工具（开发自检用）。
 *
 * 用法：
 *   node scripts/mobile-shot.cjs <url> <out.png> [width] [height] [clickLabel]
 *
 * `clickLabel` 可选：加载完成后点击带该 `aria-label` 的元素（验证抽屉、弹层等交互态）。
 *
 * 通过 Chrome DevTools Protocol 设置真实的移动视口（含 devicePixelRatio=2、
 * 移动 UA），比 `--window-size` 更接近手机浏览器，并会打印页面横向溢出指标。
 */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')
const WebSocket = require('ws')

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
]

const [, , urlArg, outArg, widthArg, heightArg, clickLabel] = process.argv
if (!urlArg || !outArg) {
  console.error('用法：node scripts/mobile-shot.cjs <url> <out.png> [width] [height]')
  process.exit(1)
}

const url = urlArg
const out = path.resolve(outArg)
const width = Number(widthArg) || 390
const height = Number(heightArg) || 844
const port = 9400 + Math.floor(Math.random() * 300)

const chrome = CHROME_CANDIDATES.find((candidate) => fs.existsSync(candidate))
if (!chrome) {
  console.error('未找到 Chrome / Edge，请先安装。')
  process.exit(1)
}

const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dianrui-shot-'))

const child = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ],
  { stdio: 'ignore' }
)

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForChrome() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (response.ok) return
    } catch {
      /* keep waiting */
    }
    await sleep(250)
  }
  throw new Error('Chrome 调试端口没有就绪')
}

async function openTarget() {
  const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
    method: 'PUT',
  })
  return response.json()
}

function createClient(wsUrl) {
  const socket = new WebSocket(wsUrl)
  const pending = new Map()
  let id = 0

  const ready = new Promise((resolve, reject) => {
    socket.once('open', resolve)
    socket.once('error', reject)
  })

  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString())
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) reject(new Error(message.error.message))
      else resolve(message.result)
    }
  })

  return {
    ready,
    send(method, params = {}) {
      id += 1
      const messageId = id
      return new Promise((resolve, reject) => {
        pending.set(messageId, { resolve, reject })
        socket.send(JSON.stringify({ id: messageId, method, params }))
      })
    },
    close() {
      socket.close()
    },
  }
}

async function main() {
  await waitForChrome()
  const target = await openTarget()
  const client = createClient(target.webSocketDebuggerUrl)
  await client.ready

  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: true,
  })
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await client.send('Emulation.setUserAgentOverride', {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 ' +
      '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  })

  await client.send('Page.navigate', { url })
  await sleep(6000)

  if (clickLabel) {
    await client.send('Runtime.evaluate', {
      expression: `(() => {
        const el = document.querySelector('[aria-label="${clickLabel}"]')
        if (el) { el.click(); return 'clicked' }
        return 'not-found'
      })()`,
      returnByValue: true,
    })
    await sleep(900)
  }

  const metrics = await client.send('Runtime.evaluate', {
    expression: `JSON.stringify({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      title: document.title,
      rootText: document.body.innerText.slice(0, 120)
    })`,
    returnByValue: true,
  })

  const screenshot = await client.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  })

  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, Buffer.from(screenshot.data, 'base64'))

  console.log(metrics.result.value)
  console.log(`saved ${out}`)

  client.close()
  child.kill()
}

main()
  .catch((error) => {
    console.error(error)
    child.kill()
    process.exitCode = 1
  })
  .finally(() => {
    setTimeout(() => {
      try {
        fs.rmSync(profileDir, { recursive: true, force: true })
      } catch {
        /* ignore */
      }
    }, 1000)
  })
