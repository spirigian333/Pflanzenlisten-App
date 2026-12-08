import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { erkenneTyp, findeDateien, katalogDateiname, leseCsv, leseTabelle, robotsErlaubt, stueckeZuZeilen } from '../server/katalog'
import { decodePflanze } from '../src/lib/igarten'
import {
  findeEintraege,
  istBotanisch,
  istQualitaet,
  katalogErgebnis,
  kiAntwortLesen,
  kiPrompt,
  lesePreis,
  ratenZuordnung,
  textStuecke,
  zeilenZuEintraegen,
  type Katalog,
} from '../src/lib/katalog'
import { neuesProjekt, type Position } from '../src/lib/model'
import { preisUebernehmen } from '../src/lib/preise'
import { ROH } from './fixtures'

const P = new Map(ROH.map((r) => [r.id, decodePflanze(r)]))
const CALAMAGROSTIS = P.get(601)!
const NEPETA = P.get(291)!
const GERANIUM = P.get(284)!

describe('robots.txt', () => {
  const robots = `User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /shop/suche\nDisallow: /*?\nAllow: /shop/suche/hilfe\n`
  it('beachtet die Regeln für alle Programme', () => {
    expect(robotsErlaubt(robots, '/downloads/preisliste-2026.pdf')).toBe(true)
    expect(robotsErlaubt(robots, '/shop/suche?q=salvia')).toBe(false)
    expect(robotsErlaubt(robots, '/seite?x=1')).toBe(false)
    expect(robotsErlaubt(robots, '/shop/suche/hilfe')).toBe(true)
    expect(robotsErlaubt('', '/alles')).toBe(true)
  })
})

describe('Preislisten auf einer Webseite finden', () => {
  it('findet PDF-, Excel- und CSV-Links, Preislisten zuerst', () => {
    const html = `<a href="/agb.pdf">AGB</a><a href="https://cdn.example.ch/files/Preisliste_2026.pdf">Preisliste 2026 (PDF)</a>
      <a href="sortiment.xlsx">Sortiment Excel</a><a href="#oben">oben</a><a href="/kontakt">Kontakt</a>`
    const d = findeDateien(html, new URL('https://www.baumschule.ch/service/'))
    expect(d.map((x) => x.typ)).toEqual(['pdf', 'pdf', 'xlsx'])
    expect(d[0].url).toBe('https://cdn.example.ch/files/Preisliste_2026.pdf')
    expect(d.find((x) => x.typ === 'xlsx')!.url).toBe('https://www.baumschule.ch/service/sortiment.xlsx')
  })
  it('erkennt den Dateityp am Inhalt', () => {
    expect(erkenneTyp(Buffer.from('%PDF-1.7 ...'), 'application/octet-stream', 'x')).toBe('pdf')
    expect(erkenneTyp(Buffer.from('<!DOCTYPE html><html>'), '', 'x')).toBe('html')
    expect(erkenneTyp(Buffer.from('a;b;c'), 'text/csv', 'x')).toBe('csv')
    expect(() => erkenneTyp(Buffer.from([0xd0, 0xcf, 0x11]), '', 'liste.xls')).toThrow(/xlsx/)
  })
  it('macht aus dem Namen der Baumschule einen sicheren Dateinamen', () => {
    expect(katalogDateiname('Hauenstein AG, Rafz')).toBe('hauenstein_ag_rafz.json')
    expect(katalogDateiname('../../etc')).toBe('etc.json')
  })
})

describe('Dateien lesen', () => {
  it('CSV mit Semikolon und Anführungszeichen', () => {
    const z = leseCsv(`Name;Qualität;Preis\n"Salvia nemorosa 'Caradonna'";P9;5.80\n"Geranium ""Rozanne""";T;"6,20"\n`)
    expect(z).toEqual([
      ['Name', 'Qualität', 'Preis'],
      ["Salvia nemorosa 'Caradonna'", 'P9', '5.80'],
      ['Geranium "Rozanne"', 'T', '6,20'],
    ])
  })
  it('setzt PDF-Textstücke nach Position zu Zeilen und Zellen zusammen', () => {
    const z = stueckeZuZeilen([
      { str: 'Salvia', x: 40, y: 700, w: 24, h: 8 },
      { str: 'nemorosa', x: 66, y: 700, w: 36, h: 8 },
      { str: 'P9', x: 360, y: 700.5, w: 10, h: 8 },
      { str: '5.80', x: 450, y: 700, w: 16, h: 8 },
      { str: 'C2', x: 360, y: 686, w: 10, h: 8 },
      { str: '9.50', x: 450, y: 686, w: 16, h: 8 },
    ])
    expect(z).toEqual([
      ['Salvia nemorosa', 'P9', '5.80'],
      ['C2', '9.50'],
    ])
  })
  it('liest eine PDF-Preisliste und erkennt Name, Qualität und Preis', async () => {
    const t = await leseTabelle(await readFile(path.join(__dirname, 'preisliste-beispiel.pdf')), 'pdf')
    expect(t.seiten).toBe(1)
    const e = zeilenZuEintraegen(t.zeilen, ratenZuordnung(t))
    expect(e).toEqual([
      { name: "Salvia nemorosa 'Caradonna'", qualitaet: 'P9', preisCHF: 5.8 },
      { name: "Salvia nemorosa 'Caradonna'", qualitaet: 'C2', preisCHF: 9.5 },
      { name: 'Achillea millefolium', qualitaet: 'T', preisCHF: 4.9 },
      { name: 'Nepeta x faassenii', qualitaet: 'P9', preisCHF: 5.4 },
      { name: "Calamagrostis x acutiflora 'Karl Foerster'", qualitaet: 'C3', preisCHF: 14.8 },
      { name: 'Carpinus betulus', qualitaet: '2xv mB 60-80', preisCHF: 1108 },
    ])
  })
})

describe('Erkennen', () => {
  it('Preise im Schweizer Format', () => {
    expect(lesePreis('12.50')).toBe(12.5)
    expect(lesePreis("1'108.00")).toBe(1108)
    expect(lesePreis('CHF 4,80')).toBe(4.8)
    expect(lesePreis('7.–')).toBe(7)
    expect(lesePreis('60-80')).toBeUndefined()
    expect(lesePreis('2026')).toBeUndefined()
    expect(lesePreis('P9')).toBeUndefined()
  })
  it('botanische Namen und Qualitäten', () => {
    expect(istBotanisch("Salvia nemorosa 'Caradonna'")).toBe(true)
    expect(istBotanisch('Nepeta x faassenii')).toBe(true)
    expect(istBotanisch("Hosta 'Sum and Substance'")).toBe(true)
    expect(istBotanisch('Steppen-Salbei')).toBe(false)
    expect(istBotanisch('Preisliste 2026')).toBe(false)
    for (const q of ['T', 'P9', 'C2', 'mB 60-80', 'Sol 2xv 125-150', 'HOB 18/20', '2xv mB 60-80']) expect(istQualitaet(q), q).toBe(true)
    expect(istQualitaet('Katzenminze')).toBe(false)
  })
  it('rät die Spalten einer Excel-Tabelle', () => {
    const zeilen = [
      ['Art.-Nr.', 'Botanischer Name', 'Deutscher Name', 'Qualität', 'ab 1', 'ab 10'],
      ['1001', "Salvia nemorosa 'Caradonna'", 'Steppen-Salbei', 'P9', '5.80', '5.20'],
      ['1002', 'Geranium macrorrhizum', 'Felsen-Storchschnabel', 'T', '4.90', '4.50'],
      ['', '', '', 'C2', '9.80', '9.10'],
    ]
    const zu = ratenZuordnung({ typ: 'xlsx', zeilen, text: '' })
    expect(zu).toEqual({ name: 1, qualitaet: 3, preis: 4, nameVonOben: true })
    expect(zeilenZuEintraegen(zeilen, zu)).toEqual([
      { name: "Salvia nemorosa 'Caradonna'", qualitaet: 'P9', preisCHF: 5.8 },
      { name: 'Geranium macrorrhizum', qualitaet: 'T', preisCHF: 4.9 },
      { name: 'Geranium macrorrhizum', qualitaet: 'C2', preisCHF: 9.8 },
    ])
  })
})

describe('KI-Hilfe', () => {
  it('teilt langen Text in ganze Zeilen', () => {
    const text = Array.from({ length: 100 }, (_, i) => `Zeile ${i} | ${'x'.repeat(90)}`).join('\n')
    const s = textStuecke(text, 2000)
    expect(s.length).toBeGreaterThan(4)
    expect(s.join('\n')).toBe(text)
    expect(s.every((x) => x.length <= 2000)).toBe(true)
  })
  it('Prompt nennt Baumschule und Teil', () => {
    const p = kiPrompt('Hauenstein AG', 'Salvia | P9 | 5.80', 2, 5)
    expect(p).toContain('Hauenstein AG')
    expect(p).toContain('Teil 2 von 5')
    expect(p).toContain('Salvia | P9 | 5.80')
  })
  it('liest die Antwort der KI', () => {
    const e = kiAntwortLesen('Hier die Liste:\n```json\n[{"name":"Nepeta x faassenii","qualitaet":"P9","preis":5.4},{"name":"Ohne Preis","qualitaet":"T"},{"name":"Carpinus betulus","qualitaet":"2xv mB 60-80","preis":"1\'108.00"}]\n```')
    expect(e).toEqual([
      { name: 'Nepeta x faassenii', qualitaet: 'P9', preisCHF: 5.4 },
      { name: 'Carpinus betulus', qualitaet: '2xv mB 60-80', preisCHF: 1108 },
    ])
    expect(() => kiAntwortLesen('keine Ahnung')).toThrow(/JSON/)
  })
})

describe('Pflanzen im Katalog finden', () => {
  const k: Katalog = {
    lieferant: 'Hauenstein AG',
    stand: '2026-12-08T10:00:00.000Z',
    quelle: 'tabelle',
    datei: 'https://www.hauenstein-rafz.ch/preisliste.pdf',
    eintraege: [
      { name: "Calamagrostis x acutiflora 'Karl Foerster'", qualitaet: 'C3', preisCHF: 14.8 },
      { name: "Calamagrostis x acutiflora 'Karl Foerster'", qualitaet: 'P11', preisCHF: 8.2 },
      { name: 'Nepeta faassenii (Katzenminze)', qualitaet: 'P9', preisCHF: 5.4 },
      { name: 'Geranium macrorrhizum Spessart', qualitaet: 'C2', preisCHF: 9.9 },
      { name: "Geranium macrorrhizum 'Spessart'", qualitaet: 'P9', preisCHF: 6.1 },
    ],
  }
  it('findet die Pflanze mit genauem Namen, auch ohne Hybrid-x', () => {
    expect(findeEintraege(k, CALAMAGROSTIS).map((e) => e.qualitaet)).toEqual(['C3', 'P11'])
    expect(findeEintraege(k, NEPETA).map((e) => e.qualitaet)).toEqual(['P9'])
  })
  it('nimmt keine andere Sorte', () => {
    expect(findeEintraege(k, GERANIUM)).toEqual([])
    expect(katalogErgebnis(k, GERANIUM).gefunden).toBe(false)
  })
  it('übernimmt den Preis in die Position wie bei Roth', () => {
    const e = katalogErgebnis(k, CALAMAGROSTIS)
    expect(e.gefunden).toBe(true)
    const pos: Position = {
      id: 'a',
      plantId: 601,
      kuerzel: 'Ca',
      gruppe: 'Gräser',
      bereich: '',
      mengenmodus: 'stueck',
      stueckDirekt: 3,
      angebot: { lieferant: 'Hauenstein AG', qualitaet: 'P11', quelle: 'manuell' },
    }
    const x = preisUebernehmen(pos, e, CALAMAGROSTIS, false)
    expect(x?.angebot).toMatchObject({ preisCHF: 8.2, qualitaet: 'P11', quelle: 'adapter', stand: '2026-12-08', url: k.datei })
    expect(neuesProjekt().positionen).toEqual([])
  })
})
