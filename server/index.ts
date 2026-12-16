// Lokaler Start der App (npm run dev / npm start). Auf Vercel wird stattdessen api/index.ts verwendet.
import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app } from './app.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.PORT ?? 5174)

if (process.argv.includes('--static')) {
  const dist = path.join(ROOT, 'dist')
  app.use(express.static(dist))
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.listen(PORT, () => {
  const url = process.argv.includes('--static') ? `http://localhost:${PORT}` : 'http://localhost:5173'
  console.log(`Pflanzenliste läuft: ${url}`)
})
