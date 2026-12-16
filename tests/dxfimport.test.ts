import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dxfDekodieren, DxfFehler, fangIndex, geschlosseneFormen, leseDxf, naechsterFangpunkt, zuUnterlage } from '../src/lib/dxfimport'
import { aufOriginal, erzeugeDxf, flaeche, type Punkt } from '../src/lib/plan'

const buf = readFileSync(new URL('./garten-lv95-mm.dxf', import.meta.url))
const datei = () => leseDxf(dxfDekodieren(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)))

describe('DXF-Import (R2018, Millimeter, LV95)', () => {
  const d = datei()
  it('liest Einheit, Ebenen und überspringt Schraffuren', () => {
    expect(d.einheitCode).toBe(4)
    expect(d.einheitVermutet).toBe(0.001)
    const namen = d.ebenen.map((e) => e.name)
    expect(namen).toEqual(expect.arrayContaining(['Beete', 'Wege', 'Baeume', 'Text', 'Aus']))
    expect(namen).not.toContain('Schraffur')
    expect(d.uebersprungen.HATCH).toBe(1)
    expect(d.ebenen.find((e) => e.name === 'Aus')!.aus).toBe(true)
    expect(d.ebenen.find((e) => e.name === 'Baeume')!.linien).toBe(9) // 3 Blöcke × (Kreis + 2 Linien)
  })

  it('verschiebt Landeskoordinaten nahe 0/0 und rechnet in Meter um', () => {
    const { unterlage, ursprung } = zuUnterlage(d, { faktor: 0.001, ebenen: new Set(['Beete', 'Wege', 'Baeume', 'Text']), name: 't.dxf' })
    expect(ursprung).toEqual([2_599_999, 1_199_997]) // Baumkrone ragt 0.5 m nach links, Bemassung liegt 3 m tiefer
    const formen = geschlosseneFormen(unterlage, unterlage.ebenen.findIndex((e) => e.name === 'Beete'))
    expect(formen).toHaveLength(4)
    const fl = formen.map((f) => flaeche(f.punkte))
    expect(fl[0]).toBeCloseTo(12, 3) // 4 × 3 m
    expect(fl[1]).toBeCloseTo(4 + Math.PI / 2, 1) // 2 × 2 m + Halbkreis r = 1 m
    expect(fl[2]).toBeCloseTo(Math.PI * 1.5 ** 2, 1) // Kreis r = 1.5 m
    expect(fl[3]).toBeCloseTo(Math.PI * 2 * 1, 1) // Ellipse 2 × 1 m
    const texte = unterlage.texte.map((t) => t.t)
    expect(texte).toContain('Beet Süd')
    expect(texte).toContain('Rasen gross')
    const sued = unterlage.texte.find((t) => t.t === 'Beet Süd')!
    expect([sued.x, sued.y, sued.ah, sued.av]).toEqual([3, 4.5, 1, 2])
    // Baumblock gedreht: Kreismittelpunkt bleibt am Einfügepunkt
    const baeume = unterlage.linien.filter((l) => unterlage.ebenen[l.e].name === 'Baeume' && l.z)
    expect(baeume).toHaveLength(3)
    const mx = baeume[1].p.filter((_, i) => i % 2 === 0)
    expect((Math.min(...mx) + Math.max(...mx)) / 2).toBeCloseTo(9, 2)
  })

  it('fängt Eckpunkte der Unterlage', () => {
    const { unterlage, ursprung } = zuUnterlage(d, { faktor: 0.001, ebenen: new Set(['Beete']), name: 't.dxf' })
    expect(ursprung).toEqual([2_600_000, 1_199_999]) // Halbkreis des Bogenbeets ragt 1 m nach unten
    const idx = fangIndex(unterlage)
    expect(naechsterFangpunkt(idx, 4.03, 3.98, 0.1)).toEqual([4, 4])
    expect(naechsterFangpunkt(idx, 4.5, 5.5, 0.1)).toBeUndefined()
  })

  it('lehnt zu viele Punkte und leere Auswahl ab', () => {
    expect(() => zuUnterlage(d, { faktor: 0.001, ebenen: new Set(), name: 'x' })).toThrow(DxfFehler)
  })
})

describe('DXF-Import (R12) und Export an der Originallage', () => {
  it('liest den eigenen R12-Export wieder ein und setzt Koordinaten zurück', () => {
    const beet: Punkt[] = [[1, 1], [5, 1], [5, 4], [1, 4]]
    const plan = { beete: [{ id: 'b', name: 'Beet 1', punkte: beet }], pflanzen: [{ id: 'x', posId: 'p', x: 2, y: 2 }], raster: 0.1, durchmesser: {}, ursprung: [2_600_000, 1_200_000] as [number, number] }
    const dxf = erzeugeDxf(plan, [{ posId: 'p', kuerzel: 'Ge', name: 'Geranium', d: 0.4 }])
    expect(dxf).toContain('2600001.0')
    const d = leseDxf(dxf)
    expect(d.einheitVermutet).toBe(1) // R12 ohne $INSUNITS, klein → Meter
    const { unterlage, ursprung } = zuUnterlage(d, { faktor: 1, ebenen: new Set(d.ebenen.map((e) => e.name)), name: 'r12' })
    expect(ursprung).toEqual([2_600_001, 1_200_001])
    const f = geschlosseneFormen(unterlage, unterlage.ebenen.findIndex((e) => e.name === 'Beete'))
    expect(f[0].punkte).toEqual(beet.map(([x, y]) => [x - 1, y - 1]))
    expect(aufOriginal(plan).pflanzen[0]).toMatchObject({ x: 2_600_002, y: 1_200_002 })
  })

  it('meldet DWG und binäres DXF verständlich', () => {
    const dwg = new TextEncoder().encode('AC1032xxxxxxxxxxxxxxxxxxxx').buffer
    expect(() => dxfDekodieren(dwg)).toThrow(/DWG/)
    const bin = new TextEncoder().encode('AutoCAD Binary DXF\r\n\x1a\0').buffer
    expect(() => dxfDekodieren(bin)).toThrow(/Binäres/)
  })
})
