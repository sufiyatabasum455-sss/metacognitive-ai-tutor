/* Cloudflare Worker entry for METACOGNITIVE AI TUTOR.
   Serves the built React app from static assets and all API routes with D1. */
import { initDb, ensureSchema } from './db.js'
import { seedDemo } from './seed.js'
import { handleApi } from './app.js'

let booted = null

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (url.pathname.startsWith('/api/')) {
      initDb(env.DB)
      if (!booted) {
        booted = (async () => {
          await ensureSchema()
          await seedDemo()
        })().catch((err) => {
          booted = null
          throw err
        })
      }
      try {
        await booted
      } catch (err) {
        console.error('[boot]', err?.stack || err)
        return new Response(JSON.stringify({ error: 'Server is not ready. Try again.' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        })
      }
      return handleApi(request, url)
    }

    const res = await env.ASSETS.fetch(request)
    if (res.status === 404 && (request.method === 'GET' || request.method === 'HEAD')) {
      const fallback = new URL('/index.html', url)
      return env.ASSETS.fetch(new Request(fallback.toString(), { method: request.method, headers: request.headers }))
    }
    return res
  },
}
