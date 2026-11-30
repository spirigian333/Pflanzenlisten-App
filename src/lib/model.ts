// Datenmodell der App. Ein Projekt speichert nur, was du erfasst; die
// Pflanzendaten kommen beim Anzeigen aus dem lokalen iGarten-Cache (plantId).

export const GRUPPEN = [
  'Bäume',
  'Sträucher/Hecke',
  'Leitstauden',
  'Begleitstauden',
  'Bodendecker',
  'Gräser',
  'Zwiebelpflanzen',
  'Wasser-/Uferpflanzen',
  'Wiese (Initialpflanzung)',
] as const
export type Gruppe = (typeof GRUPPEN)[number]

export type Mengenmodus = 'flaeche' | 'stueck'

export interface Angebot {
  lieferant: string
  qualitaet: string
  qualitaetText?: string
  preisCHF?: number // Stückpreis exkl. MwSt.
  einheit?: string
  url?: string
  stand?: string // ISO-Datum
  quelle: 'manuell' | 'import' | 'adapter'
}

export interface Position {
  id: string
  plantId: number
  kuerzel: string
  gruppe: Gruppe
  bereich: string
  mengenmodus: Mengenmodus
  flaecheM2?: number
  stkProM2?: number
  stueckDirekt?: number
  angebot: Angebot
  /** Überschreibt die Blütenfarbe aus iGarten (Name aus der Farbpalette). */
  farbe?: string
  /** Optional: Synonym statt aktuellem Namen anzeigen, z. B. «Sorbus aria (syn. Aria edulis)». */
  nameAnzeige?: string
  notiz?: string
}

export interface Projekt {
  id: string
  name: string
  ort: string
  bearbeiter: string
  datum: string // ISO-Datum
  untertitel: string // z. B. «Pflanzplan» oder Fach/Auftrag, erscheint in der Kopfzeile
  mwstProzent: number
  rabattGlobal: number // Prozent
  rabattProLieferant: Record<string, number>
  kuerzelStil: 'normal' | 'kurz'
  /** Eigene Erklärtexte zu Qualitätskürzeln (überschreiben die eingebauten). */
  qualitaetsTexte: Record<string, string>
  positionen: Position[]
  geaendert: string
}

export function neueId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function neuesProjekt(name = 'Neues Projekt'): Projekt {
  const heute = new Date().toISOString().slice(0, 10)
  return {
    id: neueId(),
    name,
    ort: '',
    bearbeiter: '',
    datum: heute,
    untertitel: 'Pflanzplan',
    mwstProzent: 8.1,
    rabattGlobal: 0,
    rabattProLieferant: {},
    kuerzelStil: 'normal',
    qualitaetsTexte: {},
    positionen: [],
    geaendert: new Date().toISOString(),
  }
}
