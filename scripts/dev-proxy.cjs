#!/usr/bin/env node
/**
 * Local API proxy for Expo web development.
 *
 * aofeine's backend answers CORS preflight with HTTP 500, so the browser
 * cannot call it directly. This mirrors the Vue app's Vite/Nginx proxy:
 * route /api and /auth-server to the platform selected by x-aofei-platform.
 *
 * Usage: npm run proxy   (defaults to http://localhost:5320)
 */
const http = require('http')
const https = require('https')

const PORT = Number(process.env.API_PROXY_PORT || 5320)
const TARGETS = {
  oam: 'https://gfgj.aofeine.com',
  charging: 'https://public.aofeine.com',
}

function corsHeaders(request) {
  return {
    'Access-Control-Allow-Origin': request.headers.origin || '*',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers':
      request.headers['access-control-request-headers'] ||
      'authorization,content-type,x-aofei-platform',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

const server = http.createServer((req, res) => {
  const cors = corsHeaders(req)

  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors)
    res.end()
    return
  }

  const platform = req.headers['x-aofei-platform'] === 'charging' ? 'charging' : 'oam'
  const target = new URL(TARGETS[platform])
  const headers = { ...req.headers, host: target.host }

  const upstream = https.request(
    {
      hostname: target.hostname,
      port: 443,
      path: req.url,
      method: req.method,
      headers,
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode || 502, {
        ...upstreamRes.headers,
        ...cors,
      })
      upstreamRes.pipe(res)
    }
  )

  upstream.on('error', (error) => {
    if (!res.headersSent) {
      res.writeHead(502, { ...cors, 'Content-Type': 'application/json; charset=utf-8' })
    }
    res.end(JSON.stringify({ code: -1, msg: `API proxy failed: ${error.message}` }))
  })

  req.on('aborted', () => upstream.destroy())
  req.pipe(upstream)
})

server.listen(PORT, () => {
  console.log(`[api-proxy] http://localhost:${PORT} -> ${TARGETS.oam} / ${TARGETS.charging}`)
})
