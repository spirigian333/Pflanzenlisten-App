import { describe, expect, it } from 'vitest'
import { ausschluss, vorschlaege } from '../src/lib/assistent'
import { bluehLuecken, farbenProMonat, passtZumKonzept } from '../src/lib/farbkonzept'
import { decodePflanze } from '../src/lib/igarten'
import { stkSchaetzung, stkVorschlag } from '../src/lib/menge'
import { LEERER_STANDORT, neuesProjekt, type Position } from '../src/lib/model'
import { preisStatus, preisUebernehmen, waehleAngebot, ROTH, type PreisErgebnis } from '../src/lib/preise'
import { CODES, ROH } from './fixtures'

const P = new Map(ROH.map((r) => [r.id, decodePflanze(r)]))
const alle = [...P.values()]
const nepeta = P.get(291)!

function pos(x: Partial<Position> = {}): Position {
  return {
    id: 'a',
    plantId: 291,
    kuerzel: 'Ne fa',
    gruppe: 'Begleitstauden',
    bereich: '',
    mengenmodus: 'flaeche',
    flaecheM2: 10,
    stkProM2: 11.1,
    angebot: { lieferant: ROTH, qualitaet: 'T', quelle: 'manuell' },
    ...x,
  }
}

const ROTH_E: PreisErgebnis = {
  lieferant: ROTH,
  gefunden: true,
  stkProM2: 7,
  stand: '2026-11-30T10:00:00Z',
  angebote: [
    { qualitaet: 'T', qualitaetText: 'Topf', preisCHF: 6.2, warengruppe: 'Stauden', url: 'https://x/1' },
    { qualitaet: 'C2', qualitaetText: 'Container 2 l', preisCHF: 9.5, warengruppe: 'Stauden', url: 'https://x/1' },
  ],
}

describe('Preise automatisch', () => {
  it('übernimmt den Preis zur Qualität', () => {
    const x = preisUebernehmen(pos(), ROTH_E, nepeta, false)
    expect(x?.angebot?.preisCHF).toBe(6.2)
    expect(x?.angebot?.quelle).toBe('adapter')
    expect(x?.angebot?.stand).toBe('2026-11-30')
  })
  it('lässt einen Hand-Preis stehen, ausser Lieferant oder Qualität wurden geändert', () => {
    const p = pos({ angebot: { lieferant: ROTH, qualitaet: 'C2', preisCHF: 8, quelle: 'manuell' } })
    expect(preisUebernehmen(p, ROTH_E, nepeta, false)?.angebot).toBeUndefined()
    expect(preisUebernehmen(p, ROTH_E, nepeta, true)?.angebot?.preisCHF).toBe(9.5)
  })
  it('meldet fehlende Qualität und fehlende Pflanze', () => {
    expect(preisStatus(pos({ angebot: { lieferant: ROTH, qualitaet: 'C7', quelle: 'manuell' } }), ROTH_E, false, false)).toBe('qualitaet_fehlt')
    expect(preisStatus(pos(), { ...ROTH_E, gefunden: false, angebote: [] }, false, false)).toBe('nicht_im_sortiment')
    expect(preisStatus(pos({ angebot: { lieferant: 'Zulauf AG', qualitaet: '', quelle: 'manuell' } }), undefined, false, false)).toBe('keine_abfrage')
  })
  it('wählt ohne Qualität bei Stauden den Topf', () => {
    expect(waehleAngebot(ROTH_E.angebote, '', nepeta)?.qualitaet).toBe('T')
    expect(waehleAngebot(ROTH_E.angebote, 'c 2', nepeta)?.preisCHF).toBe(9.5)
  })
  it('ersetzt eine Stk-Schätzung durch die Roth-Angabe, nicht aber den iGarten-Wert', () => {
    expect(preisUebernehmen(pos({ stkQuelle: 'schaetzung' }), ROTH_E, nepeta, false)?.stkProM2).toBe(7)
    expect(preisUebernehmen(pos({ stkQuelle: 'igarten' }), ROTH_E, nepeta, false)?.stkProM2).toBeUndefined()
  })
})

describe('Stk/m² automatisch', () => {
  it('nimmt den iGarten-Pflanzabstand', () => {
    expect(stkVorschlag(nepeta)).toEqual({ stk: 11.1, quelle: 'igarten' })
  })
  it('schätzt ohne Pflanzabstand nach Höhe', () => {
    const p = { ...nepeta, pflanzabstandCm: undefined }
    expect(stkVorschlag(p).quelle).toBe('schaetzung')
    expect(stkSchaetzung({ ...p, hoeheBis: 0.25 })).toBe(11.1)
    expect(stkSchaetzung({ ...p, hoeheBis: 1.2 })).toBe(2)
  })
})

describe('Standort-Assistent', () => {
  const sonnigFrisch = { ...LEERER_STANDORT, licht: 1, feuchte: 2 }
  it('schliesst unpassende Pflanzen aus', () => {
    expect(ausschluss(P.get(123)!, sonnigFrisch)).toBe('Licht passt nicht') // Anemone halbschattig
    expect(ausschluss(P.get(900)!, sonnigFrisch)).toBe('invasiver Neophyt')
    expect(ausschluss(P.get(197)!, sonnigFrisch)).toBe('Gehölz')
    expect(ausschluss(P.get(601)!, { ...sonnigFrisch, maxHoehe: 0.8 })).toBe('zu hoch')
    expect(ausschluss(P.get(176)!, { ...sonnigFrisch, oeffentlich: true })).toBe('giftig')
  })
  it('liefert Vorschläge pro Gruppe mit Begründung', () => {
    const v = vorschlaege(alle, sonnigFrisch, neuesProjekt(), P, CODES)
    expect(v.get('Leitstauden')?.[0].pflanze.gattung).toBe('Calamagrostis')
    expect(v.get('Begleitstauden')?.map((x) => x.pflanze.gattung)).toContain('Nepeta')
    expect(v.get('Bodendecker')?.[0].pflanze.gattung).toBe('Geranium')
    expect(v.get('Begleitstauden')?.[0].gruende.join(' ')).toContain('sonnig')
  })
  it('lässt Pflanzen weg, die schon in der Liste sind, und beachtet das Farbkonzept', () => {
    const pr = { ...neuesProjekt(), positionen: [pos()], farbkonzept: { vorlage: 'Warm', klassen: [4, 8, 16] } }
    const v = vorschlaege(alle, sonnigFrisch, pr, P, CODES)
    const ids = [...v.values()].flat().map((x) => x.pflanze.id)
    expect(ids).not.toContain(291) // schon drin (und rosa/lila)
    expect(ids).toContain(284) // Geranium rot
  })
})

describe('Farbkonzept', () => {
  it('Weiss und Beige passen immer', () => {
    const k = { vorlage: 'Warm', klassen: [4, 8, 16] }
    expect(passtZumKonzept(P.get(601)!, k)).toBe(true) // beige
    expect(passtZumKonzept(nepeta, k)).toBe(false)
    expect(passtZumKonzept(P.get(123)!, k)).toBe(false) // weiss + rosa
  })
  it('berechnet Farbanteile pro Monat und Blühlücken', () => {
    const pr = { ...neuesProjekt(), positionen: [pos(), pos({ id: 'b', plantId: 601, flaecheM2: 10, stkProM2: 1 })] }
    const m = farbenProMonat(pr, P)
    expect(m[5].map((f) => f.farbe.name)).toEqual(['Rosalila']) // Juni nur Nepeta
    expect(m[6].length).toBe(2) // Juli Nepeta + Calamagrostis
    expect(Math.round(m[6][0].anteil * 100)).toBe(92) // 111 von 121 Stück
    expect(bluehLuecken(pr, P)).toEqual([3, 4, 5, 10])
  })
})

describe('Bilder', () => {
  it('wählt nach Bildtyp, eigener Wahl und Priorität', async () => {
    const { waehleBild } = await import('../src/lib/igarten')
    expect(nepeta.bilder.map((b) => b.typ)).toEqual(['bluete', 'habitus', 'blatt'])
    expect(waehleBild(nepeta, 'habitus')?.datei).toBe('nf_habitus.png')
    expect(waehleBild(nepeta, 'bluete')?.datei).toBe('nf_bluete.png')
    expect(waehleBild(nepeta, 'rinde')?.datei).toBe('nf_habitus.png') // Ersatz: Habitus
    expect(waehleBild(nepeta, 'habitus', 'nf_blatt.png')?.datei).toBe('nf_blatt.png')
    expect(waehleBild(P.get(601)!, 'habitus')).toBeUndefined()
  })
  it('fügt im Excel eine Bildspalte ein', async () => {
    const ExcelJS = (await import('exceljs')).default
    const { excelBuffer } = await import('../src/lib/excel')
    const pr = { ...neuesProjekt(), positionen: [pos()], bilder: { zeigen: true, typ: 'habitus' } }
    // kleinstes gültiges PNG (1 × 1 px)
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC'), (c) => c.charCodeAt(0))
    const buf = await excelBuffer(pr, P, new Map([['a', { daten: png, ext: 'png' as const }]]))
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buf)
    const ws = wb.getWorksheet('Pflanzenliste')!
    expect(ws.getCell('AB4').value).toBe('Bild (iGarten)')
    expect(ws.getImages().length).toBe(1)
    expect(ws.getCell('K6').formula).toBe('ROUNDUP(I6*J6,0)') // Formeln unverändert
  })
})

describe('Suchfilter Farbkonzept', () => {
  it('zeigt nur Pflanzen, die zum Farbkonzept passen', async () => {
    const { baueIndex, suche, LEERER_FILTER } = await import('../src/lib/suche')
    const idx = baueIndex(alle)
    const k = { vorlage: 'Warm', klassen: [4, 8, 16] }
    const ids = suche(idx, P, { ...LEERER_FILTER, passtKonzept: true }, 80, k).map((p) => p.id)
    expect(ids).toContain(284) // rot
    expect(ids).toContain(601) // beige (neutral)
    expect(ids).not.toContain(291) // rosa/lila
    expect(suche(idx, P, { ...LEERER_FILTER, passtKonzept: true }, 80).map((p) => p.id)).toContain(291) // ohne Konzept kein Filter
  })
})
