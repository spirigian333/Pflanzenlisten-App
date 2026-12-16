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

/** Kennfarbe pro Gruppe (Liste, Übersichten). */
export const GRUPPEN_FARBE: Record<Gruppe, string> = {
  Bäume: '#2f6b45',
  'Sträucher/Hecke': '#7a8f3a',
  Leitstauden: '#8a5ab0',
  Begleitstauden: '#c96f9b',
  Bodendecker: '#3f9a8f',
  Gräser: '#c2a25a',
  Zwiebelpflanzen: '#e0a03a',
  'Wasser-/Uferpflanzen': '#4a86c0',
  'Wiese (Initialpflanzung)': '#9bbf4a',
}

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
  vergleichPreise?: Record<string, number> // Kostenvergleich: Stückpreis je Lieferant (von Hand)
  bild?: string // gewähltes iGarten-Bild (Dateiname), sonst nach Bildtyp des Projekts
  stueckDirekt?: number
  /** Herkunft von Stk/m²: iGarten-Pflanzabstand, Roth-Angabe, Schätzung nach Höhe oder von Hand. */
  stkQuelle?: 'igarten' | 'roth' | 'schaetzung' | 'manuell'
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
  standort?: Standort
  farbkonzept?: Farbkonzept
  bilder?: { zeigen: boolean; typ: string }
  vergleich?: { lieferanten: string[] }
  plan?: Plan
  geaendert: string
}

/** Pflanzplan (CAD): Koordinaten in Metern, y nach oben. */
export interface Plan {
  beete: Beet[]
  pflanzen: PlanPflanze[]
  raster: number // Fangraster in m
  durchmesser: Record<string, number> // Position → Symboldurchmesser in m (sonst aus Pflanzabstand)
  unterlageDxf?: DxfUnterlage // Planunterlage aus DXF (Linien und Texte, in m relativ zu «ursprung»)
  ursprung?: [number, number] // Verschiebung in m: Originalkoordinate = Plan + ursprung (für den DXF-Export)
  hintergrund?: { bild: string; x: number; y: number; breite: number; deckkraft: number; hoeheVerhaeltnis?: number } // Planunterlage (Data-URL), Breite in m
}

/** Unterlage aus einem DXF. Punkte flach [x0, y0, x1, y1, …] in m, Ebene als Index. */
export interface DxfUnterlage {
  name: string
  deckkraft: number
  ebenen: { name: string; farbe: string; sichtbar: boolean }[]
  linien: { e: number; p: number[]; z?: 1 }[]
  texte: { e: number; x: number; y: number; h: number; t: string; r: number; ah: number; av: number }[]
}

export interface Beet {
  id: string
  name: string
  punkte: [number, number][]
}

export interface PlanPflanze {
  id: string
  posId: string
  x: number
  y: number
}

/** Standortbeschreibung für den Assistenten. Bitmasken wie in iGarten, 0 = egal. */
export interface Standort {
  licht: number
  feuchte: number
  lebensbereich: number
  maxHoehe?: number // m, gilt für Stauden und Gräser
  ph: number
  naehrstoffe: number
  zone?: number // Winterhärtezone, Mittelland etwa 7
  salz: boolean
  oeffentlich: boolean // keine giftigen Pflanzen
  nurHeimisch: boolean
  immergruen: boolean
  mitGehoelzen: boolean
}

export const LEERER_STANDORT: Standort = {
  licht: 0,
  feuchte: 0,
  lebensbereich: 0,
  ph: 0,
  naehrstoffe: 0,
  zone: 7,
  salz: false,
  oeffentlich: false,
  nurHeimisch: false,
  immergruen: false,
  mitGehoelzen: false,
}

/** Farbkonzept: erlaubte iGarten-Farbklassen (Bits). Weiss, Grün und Beige gelten als neutral. */
export interface Farbkonzept {
  vorlage: string
  klassen: number[]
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
