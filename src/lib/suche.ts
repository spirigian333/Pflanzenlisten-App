import { passtZumKonzept } from './farbkonzept'
import type { Farbkonzept } from './model'
// Volltextsuche (botanisch, deutsch, Synonyme, Sorte) und Filter.
import MiniSearch from 'minisearch'
import { FEUCHTE, kategorien, monateIn, type Kategorie, type Pflanze } from './igarten'
import type { Gruppe } from './model'

export function baueIndex(pflanzen: Pflanze[]): MiniSearch<Pflanze> {
  const ms = new MiniSearch<Pflanze>({
    fields: ['botanisch', 'sorte', 'deutsch', 'weitere', 'synonymText'],
    storeFields: ['id'],
    extractField: (doc, feld) => {
      if (feld === 'weitere') return doc.deutschWeitere.join(' ')
      if (feld === 'synonymText') return doc.synonyme.join(' ')
      return (doc as any)[feld]
    },
    processTerm: (t) => t.toLowerCase().replace(/^[x×]$/, '') || null,
    searchOptions: { boost: { botanisch: 3, deutsch: 2, synonymText: 1.5 }, prefix: true, fuzzy: 0.2, combineWith: 'AND' },
  })
  ms.addAll(pflanzen)
  return ms
}

export interface Filter {
  text: string
  kategorie?: Kategorie
  licht: number // Bitmaske, 0 = egal
  feuchte: number
  lebensbereich: number
  nurHeimisch: boolean
  bluehtIm?: number // Monat
  farbe: number // iGarten-Farbklasse, 0 = egal
  maxHoehe?: number // m
  ohneGiftig: boolean
  ohneInvasiv: boolean
  passtKonzept?: boolean // nur Pflanzen, deren Blütenfarben zum Farbkonzept des Projekts passen
}

export const LEERER_FILTER: Filter = {
  text: '',
  licht: 0,
  feuchte: 0,
  lebensbereich: 0,
  nurHeimisch: false,
  farbe: 0,
  ohneGiftig: false,
  ohneInvasiv: true,
}

export function passt(p: Pflanze, f: Filter, konzept?: Farbkonzept): boolean {
  if (f.passtKonzept && konzept && !passtZumKonzept(p, konzept)) return false
  if (f.kategorie && !kategorien(p).has(f.kategorie)) return false
  if (f.licht && !(p.licht & f.licht)) return false
  if (f.feuchte && !(p.feuchte & f.feuchte)) return false
  if (f.lebensbereich && !(p.lebensbereich & f.lebensbereich)) return false
  if (f.nurHeimisch && !p.heimischCH) return false
  if (f.bluehtIm && !monateIn(p.bluete).has(f.bluehtIm)) return false
  if (f.farbe && !p.bluetenfarben.includes(f.farbe)) return false
  if (f.maxHoehe && (p.hoeheBis ?? p.hoeheVon ?? 0) > f.maxHoehe) return false
  if (f.ohneGiftig && p.giftig) return false
  if (f.ohneInvasiv && p.invasiv) return false
  return true
}

export function suche(index: MiniSearch<Pflanze>, alle: Map<number, Pflanze>, f: Filter, limit = 80, konzept?: Farbkonzept): Pflanze[] {
  const q = f.text.trim()
  let treffer: Pflanze[]
  if (q) {
    treffer = index
      .search(q)
      .map((r) => alle.get(r.id as number))
      .filter((p): p is Pflanze => !!p)
  } else {
    treffer = [...alle.values()].sort((a, b) => a.vollname.localeCompare(b.vollname, 'de-CH'))
  }
  const out: Pflanze[] = []
  for (const p of treffer) {
    if (passt(p, f, konzept)) out.push(p)
    if (out.length >= limit) break
  }
  return out
}

/** Vorschlag für die Gruppe beim Hinzufügen (änderbar). */
export function gruppeVorschlag(p: Pflanze): Gruppe {
  const k = kategorien(p)
  if (k.has('gehoelze')) {
    // Wuchsgruppe: 1, 2, 4 = Gross-, Mittel-, Kleinbaum; sonst Sträucher; ohne Angabe nach Höhe
    if (p.wuchsgruppe & 0b111) return 'Bäume'
    if (p.wuchsgruppe) return 'Sträucher/Hecke'
    return (p.hoeheBis ?? 0) >= 8 ? 'Bäume' : 'Sträucher/Hecke'
  }
  if (k.has('zwiebeln')) return 'Zwiebelpflanzen'
  if (k.has('wasser') || p.feuchte & (FEUCHTE.nass | FEUCHTE.flachwasser | FEUCHTE.schwimmblatt)) {
    if (!(p.feuchte & (FEUCHTE.frisch | FEUCHTE.trocken))) return 'Wasser-/Uferpflanzen'
  }
  // Gräser mit Geselligkeit I (z. B. Calamagrostis) sind typische Leitstauden
  if (k.has('graeser')) return p.geselligkeit & 1 && (p.hoeheBis ?? 0) >= 0.8 ? 'Leitstauden' : 'Gräser'
  // Geselligkeit: 1 = I (einzeln), 2 = II (Gruppen), 4 = III–V (flächig)
  if (p.geselligkeit & 4 && (p.hoeheBis ?? 1) <= 0.4) return 'Bodendecker'
  if (p.geselligkeit & 1 && !(p.geselligkeit & 4)) return 'Leitstauden'
  return 'Begleitstauden'
}
