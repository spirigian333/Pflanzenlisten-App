import { describe, expect, it } from 'vitest'
import { decodePflanze } from '../src/lib/igarten'
import { neuesProjekt, type Position } from '../src/lib/model'
import { berechneOekowert, insektenfreundlich } from '../src/lib/oekowert'
import { pflegeFuer } from '../src/lib/pflege'
import { erzeugeDxf, flaeche, fuelleBeet, imPolygon, reihe, type Punkt } from '../src/lib/plan'
import { berechneVergleich } from '../src/lib/vergleich'
import { vorlageAusProjekt, vorlageEinfuegen } from '../src/lib/vorlagen'
import { aspekteImMonat } from '../src/lib/jahresaspekt'
import { ROH } from './fixtures'

const P = new Map(ROH.map((r) => [r.id, decodePflanze(r)]))
let n = 0
const id = () => `id${n++}`
function pos(plantId: number, x: Partial<Position> = {}): Position {
  return { id: `p${plantId}`, plantId, kuerzel: `K${plantId}`, gruppe: 'Begleitstauden', bereich: '', mengenmodus: 'flaeche', flaecheM2: 10, stkProM2: 4, angebot: { lieferant: '', qualitaet: 'T', quelle: 'manuell' }, ...x }
}

describe('Pflegeplan', () => {
  it('liest Teilen, Remontier- und Rückschnitt aus dem Pflegetext', () => {
    const e = pflegeFuer(P.get(291)!)
    const m = Object.fromEntries(e.map((x) => [x.massnahme, x]))
    expect(m['Rückschnitt'].monate).toEqual([2, 3])
    expect(m['Teilen'].hinweis).toBe('alle 2 bis 4 Jahre')
    expect(m['Remontierschnitt'].monate).toEqual([7]) // Blüte ab Juni
  })
  it('erkennt Monatsbereiche und Heckenschnitt bei Gehölzen', () => {
    const e = pflegeFuer(P.get(211)!)
    expect(e.find((x) => x.massnahme === 'Auslichten')?.monate).toEqual([11, 12, 1, 2])
    expect(e.find((x) => x.massnahme === 'Heckenschnitt')?.monate).toEqual([6, 9])
  })
})

describe('Ökowert', () => {
  it('bewertet einheimisch, Insekten und Neophyten', () => {
    expect(insektenfreundlich(P.get(291)!)).toBe(true) // Lippenblüte
    expect(insektenfreundlich(P.get(601)!)).toBe(false) // Gras
    const gut = berechneOekowert({ ...neuesProjekt(), positionen: [pos(211), pos(176)] }, P)
    const schlecht = berechneOekowert({ ...neuesProjekt(), positionen: [pos(284), pos(900)] }, P)
    expect(gut.einheimisch).toBe(1)
    expect(schlecht.neophyten).toEqual(['Testia invasiva'])
    expect(schlecht.punkte).toBeLessThan(gut.punkte)
  })
})

describe('Kostenvergleich', () => {
  it('rechnet Totale pro Lieferant mit Rabatt und findet die günstigste Kombination', () => {
    const pr = {
      ...neuesProjekt(),
      rabattGlobal: 0,
      rabattProLieferant: { B: 10 },
      vergleich: { lieferanten: ['A', 'B'] },
      positionen: [pos(291, { vergleichPreise: { A: 5, B: 6 } }), pos(284, { vergleichPreise: { A: 8, B: 6 } })],
    }
    const v = berechneVergleich(pr, P, () => undefined)
    expect(v.spalten[0].total).toBeCloseTo(40 * 5 + 40 * 8)
    expect(v.spalten[1].total).toBeCloseTo(40 * 6 * 0.9 * 2)
    expect(v.bester.get('p291')).toBe(0) // 5.00 < 5.40
    expect(v.bester.get('p284')).toBe(1)
    expect(v.totalBeste).toBeCloseTo(40 * 5 + 40 * 5.4)
  })
})

describe('Vorlagen', () => {
  it('speichert Anteile und verteilt eine neue Fläche', () => {
    const pr = { ...neuesProjekt(), positionen: [pos(291, { flaecheM2: 6 }), pos(284, { flaecheM2: 2 })] }
    const v = vorlageAusProjekt(pr, 'Test')
    expect(v.positionen[0].anteil).toBe(0.75)
    const neu = vorlageEinfuegen(neuesProjekt(), v, P, 20, 'Beet B')
    expect(neu.positionen.map((x) => x.flaecheM2)).toEqual([15, 5])
    expect(neu.positionen[0].kuerzel).toBe('Ne fa')
  })
})

describe('Jahresaspekt', () => {
  it('zeigt Blüte, Frucht und Winterstruktur', () => {
    const pr = { ...neuesProjekt(), positionen: [pos(291), pos(211), pos(601), pos(284)] }
    expect(aspekteImMonat(pr, P, 7).map((a) => a.aspekt)).toEqual(['Blüte', 'Blüte', 'Blüte'])
    expect(aspekteImMonat(pr, P, 9).find((a) => a.pflanze.id === 211)?.aspekt).toBe('Frucht')
    expect(aspekteImMonat(pr, P, 12).map((a) => a.pflanze.id).sort()).toEqual([284, 601]) // immergrün + Gras
  })
})

describe('Pflanzplan', () => {
  const quadrat: Punkt[] = [[0, 0], [4, 0], [4, 3], [0, 3]]
  it('berechnet Fläche und Punkt im Polygon', () => {
    expect(flaeche(quadrat)).toBe(12)
    expect(imPolygon([1, 1], quadrat)).toBe(true)
    expect(imPolygon([5, 1], quadrat)).toBe(false)
  })
  it('füllt ein Beet im Dreiecksverband und spart bestehende Pflanzen aus', () => {
    const voll = fuelleBeet(quadrat, 0.5, [], 'a', id)
    expect(voll.length).toBeGreaterThan(40)
    expect(voll.every((q) => q.x >= 0.25 && q.x <= 3.75 && q.y >= 0.25 && q.y <= 2.75)).toBe(true)
    const mitBaum = fuelleBeet(quadrat, 0.5, [{ x: 2, y: 1.5, d: 2 }], 'a', id)
    expect(mitBaum.length).toBeLessThan(voll.length)
    expect(mitBaum.every((q) => Math.hypot(q.x - 2, q.y - 1.5) >= 1.25 - 1e-6)).toBe(true)
  })
  it('setzt eine Reihe im Abstand', () => {
    expect(reihe([0, 0], [2, 0], 0.5, 'a', id).map((q) => q.x)).toEqual([0, 0.5, 1, 1.5, 2])
  })
  it('erzeugt eine DXF-Datei mit Beet, Kreisen und Ebenen', () => {
    const dxf = erzeugeDxf(
      { beete: [{ id: 'b', name: 'Beet Süd', punkte: quadrat }], pflanzen: [{ id: 'x', posId: 'p', x: 1, y: 1 }], raster: 0.1, durchmesser: {} },
      [{ posId: 'p', kuerzel: 'Ne fa', name: 'Nepeta', d: 0.3 }],
    )
    expect(dxf).toContain('AC1009')
    expect(dxf).toContain('POLYLINE')
    expect(dxf).toContain('CIRCLE\r\n8\r\nPfl_Ne_fa')
    expect(dxf).toContain('Beet Sued 12.0 m2')
    expect(dxf.trim().endsWith('EOF')).toBe(true)
  })
})
