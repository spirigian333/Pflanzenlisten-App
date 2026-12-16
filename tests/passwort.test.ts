import { describe, expect, it } from 'vitest'
import middleware, { passwortOk } from '../middleware'

const basic = (s: string) => 'Basic ' + btoa(String.fromCharCode(...new TextEncoder().encode(s)))

describe('Passwortschutz (Vercel)', () => {
  it('prüft das Passwort, Benutzername egal', () => {
    expect(passwortOk(basic('ian:Geheim-Gärten'), 'Geheim-Gärten')).toBe(true)
    expect(passwortOk(basic(':Geheim-Gärten'), 'Geheim-Gärten')).toBe(true)
    expect(passwortOk(basic('ian:falsch'), 'Geheim-Gärten')).toBe(false)
    expect(passwortOk(null, 'x')).toBe(false)
    expect(passwortOk(basic('ian:'), undefined)).toBe(false)
  })

  it('sperrt ohne APP_PASSWORT und fragt sonst nach dem Passwort', () => {
    const vorher = process.env.APP_PASSWORT
    delete process.env.APP_PASSWORT
    expect(middleware(new Request('https://x.test/'))?.status).toBe(503)
    process.env.APP_PASSWORT = 'abc'
    expect(middleware(new Request('https://x.test/api/status'))?.status).toBe(401)
    expect(middleware(new Request('https://x.test/', { headers: { authorization: basic('a:abc') } }))).toBeUndefined()
    if (vorher === undefined) delete process.env.APP_PASSWORT
    else process.env.APP_PASSWORT = vorher
  })
})
