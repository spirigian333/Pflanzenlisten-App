import { describe, expect, it } from 'vitest'
import { botanischerName, erkenneShop, groesseAusText, leseKategorieseite, leseProduktseite } from '../server/shop'
import { decodePflanze } from '../src/lib/igarten'
import { eintraegeZusammen, findeEintraege, shopZuEintraegen, type Katalog } from '../src/lib/katalog'
import { ROH } from './fixtures'

const P = new Map(ROH.map((r) => [r.id, decodePflanze(r)]))

// Nachgebildet im Aufbau eines Shopware-Shops (wie Hauenstein): Microdata Product mit AggregateOffer und Offer-Zeile
const produktseite = (deutsch: string, botanisch: string, groesse: string, preis: string) => `<!DOCTYPE html><html><head>
<title>${deutsch}, ${botanisch} | Baumschule Muster AG</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","url":"https://shop.example.ch/"}]}</script></head>
<body><div class="cms-page" itemscope itemtype="https://schema.org/Product">
<meta itemprop="name" content="${deutsch}"><meta itemprop="sku" content="002235571538245">
<h1 class="product-detail-description-title">${deutsch}</h1><h2 class="h4 product-detail-description-subtitle">${botanisch}</h2>
<div itemprop="offers" itemscope itemtype="https://schema.org/AggregateOffer">Vorhandene Grössen
<meta itemprop="lowPrice" content="7.65"><meta itemprop="highPrice" content="${preis}"><meta itemprop="priceCurrency" content="CHF">
<div class="product-block-prices-row" itemprop="offers" itemscope itemtype="https://schema.org/Offer">
<meta itemprop="priceCurrency" content="CHF"><meta itemprop="availability" content="InStock">
<div class="label">Anzahl</div><div class="amSub">-</div><div class="amAdd">+</div><div class="label size">Form / Grösse</div>
<div class="size">${groesse}</div><div class="price">CHF ${Number(preis).toFixed(2)}<span class="star">*</span></div><meta itemprop="price" content="${preis}">
</div></div>
<p>ab 10 Stück 5% Rabatt</p><a class="product-detail-tax-link">Preise inkl. MwSt. zzgl. Versandkosten</a>
<div class="product-slider"><div class="card product-box"><a class="product-name" href="/shop/anderes">Anderes</a></div></div>
</div></body></html>`

const box = (slug: string, name: string, bot: string, preis: string) => `<div class="card product-box box-standard"><div class="card-body">
<span class="product-image-link"><img></span><button class="btn header-actions-btn"></button>
<div class="product-info"><a class="product-name stretched-link" href="https://shop.example.ch/shop/${slug}">${name}</a> <span class="product-name-botany">${bot}</span>
<p class="product-price">CHF ${preis}</p><a class="btn btn-cart" href="https://shop.example.ch/shop/${slug}">Details &gt;</a></div></div></div>`

const kategorie = `<html><head><title>Ziergräser online kaufen</title></head><body>
${box('bergreitgras-calamagrostis-varia', 'Bergreitgras', 'Calamagrostis varia', '9.00')}
${box('baerenfellschwingel-festuca-gautieri', 'Bärenfellschwingel', 'Festuca gautieri', '6.20')}
${box('rutenhirse-heavy-metal-panicum-virgatum-heavy-metal', 'Rutenhirse Heavy Metal', 'Panicum virgatum Heavy Metal', '20.40')}
<ul class="pagination"><li class="page-item page-first disabled"><a class="page-link" href="?p=1" data-page="1">«</a></li>
<li class="page-item active"><a class="page-link" href="?p=1" data-page="1">1</a></li><li class="page-item"><a class="page-link" href="?p=2" data-page="2">2</a></li>
<li class="page-item page-last"><a class="page-link" href="?p=5" data-page="5">»</a></li></ul></body></html>`

describe('Shop-Leser', () => {
  it('liest Name, Grösse und Preis einer Produktseite (Microdata)', () => {
    const p = leseProduktseite(produktseite('Amberbaum', 'Liquidambar styraciflua', 'C 100- 125', '115'), 'https://shop.example.ch/shop/amberbaum')!
    expect(p.name).toBe('Liquidambar styraciflua')
    expect(p.angebote).toEqual([{ qualitaet: 'C 100-125', preis: 115, waehrung: 'CHF' }])
    expect(p.inklMwst).toBe(true)
  })
  it('erkennt Sorten ohne Anführungszeichen über den Seitentitel', () => {
    const p = leseProduktseite(produktseite('Abelie Edward Goucher', 'Abelia Edward Goucher', 'C 70- 80', '88'), 'u')!
    expect(p.name).toBe('Abelia Edward Goucher')
    expect(p.angebote[0]).toMatchObject({ qualitaet: 'C 70-80', preis: 88 })
  })
  it('liest JSON-LD mit mehreren Angeboten', () => {
    const html = `<html><head><title>Salbei</title><script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: "Salvia nemorosa 'Caradonna'",
      offers: [
        { '@type': 'Offer', name: 'P9', price: '5.80', priceCurrency: 'CHF' },
        { '@type': 'Offer', name: 'Topf 2 l', price: 9.5, priceCurrency: 'CHF' },
      ],
    })}</script></head><body>Preise exkl. MwSt.</body></html>`
    const p = leseProduktseite(html, 'u')!
    expect(p.name).toBe("Salvia nemorosa 'Caradonna'")
    expect(p.angebote.map((a) => [a.qualitaet, a.preis])).toEqual([
      ['P9', 5.8],
      ['Topf 2 l', 9.5],
    ])
    expect(p.inklMwst).toBe(false)
  })
  it('ohne strukturierte Preisdaten: keine Produktseite', () => {
    expect(leseProduktseite('<html><body><h1>Rosen</h1>CHF 12.00</body></html>', 'u')).toBeUndefined()
  })
  it('findet Produkte und Seiten einer Kategorie', () => {
    const k = leseKategorieseite(kategorie, new URL('https://shop.example.ch/shop/stauden/ziergraeser/'))
    expect(k.produkte).toEqual([
      'https://shop.example.ch/shop/bergreitgras-calamagrostis-varia',
      'https://shop.example.ch/shop/baerenfellschwingel-festuca-gautieri',
      'https://shop.example.ch/shop/rutenhirse-heavy-metal-panicum-virgatum-heavy-metal',
    ])
    expect(k.seiten).toEqual([2, 3, 4, 5].map((n) => `https://shop.example.ch/shop/stauden/ziergraeser/?p=${n}`))
    expect(erkenneShop(kategorie, new URL('https://shop.example.ch/shop/stauden/ziergraeser/'))).toEqual({ art: 'kategorie', produkte: 3, seiten: 5 })
    expect(erkenneShop(produktseite('A', 'Acer campestre', 'C 3', '20'), new URL('https://shop.example.ch/shop/a'))?.art).toBe('produkt')
  })
  it('Hilfsfunktionen', () => {
    expect(groesseAusText('Anzahl - + Form / Grösse C 3 CHF 20.40*')).toBe('C 3')
    expect(botanischerName(['Bergreitgras, Calamagrostis varia | Hauenstein AG'])).toBe('Calamagrostis varia')
  })
})

describe('Shop-Preise in der App', () => {
  it('rechnet Preise inkl. MwSt. auf exkl. um', () => {
    const { eintraege, inklMwst } = shopZuEintraegen(
      [{ url: 'u', name: 'Calamagrostis varia', nameRoh: '', inklMwst: true, angebote: [{ qualitaet: 'C', preis: 9, waehrung: 'CHF' }] }],
      8.1,
    )
    expect(inklMwst).toBe(true)
    expect(eintraege).toEqual([{ name: 'Calamagrostis varia', qualitaet: 'C', preisCHF: 8.33 }])
  })
  it('findet Sorten, die ohne Art geschrieben sind, und verwechselt Art und Sorte nicht', () => {
    const k: Katalog = {
      lieferant: 'Muster',
      stand: '2026-12-08',
      quelle: 'shop',
      eintraege: [
        { name: 'Calamagrostis Karl Foerster', qualitaet: 'C 3', preisCHF: 18.5 },
        { name: 'Geranium macrorrhizum Spessart', qualitaet: 'C 2', preisCHF: 9 },
      ],
    }
    expect(findeEintraege(k, P.get(601)!).map((e) => e.preisCHF)).toEqual([18.5])
    expect(findeEintraege(k, P.get(284)!)).toEqual([]) // Art ohne Sorte ≠ Sorte 'Spessart'
  })
  it('führt mehrere Kategorien zusammen', () => {
    const a = [{ name: 'Acer campestre', qualitaet: 'C 3', preisCHF: 20 }]
    const b = [
      { name: 'Acer campestre', qualitaet: 'C3', preisCHF: 21 },
      { name: 'Corylus avellana', qualitaet: 'C 5', preisCHF: 30 },
    ]
    expect(eintraegeZusammen(a, b)).toEqual(b)
  })
})

describe('Vorgabe-Qualität', () => {
  it('nimmt die einzige Grösse, wenn «T» nicht angeboten wird', async () => {
    const { waehleAngebot } = await import('../src/lib/preise')
    const eins = [{ qualitaet: 'P 9', qualitaetText: '', preisCHF: 5.74, warengruppe: '', url: '' }]
    expect(waehleAngebot(eins, 'T')?.qualitaet).toBe('P 9')
    expect(waehleAngebot(eins, 'C7')).toBeUndefined()
    expect(waehleAngebot([...eins, { ...eins[0], qualitaet: 'C 2' }], 'T')).toBeUndefined()
  })
})
