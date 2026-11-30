import { describe, expect, it } from 'vitest'
import { aufrunden, berechneSummen, berechneZeile, chf, stkProM2AusAbstand, stueck } from '../src/lib/berechnung'
import { erzeugeKuerzel } from '../src/lib/kuerzel'
import { neuesProjekt, type Position } from '../src/lib/model'
import { erklaereQualitaet } from '../src/lib/qualitaet'

const pos = (x: Partial<Position>): Position => ({
  id: 'x',
  plantId: 1,
  kuerzel: 'Xx',
  gruppe: 'Begleitstauden',
  bereich: '',
  mengenmodus: 'flaeche',
  angebot: { lieferant: 'Roth', qualitaet: 'T', quelle: 'manuell' },
  ...x,
})

describe('Stk/m² aus Pflanzabstand (wie Excel-Vorlage)', () => {
  it.each([
    [30, 11.1],
    [100, 1],
    [10, 100],
    [35, 8.2],
    [45, 4.9],
    [40, 6.3],
    [25, 16],
  ])('%i cm → %s Stk/m²', (cm, erwartet) => expect(stkProM2AusAbstand(cm)).toBe(erwartet))
  it('ohne Abstand kein Wert', () => expect(stkProM2AusAbstand(undefined)).toBeUndefined())
})

describe('Stückzahl', () => {
  it('rundet auf (Beispiel Staudenplatz)', () => {
    expect(stueck(pos({ flaecheM2: 8.55, stkProM2: 11.1 }))).toBe(95)
    expect(stueck(pos({ flaecheM2: 2.6, stkProM2: 1 }))).toBe(3)
    expect(stueck(pos({ flaecheM2: 11.16, stkProM2: 11.1 }))).toBe(124)
    expect(stueck(pos({ flaecheM2: 0.5, stkProM2: 100 }))).toBe(50)
  })
  it('ignoriert Gleitkomma-Rauschen', () => {
    expect(aufrunden(0.1 * 3 * 10)).toBe(3)
    expect(aufrunden(3.0000000001)).toBe(3)
  })
  it('Stückzahl direkt für Gehölze', () => {
    expect(stueck(pos({ mengenmodus: 'stueck', stueckDirekt: 2 }))).toBe(2)
  })
})

describe('Preise', () => {
  const projekt = { ...neuesProjekt('Staudenplatz'), rabattGlobal: 10, mwstProzent: 8.1 }
  it('berechnet netto und total mit globalem Rabatt', () => {
    const z = berechneZeile(pos({ flaecheM2: 8.55, stkProM2: 11.1, angebot: { lieferant: 'Roth', qualitaet: 'T', preisCHF: 6.2, quelle: 'manuell' } }), projekt)
    expect(z.stueck).toBe(95)
    expect(z.rabatt).toBe(0.1)
    expect(z.preisNetto).toBeCloseTo(5.58, 10)
    expect(z.total).toBeCloseTo(530.1, 10)
  })
  it('Lieferanten-Rabatt hat Vorrang', () => {
    const p2 = { ...projekt, rabattProLieferant: { Roth: 15 } }
    expect(berechneZeile(pos({ mengenmodus: 'stueck', stueckDirekt: 2, angebot: { lieferant: 'Roth', qualitaet: 'HOB 14/16', preisCHF: 620, quelle: 'manuell' } }), p2).total).toBeCloseTo(1054, 10)
  })
  it('summiert mit MwSt.', () => {
    const p3 = {
      ...projekt,
      positionen: [
        pos({ mengenmodus: 'stueck', stueckDirekt: 2, angebot: { lieferant: 'Roth', qualitaet: 'HOB 14/16', preisCHF: 620, quelle: 'manuell' } }),
        pos({ mengenmodus: 'stueck', stueckDirekt: 3, angebot: { lieferant: 'Roth', qualitaet: 'LBU 100/125', preisCHF: 13.5, quelle: 'manuell' } }),
      ],
    }
    const s = berechneSummen(p3)
    expect(s.summe).toBeCloseTo(1116 + 36.45, 10)
    expect(s.mwst).toBeCloseTo((1116 + 36.45) * 0.081, 10)
    expect(s.totalInkl).toBeCloseTo((1116 + 36.45) * 1.081, 10)
  })
  it('fehlender Preis wird markiert', () => {
    expect(berechneZeile(pos({ flaecheM2: 1, stkProM2: 1 }), projekt).preisFehlt).toBe(true)
  })
  it('formatiert CHF', () => {
    expect(chf(1108)).toBe("1'108.00")
    expect(chf(5.58)).toBe('5.58')
  })
})

describe('Kürzel', () => {
  it('erzeugt und hält eindeutig', () => {
    expect(erzeugeKuerzel('Acer', 'campestre', [])).toBe('Ac ca')
    expect(erzeugeKuerzel('Acer', 'campestre', ['Ac ca'])).toBe('Ac cam')
    expect(erzeugeKuerzel('Calamagrostis', 'x acutiflora', [])).toBe('Ca ac')
    expect(erzeugeKuerzel('Acer', 'campestre', [], 'kurz')).toBe('Ac')
    expect(erzeugeKuerzel('Acer', 'campestre', ['Ac'], 'kurz')).toBe('Ac2')
  })
})

describe('Qualitäts-Erklärungen', () => {
  it.each([
    ['T', 'Pflanze im Topf'],
    ['C3', 'Pflanze im Container, Topfvolumen 3 Liter'],
    ['T1.5', 'Pflanze im Topf, Topfvolumen 1.5 Liter'],
    ['LBU 100/125', 'Leichter Busch, wurzelnackt, Höhe 100 bis 125 cm (Forstqualität)'],
    ['LBU 60/100 (WR)', 'Leichter Busch, wurzelnackt, Höhe 60 bis 100 cm (Forstqualität), Wildrose'],
    ['HOB 14/16', 'Hochstamm mit Ballen, Stammumfang 14 bis 16 cm (1 m über Boden gemessen)'],
    ['MSTB 200/225', 'Mehrstämmig, mit Ballen, Höhe 200 bis 225 cm'],
    ['XYZ', ''],
  ])('%s', (code, text) => expect(erklaereQualitaet(code)).toBe(text))
})
