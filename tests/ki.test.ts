import { afterEach, describe, expect, it } from 'vitest'
import type Anthropic from '@anthropic-ai/sdk'
import { decodePflanze } from '../src/lib/igarten'
import { antwortLesen, baueNamenIndex, gruppeAusText, normName, universalPrompt, zuordnen } from '../src/lib/ki'
import { baueIndex } from '../src/lib/suche'
import { kosten, KiFehler, planVorschlag, setzeClient } from '../server/ki'
import { ROH } from './fixtures'
import { stueckeZuZeilenMitPosition, zeilenAlsText } from '../src/lib/pdfzeilen'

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
  it('findet Pflanzen über den internationalen Namen (z. B. Persicaria statt Bistorta)', () => {
    const bistorta = decodePflanze({ id: 9001, gattung: 'Bistorta', art: 'amplexicaulis', gattungsynonym: 'Polygonum', artsynonym: 'amplexicaule', gattungint: 'Persicaria', artint: 'amplexicaulis' })
    expect(bistorta.synonyme).toEqual(['Polygonum amplexicaule', 'Persicaria amplexicaulis'])
    const gleich = decodePflanze({ id: 9002, gattung: 'Salvia', art: 'nemorosa', gattungint: 'Salvia', artint: 'nemorosa' })
    expect(gleich.synonyme).toEqual([])
    expect(zuordnen({ botanisch: 'Persicaria amplexicaulis', deutsch: '' }, baueNamenIndex([bistorta]))).toMatchObject({ treffer: 'synonym', pflanze: { id: 9001 } })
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

describe('KI-Vorschlag: beliebige KI per Kopieren und Einfügen', () => {
  it('Prompt enthält Anleitung, Zusatzinfos, Gruppen und Format', () => {
    const t = universalPrompt({ hinweis: 'Massstab 1:200', standort: 'Licht: sonnig', vorhanden: ['Acer campestre'] })
    expect(t).toContain('Massstab 1:200')
    expect(t).toContain('Licht: sonnig')
    expect(t).toContain('"Zwiebelpflanzen"')
    expect(t).toContain('```json')
  })
  it('liest JSON im Codeblock mit Text drumherum', () => {
    const roh = 'Hier ist die Liste:\n```json\n{"planBeschreibung":"Beet","massstab":"1:100","pflanzen":[{"botanisch":"Sorbus aria","deutsch":"Mehlbeere","gruppe":"Bäume","quelle":"im Plan","kuerzel":"Sa","bereich":null,"stueck":1,"stkProM2":null,"flaecheM2":null,"begruendung":"Legende"}],"hinweise":["unscharf"]}\n```\nViel Erfolg!'
    const a = antwortLesen(roh)
    expect(a.pflanzen[0]).toMatchObject({ botanisch: 'Sorbus aria', gruppe: 'Bäume', quelle: 'im Plan', stueck: 1 })
    expect(a.hinweise).toEqual(['unscharf'])
  })
  it('verträgt typografische Anführungszeichen, Kommas am Ende, Zahlen als Text und freie Gruppen', () => {
    const roh = '{ “pflanzen”: [ { “botanisch”: “Nepeta x faassenii”, “gruppe”: “Staude (Begleiter)”, “flaecheM2”: “6,5 m²”, “stkProM2”: “7”, }, ], }'
    const p = antwortLesen(roh).pflanzen[0]
    expect(p).toMatchObject({ flaecheM2: 6.5, stkProM2: 7, gruppe: 'Begleitstauden', quelle: 'Vorschlag' })
    expect(gruppeAusText('Gräser')).toBe('Gräser')
    expect(gruppeAusText('Strauch')).toBe('Sträucher/Hecke')
  })
  it('meldet unbrauchbare Antworten', () => {
    expect(() => antwortLesen('Ich kann das Bild leider nicht sehen.')).toThrow(/kein gültiges JSON/)
    expect(() => antwortLesen('{"pflanzen": []}')).toThrow(/keine Pflanzen/)
  })
})

describe('KI-Vorschlag aus Liste (Text oder PDF)', () => {
  const liste = 'Planze  |  Stückzahl\nHemerocallis chicago apache  |  22 stk.\nSalvia nemorosa  |  208 stk.\n\nCarpinus betulus  |  1631 stk.'

  it('Prompt enthält die Liste und die Listen-Anleitung, aber keinen Bild-Hinweis', () => {
    const t = universalPrompt({ liste, hinweis: 'Bereich Innenhof' })
    expect(t).toContain('aus einer Liste mit Pflanzennamen und Mengen')
    expect(t).toContain('Hemerocallis chicago apache  |  22 stk.')
    expect(t).toContain('Carpinus betulus  |  1631 stk.')
    expect(t).toContain('Bereich Innenhof')
    expect(t).not.toContain('Im Anhang ist ein Plan')
    expect(t).toContain('"Vorschlag" (alles aus der Liste ist "im Plan")')
  })

  it('Server schickt nur Text mit der Listen-Anleitung', async () => {
    const aufrufe: any[] = []
    setzeClient({
      beta: { messages: { parse: async (p: any) => (aufrufe.push(p), { stop_reason: 'end_turn', parsed_output: { planBeschreibung: 'Liste', massstab: null, pflanzen: [], hinweise: [] }, model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 500 } }) } },
    } as unknown as Anthropic)
    process.env.ANTHROPIC_API_KEY = 'test'
    await planVorschlag({ liste })
    const p = aufrufe[0]
    expect(p.system).toContain('Liste')
    expect(p.messages[0].content).toHaveLength(1)
    expect(p.messages[0].content[0].text).toContain('Salvia nemorosa  |  208 stk.')
    setzeClient(undefined)
    delete process.env.ANTHROPIC_API_KEY
  })

  it('PDF-Zeilen: Spalten mit | und Leerzeile bei grösserem Abstand', () => {
    const s = (str: string, x: number, y: number) => ({ str, x, y, w: str.length * 5, h: 10 })
    const z = stueckeZuZeilenMitPosition([s('Salvia nemorosa', 50, 700), s('208 stk.', 250, 700), s('Sedum telephium', 50, 686), s('282 stk.', 250, 686), s('Carpinus betulus', 50, 640), s('1631 stk.', 250, 640)])
    expect(zeilenAlsText(z)).toBe('Salvia nemorosa  |  208 stk.\nSedum telephium  |  282 stk.\n\nCarpinus betulus  |  1631 stk.')
  })
})
