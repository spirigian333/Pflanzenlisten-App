// Einstieg für Vercel: Der Express-Server läuft dort als Funktion für alle /api/…-Adressen
// (siehe vercel.json). Lokal wird stattdessen server/index.ts gestartet.
import app from '../server/app'

export default app
