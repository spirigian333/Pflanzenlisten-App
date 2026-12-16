// Passwortschutz für die Online-Version auf Vercel (läuft vor jeder Anfrage, auch für /api).
// Das Passwort steht in der Umgebungsvariable APP_PASSWORT (Vercel → Projekt → Settings → Environment Variables).
// Ohne APP_PASSWORT bleibt die App gesperrt. Benutzername ist beliebig.
// Lokal (npm run dev / npm start) wird diese Datei nicht verwendet.

export const config = {
  matcher: '/:path*',
}

function gleich(a: string, b: string): boolean {
  // Vergleich mit gleicher Laufzeit, damit sich das Passwort nicht erraten lässt
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  return diff === 0
}

export function passwortOk(header: string | null, passwort: string | undefined): boolean {
  if (!passwort || !header?.startsWith('Basic ')) return false
  let klar = ''
  try {
    klar = new TextDecoder().decode(Uint8Array.from(atob(header.slice(6).trim()), (c) => c.charCodeAt(0)))
  } catch {
    return false
  }
  const i = klar.indexOf(':')
  return i >= 0 && gleich(klar.slice(i + 1), passwort)
}

export default function middleware(request: Request): Response | undefined {
  const passwort = process.env.APP_PASSWORT
  if (!passwort) {
    return new Response('Die App ist gesperrt: Auf Vercel ist noch kein APP_PASSWORT eingetragen.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
  if (passwortOk(request.headers.get('authorization'), passwort)) return undefined // weiter zur App
  return new Response('Passwort nötig.', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="Pflanzenliste", charset="UTF-8"',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  })
}
