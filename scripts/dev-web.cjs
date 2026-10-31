#!/usr/bin/env node
/**
 * Starts the local API proxy and Expo web together.
 * Usage: npm run dev:web
 */
const { spawn } = require('child_process')
const path = require('path')

const proxy = spawn(process.execPath, [path.join(__dirname, 'dev-proxy.cjs')], {
  stdio: 'inherit',
  env: process.env,
})

const expo = spawn('npx', ['expo', 'start', '--web'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    NODE_OPTIONS: process.env.NODE_OPTIONS || '--max-old-space-size=6144',
    EXPO_PUBLIC_API_ORIGIN:
      process.env.EXPO_PUBLIC_API_ORIGIN || 'http://localhost:5320',
  },
})

function stop(code) {
  if (!proxy.killed) proxy.kill()
  if (!expo.killed) expo.kill()
  process.exit(code ?? 0)
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
expo.on('exit', (code) => stop(code ?? 0))
