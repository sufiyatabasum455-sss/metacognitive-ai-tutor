/* Runs the API and the Vite dev server together. */
import { spawn } from 'node:child_process'

const children = []

function start(name, command, args, env = process.env) {
  const child = spawn(command, args, { stdio: 'inherit', env })
  child.on('exit', (code) => {
    console.log(`[dev] ${name} exited with code ${code}`)
    shutdown()
  })
  children.push(child)
}

function shutdown() {
  for (const c of children) {
    if (!c.killed) c.kill()
  }
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

start('api', process.execPath, ['server/index.js'], { ...process.env, PORT: process.env.API_PORT || '5174' })
start('vite', process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5173', '--strictPort'])
