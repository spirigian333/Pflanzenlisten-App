// Lädt die iGarten-Daten über den lokalen Server (der sie auf diesem Computer zwischenspeichert).
import { decodePflanze, type Codes, type Pflanze, type RohPflanze } from './igarten'

export interface IgartenDaten {
  pflanzen: Map<number, Pflanze>
  liste: Pflanze[]
  codes: Codes
  stand?: string
}

export async function ladeIgarten(): Promise<IgartenDaten> {
  const [rDaten, rCodes] = await Promise.all([fetch('/api/igarten/daten_de.json'), fetch('/api/igarten/codes_de.json')])
  for (const r of [rDaten, rCodes]) {
    if (!r.ok) {
      const fehler = await r.json().catch(() => ({}))
      throw new Error(fehler.fehler ?? `Fehler ${r.status}`)
    }
  }
  const roh = (await rDaten.json()) as RohPflanze[]
  const codes = (await rCodes.json()) as Codes
  const liste = roh.map(decodePflanze)
  return {
    pflanzen: new Map(liste.map((p) => [p.id, p])),
    liste,
    codes,
    stand: rDaten.headers.get('X-Igarten-Stand') ?? undefined,
  }
}
