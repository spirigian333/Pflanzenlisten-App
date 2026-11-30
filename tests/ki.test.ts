import { afterEach, describe, expect, it } from 'vitest'
import type Anthropic from '@anthropic-ai/sdk'
import { decodePflanze } from '../src/lib/igarten'
import { baueNamenIndex, normName, zuordnen } from '../src/lib/ki'
import { baueIndex } from '../src/lib/suche'
import { kosten, KiFehler, planVorschlag, setzeClient } from '../server/ki'
import { ROH } from './fixtures'

const liste = ROH.map(decodePflanze)
const alle = new Map(liste.map((p) => [p.id, p]))
const ix = baueNamenIndex(liste)
const suche = baueIndex(liste)

describe('KI-Vorschlag: Zuordnung zu iGarten', () => {
  it('vereinheitlicht Namen', () => {
    expect(normName("Calamagrostis × acutiflora 'Karl Foerster'")).toBe('calamagrostis x acutiflora karl foerster')
    expect(normName('Salvia nemorosa cv. «Caradonna»®')).toBe('salvia nemorosa caradonna')
  })
  it('findet Sorte, Synonym, Art und deutschen Namen', () => {
    expect(zuordnen({ botanisch: "Calamagrostis x acutiflora 'Karl Foerster'", deutsch: '' }, ix)).toMatchObject({ treffer: 'genau', pflanze: { id: 601 } })
    expect(zuordnen({ botanisch: 'Sorbus aria', deutsch: '' }, ix)).toMatchObject({ treffer: 'synonym', pflanze: { id: 380 } })
    expect(zuordnen({ botanisch: 'Anemone hupehensis', deutsch: '' }, ix).pflanze?.id).toBe(123)
    expect(zuordnen({ botanisch: "Geranium macrorrhizum 'Spessart'", deutsch: '' }, ix)).toMatchObject({ treffer: 'art', pflanze: { id: 284 } })
    expect(zuordnen({ botanisch: 'Gibtesnicht vulgaris', deutsch: 'Haselnuss' }, ix)).toMatchObject({ treffer: 'deutsch', pflanze: { id: 211 } })
  })
  it('sucht unscharf und meldet, wenn nichts passt', () => {
    expect(zuordnen({ botanisch: 'Nepeta faassenii', deutsch: '' }, ix, suche, alle)).toMatchObject({ treffer: 'unsicher', pflanze: { id: 291 } })
    expect(zuordnen({ botanisch: 'Quercus robur', deutsch: 'Stiel-Eiche' }, ix, suche, alle).treffer).toBe('keiner')
  })
})

describe('KI-Vorschlag: Server', () => {
  afterEach(() => {
    setzeClient(undefined)
    delete process.env.ANTHROPIC_API_KEY
  })
  const geparst = { planBeschreibung: 'Staudenbeet', massstab: '1:100', pflanzen: [], hinweise: [] }
  function falsch(antwort: object) {
    const aufrufe: any[] = []
    setzeClient({ beta: { messages: { parse: async (p: any) => (aufrufe.push(p), antwort) } } } as unknown as Anthropic)
    process.env.ANTHROPIC_API_KEY = 'test'
    return aufrufe
  }
  const bild = { bild: 'iVBORw0KGgo=', mediaType: 'image/png' as const }

  it('schickt Bild und Infos und rechnet die Kosten', async () => {
    const aufrufe = falsch({ stop_reason: 'end_turn', parsed_output: geparst, model: 'claude-opus-5-5', usage: { input_tokens: 3000, output_tokens: 2000 } })
    const r = await planVorschlag({ ...bild, hinweis: 'sonnig', standort: 'Licht: sonnig', vorhanden: ['Nepeta x faassenii'] })
    expect(r.planBeschreibung).toBe('Staudenbeet')
    expect(r.kostenUSD).toBeCloseTo(0.052)
    const p = aufrufe[0]
    expect(p.model).toBe('claude-opus-5-5')
    expect(p.fallbacks).toBe('default')
    expect(p.messages[0].content[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/png' } })
    expect(p.messages[0].content[1].text).toContain('sonnig')
    expect(p.messages[0].content[1].text).toContain('Nepeta x faassenii')
  })
  it('meldet Ablehnung und fehlenden Schlüssel verständlich', async () => {
    falsch({ stop_reason: 'refusal', parsed_output: null, model: 'x', usage: { input_tokens: 1, output_tokens: 1 } })
    await expect(planVorschlag(bild)).rejects.toThrow(/abgelehnt/)
    delete process.env.ANTHROPIC_API_KEY
    await expect(planVorschlag(bild)).rejects.toBeInstanceOf(KiFehler)
  })
  it('kennt die Preise', () => {
    expect(kosten('claude-opus-5-5', 1e6, 0)).toBe(4)
    expect(kosten('unbekannt', 1, 1)).toBeUndefined()
  })
})
