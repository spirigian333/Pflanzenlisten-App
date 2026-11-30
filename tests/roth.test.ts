import { describe, expect, it } from 'vitest'
import { normName, parseDetail, parseFormular, parsePreis, parseSuchergebnis, passendeTreffer, suchbegriff } from '../server/roth'

// Nachgebildetes HTML im Aufbau der Roth-Seiten (gekürzt)
const FORMULAR = `<form id="tx_indexedsearch" method="post" action="/pflanzenliste-kategorieuebersicht/produktuebersicht?tx_kochrothplantlist_list%5Baction%5D=search&amp;type=1677662742&amp;cHash=abc">
<input type="hidden" name="tx_kochrothplantlist_list[__referrer][@extension]" value="KochRothplantlist">
<input type="hidden" name="tx_kochrothplantlist_list[__trustedProperties]" value="{&quot;search&quot;:1}a0a9">
<input name="tx_kochrothplantlist_list[search]"></form>`

const zeile = (name: string, deutsch: string, gruppe: string, id: number) => `
<li class="c-info-row js-in-view"><a class="c-info-row__content" href="https://www.rothpflanzen.ch/detail/?x%5Bproduct%5D=${id}&amp;cHash=h${id}">
<div aria-label="Botanischer Name"><span class="c-info-row__title">Botanischer Name</span><h2 class="u-text-everglade">${name}</h2></div>
<div aria-label="Pflanze"><span class="c-info-row__title">Pflanze</span><p>${deutsch}</p></div>
<div aria-label="Warengruppe"><span class="c-info-row__title">Warengruppe</span><p>${gruppe}</p></div></a></li>`

const SUCHE = `<ul class="c-info-list__items js-partial-plants">
${zeile('Nepeta &#039;Walker&#039;s Low&#039;', 'Katzenminze', 'Stauden', 1)}
${zeile('Nepeta faassenii (x)', 'Katzenminze', 'Bodendecker', 2)}
${zeile('Calamagrostis acutiflora (x) &#039;Karl Foerster&#039;', 'Gartensandrohr', 'Gräser', 3)}
</ul>`

const angebot = (q: string, titel: string, preis: string) => `<li class="c-info-row c-info-row--slim js-in-view"><div class="l-row">
<div aria-label="Botanischer Name"><span class="c-info-row__title">Botanischer Name</span><div class="c-richtext "><abbr data-title="${titel}" tabindex="0">${q} <span>i</span></abbr></div></div>
<div aria-label="Ean"><span class="c-info-row__title">Basis Preis</span><div class="c-richtext "><p>
        ${preis} CHF
    </p></div></div></div></li>`

const DETAIL = `<h3>Bodendecker</h3><div><h4>Attribute:</h4><ul class="l-list-unstyled">
<li><strong>Höhe:</strong> 0.25 m</li><li><strong>Stück pro m2:</strong> 7 Stück Stück</li></ul></div>
<ul class="c-info-list__items">${angebot('T', 'Pflanze im Topf', '6.20')}${angebot('C3', 'Container 3 Liter', '19.70')}${angebot('HOB 18/20', 'Hochstamm mit Ballen, Stammumfang 18 bis 20 cm', "1'108.00")}</ul>`

describe('Roth-Adapter', () => {
  it('liest das Suchformular', () => {
    const f = parseFormular(FORMULAR)
    expect(f.action).toBe('https://www.rothpflanzen.ch/pflanzenliste-kategorieuebersicht/produktuebersicht?tx_kochrothplantlist_list%5Baction%5D=search&type=1677662742&cHash=abc')
    expect(f.felder).toContainEqual(['tx_kochrothplantlist_list[__trustedProperties]', '{"search":1}a0a9'])
  })
  it('liest Suchergebnisse', () => {
    const t = parseSuchergebnis(SUCHE)
    expect(t).toHaveLength(3)
    expect(t[1]).toEqual({ name: 'Nepeta faassenii (x)', deutsch: 'Katzenminze', warengruppe: 'Bodendecker', url: 'https://www.rothpflanzen.ch/detail/?x%5Bproduct%5D=2&cHash=h2' })
    expect(t[0].name).toBe("Nepeta 'Walker's Low'")
  })
  it('vergleicht Namen unabhängig von Hybrid-x und Anführungszeichen', () => {
    expect(normName('Nepeta faassenii (x)')).toBe(normName('Nepeta x faassenii'))
    expect(normName("Calamagrostis acutiflora (x) 'Karl Foerster'")).toBe(normName("Calamagrostis x acutiflora 'Karl Foerster'"))
    const t = parseSuchergebnis(SUCHE)
    expect(passendeTreffer(t, ['Nepeta x faassenii']).map((x) => x.name)).toEqual(['Nepeta faassenii (x)'])
    expect(suchbegriff("Calamagrostis x acutiflora 'Karl Foerster'")).toBe('Calamagrostis acutiflora')
  })
  it('liest Qualitäten, Preise und Stk/m²', () => {
    const d = parseDetail(DETAIL)
    expect(d.stkProM2).toBe(7)
    expect(d.angebote).toEqual([
      { qualitaet: 'T', qualitaetText: 'Pflanze im Topf', preisCHF: 6.2 },
      { qualitaet: 'C3', qualitaetText: 'Container 3 Liter', preisCHF: 19.7 },
      { qualitaet: 'HOB 18/20', qualitaetText: 'Hochstamm mit Ballen, Stammumfang 18 bis 20 cm', preisCHF: 1108 },
    ])
  })
  it('liest Schweizer Preise', () => {
    expect(parsePreis("1'554.00 CHF")).toBe(1554)
    expect(parsePreis('6.20 CHF')).toBe(6.2)
  })
})
