import { describe, expect, it } from 'vitest'
import { bits, decodeBits, decodePflanze, decodeSequenz, formatBluetezeit, formatHoehe, kategorien, lebensbereichKurz, monateIn } from '../src/lib/igarten'
import { baueIndex, gruppeVorschlag, LEERER_FILTER, suche } from '../src/lib/suche'
import { CODES, ROH } from './fixtures'

const P = new Map(ROH.map((r) => [r.id, decodePflanze(r)]))
const p = (id: number) => P.get(id)!

describe('Bitmasken und Codes', () => {
  it('zerlegt Bitmasken', () => {
    expect(bits(0)).toEqual([])
    expect(bits(3)).toEqual([1, 2])
    expect(bits(82)).toEqual([2, 16, 64])
    expect(bits('6')).toEqual([2, 4])
  })
  it('decodiert Klartexte', () => {
    expect(decodeBits(CODES, 'lichtbedarf', 3)).toEqual(['sonnig', 'halbschattig'])
    expect(decodeBits(CODES, 'lebensbereich1', 6)).toEqual(['Gehölzrand (GR)', 'Freiflächen (Fr)'])
    expect(decodeSequenz(CODES, 'winterhaertezone', 4)).toBe('4')
    expect(lebensbereichKurz('Gehölzrand (GR)')).toBe('GR')
  })
})

describe('Pflanze decodieren', () => {
  it('bereinigt Sorte und Namen', () => {
    const c = p(601)
    expect(c.sorte).toBe("'Karl Foerster'")
    expect(c.botanisch).toBe('Calamagrostis x acutiflora')
    expect(c.vollname).toBe("Calamagrostis x acutiflora 'Karl Foerster'")
  })
  it('sammelt Synonyme', () => {
    expect(p(380).synonyme).toEqual(['Sorbus aria'])
    expect(p(123).synonyme).toEqual(['Anemone hupehensis', 'Anemone x hybrida'])
  })
  it('liest Höhe, Blütezeit und Pflanzabstand', () => {
    expect(formatHoehe(p(284).hoeheVon, p(284).hoeheBis)).toBe('20–30 cm')
    expect(formatHoehe(p(197).hoeheVon, p(197).hoeheBis)).toBe('10–15 m')
    expect(formatHoehe(p(176).hoeheVon, p(176).hoeheBis)).toBe('15 cm')
    expect(formatBluetezeit(p(291).bluete)).toBe('Jun–Sep')
    expect(formatBluetezeit(p(197).bluete)).toBe('Mai')
    expect(p(291).pflanzabstandCm).toBe(30)
    expect(p(197).pflanzabstandCm).toBeUndefined()
  })
  it('erkennt immergrün, heimisch, giftig, invasiv', () => {
    expect(p(284).immergruen).toBe(true)
    expect(p(284).laub).toEqual({ von: 1, bis: 12 })
    expect(p(291).laub).toEqual({ von: 4, bis: 10 })
    expect(p(284).heimischCH).toBe(false) // nur AT
    expect(p(197).heimischCH).toBe(true)
    expect(p(176).giftig).toBe(true)
    expect(p(291).giftig).toBe(false)
    expect(p(900).invasiv).toBe(2)
  })
  it('Blütezeit über den Jahreswechsel', () => {
    expect([...monateIn(p(900).bluete)]).toEqual([11, 12, 1, 2])
  })
  it('ordnet Kategorien und Gruppen zu', () => {
    expect(kategorien(p(601)).has('graeser')).toBe(true)
    expect(kategorien(p(176)).has('zwiebeln')).toBe(true)
    expect(gruppeVorschlag(p(197))).toBe('Bäume')
    expect(gruppeVorschlag(p(211))).toBe('Sträucher/Hecke')
    expect(gruppeVorschlag(p(176))).toBe('Zwiebelpflanzen')
    expect(gruppeVorschlag(p(284))).toBe('Bodendecker')
    expect(gruppeVorschlag(p(291))).toBe('Begleitstauden')
    expect(gruppeVorschlag(p(601))).toBe('Leitstauden')
  })
})

describe('Suche', () => {
  const liste = [...P.values()]
  const index = baueIndex(liste)
  const s = (text: string, f = {}) => suche(index, P, { ...LEERER_FILTER, ...f, text }).map((x) => x.id)
  it('findet botanisch, deutsch und über Synonyme', () => {
    expect(s('Acer campestre')[0]).toBe(197)
    expect(s('Katzenminze')).toContain(291)
    expect(s('Sorbus aria')).toContain(380)
    expect(s('Anemone hybrida')).toContain(123)
    expect(s('karl foerster')).toContain(601)
  })
  it('verzeiht Tippfehler', () => {
    expect(s('Galantus')).toContain(176)
  })
  it('filtert', () => {
    expect(s('', { licht: 4 })).toEqual([])
    expect(s('', { kategorie: 'gehoelze' }).sort()).toEqual([197, 211, 380])
    expect(s('', { nurHeimisch: true })).not.toContain(284)
    expect(s('', { maxHoehe: 0.3 }).sort()).toEqual([176, 284])
    expect(s('', { bluehtIm: 9 }).sort()).toEqual([123, 291])
    expect(s('Testia')).toEqual([]) // invasive sind standardmässig ausgeblendet
    expect(s('Testia', { ohneInvasiv: false })).toEqual([900])
  })
})
