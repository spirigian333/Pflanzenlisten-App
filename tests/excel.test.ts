import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { stkProM2AusAbstand } from '../src/lib/berechnung'
import { decodePflanze } from '../src/lib/igarten'
import { neuesProjekt, type Position } from '../src/lib/model'
import { excelBuffer } from '../src/lib/excel'
import { ROH } from './fixtures'

const pflanzen = new Map(ROH.map((r) => [r.id, decodePflanze(r)]))

function p(plantId: number, x: Partial<Position>): Position {
  return {
    id: String(plantId),
    plantId,
    kuerzel: '',
    gruppe: 'Begleitstauden',
    bereich: '',
    mengenmodus: 'flaeche',
    stkProM2: stkProM2AusAbstand(pflanzen.get(plantId)!.pflanzabstandCm),
    angebot: { lieferant: 'Roth Pflanzen AG', qualitaet: 'T', quelle: 'manuell' },
    ...x,
  }
}

// Beispiel «Staudenplatz» aus der Aufgabe
const projekt = {
  ...neuesProjekt('Staudenplatz'),
  ort: 'Zürich',
  rabattGlobal: 10,
  mwstProzent: 8.1,
  positionen: [
    p(601, { gruppe: 'Leitstauden', flaecheM2: 2.6, angebot: { lieferant: 'Roth Pflanzen AG', qualitaet: 'C3', preisCHF: 19.7, quelle: 'manuell' } }),
    p(291, { flaecheM2: 8.55, angebot: { lieferant: 'Roth Pflanzen AG', qualitaet: 'T', preisCHF: 6.2, quelle: 'manuell' } }),
    p(284, { gruppe: 'Bodendecker', flaecheM2: 11.16, angebot: { lieferant: 'Roth Pflanzen AG', qualitaet: 'T', preisCHF: 6.2, quelle: 'manuell' } }),
    p(176, { gruppe: 'Zwiebelpflanzen', flaecheM2: 0.5, stkProM2: 100 }),
    p(197, { gruppe: 'Bäume', mengenmodus: 'stueck', stueckDirekt: 2, angebot: { lieferant: 'Roth Pflanzen AG', qualitaet: 'HOB 14/16', preisCHF: 620, quelle: 'manuell' } }),
    p(211, { gruppe: 'Sträucher/Hecke', mengenmodus: 'stueck', stueckDirekt: 3, angebot: { lieferant: 'Roth Pflanzen AG', qualitaet: 'LBU 100/125', preisCHF: 13.5, quelle: 'manuell' } }),
  ] as Position[],
}

async function lade() {
  const buf = await excelBuffer(projekt, pflanzen)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  return wb
}

function finde(ws: ExcelJS.Worksheet, text: string): number {
  for (let r = 1; r <= ws.rowCount; r++) if (String(ws.getCell(`B${r}`).value ?? '').startsWith(text)) return r
  throw new Error(`${text} nicht gefunden`)
}

describe('Excel-Export', () => {
  it('hat Kopf, Eingabezellen und Druckeinrichtung', async () => {
    const ws = (await lade()).getWorksheet('Pflanzenliste')!
    expect(ws.getCell('M1').value).toBe(0.1)
    expect(ws.getCell('M2').value).toBeCloseTo(0.081)
    expect(ws.getCell('B4').value).toBe('Botanischer Name')
    expect(ws.getCell('P4').value).toBe('Jan')
    expect(ws.getCell('AA4').value).toBe('Dez')
    expect(ws.pageSetup.orientation).toBe('landscape')
    expect(ws.pageSetup.paperSize).toBe(8)
    expect(ws.pageSetup.fitToWidth).toBe(1)
    expect(ws.pageSetup.printTitlesRow).toBe('4:4')
    expect(ws.headerFooter.oddFooter).toContain('Seite &P von &N')
    expect(ws.headerFooter.oddFooter).toContain('iGarten')
  })

  it('ordnet Gruppen in fester Reihenfolge', async () => {
    const ws = (await lade()).getWorksheet('Pflanzenliste')!
    const gruppen: string[] = []
    for (let r = 5; r <= ws.rowCount; r++) {
      const a = ws.getCell(`A${r}`).value
      if (typeof a === 'string') gruppen.push(a)
    }
    expect(gruppen).toEqual(['Bäume', 'Sträucher/Hecke', 'Leitstauden', 'Begleitstauden', 'Bodendecker', 'Zwiebelpflanzen'])
  })

  it('schreibt echte Formeln', async () => {
    const ws = (await lade()).getWorksheet('Pflanzenliste')!
    const r = finde(ws, 'Nepeta')
    expect(ws.getCell(`I${r}`).value).toBe(11.1)
    expect(ws.getCell(`J${r}`).value).toBe(8.55)
    expect((ws.getCell(`K${r}`).value as any).formula).toBe(`ROUNDUP(I${r}*J${r},0)`)
    expect((ws.getCell(`K${r}`).value as any).result).toBe(95)
    expect((ws.getCell(`M${r}`).value as any).formula).toBe('$M$1')
    expect((ws.getCell(`N${r}`).value as any).formula).toBe(`L${r}*(1-M${r})`)
    expect((ws.getCell(`O${r}`).value as any).formula).toBe(`K${r}*N${r}`)
    expect((ws.getCell(`O${r}`).value as any).result).toBeCloseTo(530.1)

    const baum = finde(ws, 'Acer')
    expect(ws.getCell(`I${baum}`).value).toBe('–')
    expect(ws.getCell(`K${baum}`).value).toBe(2)
  })

  it('hat Summe, MwSt. und Total als Formeln', async () => {
    const ws = (await lade()).getWorksheet('Pflanzenliste')!
    let sumRow = 0
    for (let r = 1; r <= ws.rowCount; r++) if (ws.getCell(`H${r}`).value === 'Summe Pflanzenlieferung exkl. MwSt.') sumRow = r
    expect(sumRow).toBeGreaterThan(0)
    expect((ws.getCell(`O${sumRow}`).value as any).formula).toMatch(/^SUM\(O5:O\d+\)$/)
    expect((ws.getCell(`O${sumRow + 1}`).value as any).formula).toBe(`O${sumRow}*$M$2`)
    expect((ws.getCell(`O${sumRow + 2}`).value as any).formula).toBe(`O${sumRow}+O${sumRow + 1}`)
    // Erwartete Summe: 3×19.7 + 95×6.2 + 124×6.2 + 50×0 + 2×620 + 3×13.5, alles −10 %
    const erwartet = (3 * 19.7 + 95 * 6.2 + 124 * 6.2 + 2 * 620 + 3 * 13.5) * 0.9
    expect((ws.getCell(`O${sumRow}`).value as any).result).toBeCloseTo(erwartet, 6)
    expect((ws.getCell(`O${sumRow + 2}`).value as any).result).toBeCloseTo(erwartet * 1.081, 6)
  })

  it('färbt den Blütenkalender', async () => {
    const ws = (await lade()).getWorksheet('Pflanzenliste')!
    const r = finde(ws, 'Galanthus')
    const fill = (c: string) => (ws.getCell(`${c}${r}`).fill as any)?.fgColor?.argb
    expect(fill('Q')).toBe('FFFFFFFF') // Feb, weiss
    expect(ws.getCell(`Q${r}`).value).toBe('Weiss')
    expect(fill('R')).toBe('FFFFFFFF') // Mär
    expect(fill('S')).toBe('FFD5EBC0') // Apr Laub
    const geranium = finde(ws, 'Geranium')
    expect((ws.getCell(`P${geranium}`).fill as any)?.fgColor?.argb).toBe('FFD5EBC0') // immergrün, Januar
  })

  it('erstellt die Legende mit Qualitäten und Farben', async () => {
    const ws = (await lade()).getWorksheet('Legende')!
    const texte: Record<string, string> = {}
    ws.eachRow((row) => {
      const a = row.getCell(1).value
      if (typeof a === 'string') texte[a] = String(row.getCell(2).value ?? '')
    })
    expect(texte['HOB 14/16']).toContain('Hochstamm mit Ballen')
    expect(texte['C3']).toContain('3 Liter')
    expect(texte['T']).toBe('Pflanze im Topf')
    const farben: string[] = []
    ws.eachRow((row) => farben.push(String(row.getCell(2).value ?? '')))
    expect(farben).toContain('Weiss')
    expect(farben).toContain('Laub- / Vegetationszeit')
  })
})
