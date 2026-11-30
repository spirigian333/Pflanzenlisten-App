// Excel-Export nach Ians Vorlage «Pflanzenliste_Staudenplatz.xlsx»:
// echte Formeln, Gruppenzeilen, farbiger Blütenkalender, Blatt «Legende», A3 quer.
import ExcelJS from 'exceljs'
import { MASSNAHME_FARBE, pflegeplan } from './pflege'
import { berechneSummen, berechneZeile } from './berechnung'
import { LAUB_HEX, LAUB_NAME, PALETTE } from './farben'
import type { Pflanze } from './igarten'
import { MONATE } from './igarten'
import { gruppiere } from './liste'
import type { Projekt } from './model'
import { qualitaetsText } from './qualitaet'

const FONT = 'Arial Narrow'
const ARGB = (hex: string) => 'FF' + hex.toUpperCase()
const FILL = (hex: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB(hex) } })
const KOPF_HEX = 'EFEFEA'
const ZEBRA_HEX = 'F7F7F3'
const EINGABE_HEX = 'FFF4C2'

const SPALTEN = [
  { key: 'A', titel: 'Nr.', breite: 4.5 },
  { key: 'B', titel: 'Botanischer Name', breite: 26 },
  { key: 'C', titel: 'Sorte', breite: 16 },
  { key: 'D', titel: 'Deutscher Name', breite: 23 },
  { key: 'E', titel: 'Höhe', breite: 11 },
  { key: 'F', titel: 'Blütenfarbe', breite: 11 },
  { key: 'G', titel: 'Blütezeit', breite: 9.5 },
  { key: 'H', titel: 'Qualität', breite: 15 },
  { key: 'I', titel: 'Stk/m² (iGarten)', breite: 9 },
  { key: 'J', titel: 'Fläche m²', breite: 8 },
  { key: 'K', titel: 'Stück gesamt', breite: 8 },
  { key: 'L', titel: 'Stückpreis CHF', breite: 10 },
  { key: 'M', titel: 'Rabatt', breite: 7 },
  { key: 'N', titel: 'Preis netto CHF', breite: 10 },
  { key: 'O', titel: 'Total pro Pflanze CHF', breite: 12 },
]
const MONATS_SPALTEN = ['P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA']
const KOPFZEILE = 4

function lieferantenText(projekt: Projekt): string {
  const l = [...new Set(projekt.positionen.map((p) => p.angebot.lieferant?.trim()).filter(Boolean))]
  return l.join(', ')
}

function datumCH(iso: string): string {
  const [j, m, t] = iso.split('-')
  return t && m && j ? `${Number(t)}.${Number(m)}.${j}` : iso
}

function esc(s: string): string {
  return s.replace(/&/g, '&&')
}

/** Bilder für die Bildspalte, pro Position (id). */
export type ExcelBilder = Map<string, { daten: ArrayBuffer | Uint8Array; ext: 'jpeg' | 'png' }>

const BILD_SPALTE = 28 // AB, rechts vom Blütenkalender (die Formelspalten bleiben wie in der Vorlage)

export function erzeugeWorkbook(projekt: Projekt, pflanzen: Map<number, Pflanze>, bilder?: ExcelBilder): ExcelJS.Workbook {
  const mitBild = !!bilder
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Pflanzenliste'
  wb.created = new Date()
  const ws = wb.addWorksheet('Pflanzenliste', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: KOPFZEILE }],
    pageSetup: {
      paperSize: 8 as any, // A3
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.7, bottom: 0.7, header: 0.3, footer: 0.3 },
      printTitlesRow: `${KOPFZEILE}:${KOPFZEILE}`,
    },
  })
  ws.properties.defaultRowHeight = 17
  SPALTEN.forEach((s, i) => (ws.getColumn(i + 1).width = s.breite))
  MONATS_SPALTEN.forEach((_, i) => (ws.getColumn(16 + i).width = 5.2))
  if (mitBild) ws.getColumn(BILD_SPALTE).width = 14

  const lieferanten = lieferantenText(projekt)
  const quellen = `Quellen: iGarten (Pflanzendaten, Stk/m²)${lieferanten ? `, ${lieferanten} (Qualität, Preis)` : ''}`
  ws.headerFooter.oddHeader = `&L&"${FONT},Bold"${esc(`Pflanzenliste ${projekt.name}`)}&R&"${FONT},Regular"${esc(projekt.untertitel || '')}`
  ws.headerFooter.oddFooter = `&L&"${FONT},Regular"&8${esc(quellen)}&C&"${FONT},Regular"Seite &P von &N&R&"${FONT},Regular"&D`

  // Titel und Eingabezellen
  ws.getCell('A1').value = 'Pflanzenliste'
  ws.getCell('A1').font = { name: 'Arial Black', size: 18 }
  const teile = [
    `${projekt.name} – ${projekt.untertitel || 'Pflanzplan'}`,
    projekt.ort,
    projekt.bearbeiter && `Bearbeitung: ${projekt.bearbeiter}`,
    projekt.datum && datumCH(projekt.datum),
    'Stk/m² nach iGarten',
    lieferanten && `Qualitäten und Preise: ${lieferanten}`,
  ].filter(Boolean)
  ws.getCell('A2').value = teile.join('  ·  ')
  ws.getCell('A2').font = { name: FONT, size: 10 }
  ws.getRow(1).height = 26

  const eingabe = (zelle: string, label: string, wert: number) => {
    const l = ws.getCell(zelle.replace('M', 'L'))
    l.value = label
    l.font = { name: FONT, size: 10, bold: true }
    l.alignment = { horizontal: 'right' }
    const c = ws.getCell(zelle)
    c.value = wert
    c.numFmt = '0.0%'
    c.font = { name: FONT, size: 10, bold: true }
    c.fill = FILL(EINGABE_HEX)
    c.border = { top: { style: 'thin', color: { argb: 'FFBBBBBB' } }, bottom: { style: 'thin', color: { argb: 'FFBBBBBB' } }, left: { style: 'thin', color: { argb: 'FFBBBBBB' } }, right: { style: 'thin', color: { argb: 'FFBBBBBB' } } }
  }
  eingabe('M1', 'Rabatt', projekt.rabattGlobal / 100)
  eingabe('M2', 'MwSt.', projekt.mwstProzent / 100)
  ws.getCell('N1').value = '← Eingabe (gelb)'
  ws.getCell('N1').font = { name: FONT, size: 8, color: { argb: 'FF777777' } }

  // Kopfzeile der Tabelle
  const kopf = ws.getRow(KOPFZEILE)
  kopf.height = 30
  ;[...SPALTEN.map((s) => s.titel), ...MONATE, ...(mitBild ? ['Bild (iGarten)'] : [])].forEach((t, i) => {
    const c = kopf.getCell(i + 1)
    c.value = t
    c.font = { name: FONT, size: 9, bold: true }
    c.fill = FILL(KOPF_HEX)
    c.alignment = { horizontal: i >= 15 ? 'center' : 'left', vertical: 'bottom', wrapText: true }
    c.border = { bottom: { style: 'medium', color: { argb: 'FF333333' } } }
  })

  let r = KOPFZEILE + 1
  let zebra = false
  const ersteDaten = r
  const hair: Partial<ExcelJS.Borders> = { bottom: { style: 'hair', color: { argb: 'FFCCCCCC' } } }
  const verwendeteQualitaeten = new Set<string>()
  const verwendeteFarben = new Set<string>()

  for (const g of gruppiere(projekt, pflanzen)) {
    const gz = ws.getRow(r)
    gz.height = 20
    gz.getCell(1).value = g.gruppe
    gz.getCell(1).font = { name: FONT, size: 11, bold: true }
    for (let c = 1; c <= (mitBild ? BILD_SPALTE : 27); c++) gz.getCell(c).border = { bottom: { style: 'thin', color: { argb: 'FF777777' } } }
    r++
    for (const z of g.zeilen) {
      const row = ws.getRow(r)
      const bild = bilder?.get(z.pos.id)
      row.height = mitBild ? 50 : 17
      if (mitBild) {
        row.getCell(BILD_SPALTE).border = hair
        if (zebra) row.getCell(BILD_SPALTE).fill = FILL(ZEBRA_HEX)
      }
      if (bild) {
        const id = wb.addImage({ buffer: bild.daten as ExcelJS.Buffer, extension: bild.ext })
        // 193 × 128 px Vorschaubild auf ca. 92 × 61 px verkleinert
        ws.addImage(id, { tl: { col: BILD_SPALTE - 1 + 0.05, row: r - 1 + 0.08 }, ext: { width: 92, height: 61 }, editAs: 'oneCell' })
      }
      const calc = berechneZeile(z.pos, projekt)
      const fl = z.pos.mengenmodus === 'flaeche'
      const q = z.pos.angebot.qualitaet?.trim() ?? ''
      if (q) verwendeteQualitaeten.add(q)
      const lieferantRabatt = projekt.rabattProLieferant[z.pos.angebot.lieferant?.trim() ?? '']
      const werte: Record<string, ExcelJS.CellValue> = {
        A: z.nr,
        B: z.botanisch,
        C: z.sorte || null,
        D: z.deutsch,
        E: z.hoehe,
        F: z.farbText,
        G: z.bluetezeit,
        H: q,
        I: fl ? (z.pos.stkProM2 ?? null) : '–',
        J: fl ? (z.pos.flaecheM2 ?? null) : '–',
        K: fl ? { formula: `ROUNDUP(I${r}*J${r},0)`, result: calc.stueck } : calc.stueck,
        L: z.pos.angebot.preisCHF ?? null,
        M: lieferantRabatt !== undefined ? lieferantRabatt / 100 : { formula: '$M$1', result: calc.rabatt },
        N: { formula: `L${r}*(1-M${r})`, result: calc.preisNetto },
        O: { formula: `K${r}*N${r}`, result: calc.total },
      }
      SPALTEN.forEach((s, i) => {
        const c = row.getCell(i + 1)
        c.value = werte[s.key]
        c.font = { name: FONT, size: 10, bold: s.key === 'K' || s.key === 'O' }
        c.alignment = { vertical: 'middle', horizontal: ['A', 'I', 'J', 'K', 'L', 'M', 'N', 'O'].includes(s.key) ? 'right' : 'left' }
        c.border = hair
        if (zebra) c.fill = FILL(ZEBRA_HEX)
      })
      if (fl) {
        row.getCell('I').numFmt = '0.0'
        row.getCell('J').numFmt = '0.0#'
      }
      row.getCell('L').numFmt = '#,##0.00'
      row.getCell('M').numFmt = '0%'
      if (lieferantRabatt !== undefined) row.getCell('M').fill = FILL(EINGABE_HEX)
      row.getCell('N').numFmt = '#,##0.00'
      row.getCell('O').numFmt = '#,##0.00'

      // Blütenkalender
      let beschriftet = false
      MONATS_SPALTEN.forEach((sp, i) => {
        const m = i + 1
        const c = row.getCell(sp)
        c.border = { left: { style: 'thin', color: { argb: 'FFD0D0D0' } }, bottom: { style: 'hair', color: { argb: 'FFCCCCCC' } } }
        if (z.bluetenMonate.has(m) && z.farbe) {
          c.fill = FILL(z.farbe.hex)
          verwendeteFarben.add(z.farbe.name)
          c.border = {
            left: { style: 'thin', color: { argb: 'FFD0D0D0' } },
            top: { style: 'thin', color: { argb: 'FF888888' } },
            bottom: { style: 'thin', color: { argb: 'FF888888' } },
          }
          if (!beschriftet) {
            c.value = z.farbe.name
            c.font = { name: FONT, size: 8, color: { argb: z.farbe.hex === '444444' ? 'FFFFFFFF' : 'FF222222' } }
            beschriftet = true
          }
        } else if (z.laubMonate.has(m)) {
          c.fill = FILL(LAUB_HEX)
        }
      })
      zebra = !zebra
      r++
    }
  }
  const letzteDaten = r - 1

  // Summen
  r += 1
  const summenZeile = r
  const summen = berechneSummen(projekt)
  const summe = (label: string, formel: string, result: number, fett = false) => {
    ws.mergeCells(`H${r}:N${r}`)
    const l = ws.getCell(`H${r}`)
    l.value = label
    l.font = { name: FONT, size: fett ? 11 : 10, bold: fett }
    l.alignment = { horizontal: 'right' }
    const o = ws.getCell(`O${r}`)
    o.value = { formula: formel, result }
    o.numFmt = '#,##0.00'
    o.font = { name: FONT, size: fett ? 11 : 10, bold: fett }
    o.alignment = { horizontal: 'right' }
    r++
    return o
  }
  const bereich = letzteDaten >= ersteDaten ? `O${ersteDaten}:O${letzteDaten}` : `O${ersteDaten}`
  summe('Summe Pflanzenlieferung exkl. MwSt.', `SUM(${bereich})`, summen.summe).border = {
    top: { style: 'medium', color: { argb: 'FF333333' } },
  }
  summe('zuzüglich MwSt.', `O${summenZeile}*$M$2`, summen.mwst)
  summe('Total Pflanzenlieferung inkl. MwSt. (CHF)', `O${summenZeile}+O${summenZeile + 1}`, summen.totalInkl, true).border = {
    top: { style: 'thin', color: { argb: 'FFBBBBBB' } },
    bottom: { style: 'double', color: { argb: 'FF333333' } },
  }

  // Hinweise
  r += 1
  const hinweise = [
    'Stückzahlen Stauden: =AUFRUNDEN(Stk/m² × Fläche). Gehölze: Stückzahl aus Plan.',
    `Preise: Stückpreise exkl. MwSt.${lieferanten ? ` (${lieferanten})` : ''}, Rabatt und MwSt. oben einstellbar. Qualitätskürzel siehe Blatt «Legende».`,
    'Blütenkalender: farbiges Feld = Blütezeit in Blütenfarbe, hellgrün = Laub-/Vegetationszeit (geschätzt). Pflanzendaten' + (mitBild ? ' und Bilder' : '') + ': iGarten (igarten.ch).',
  ]
  for (const h of hinweise) {
    const c = ws.getCell(`B${r++}`)
    c.value = h
    c.font = { name: FONT, size: 8, color: { argb: 'FF555555' } }
  }

  erzeugeLegende(wb, projekt, verwendeteQualitaeten, verwendeteFarben)
  erzeugePflegeplan(wb, projekt, pflanzen)
  return wb
}

function erzeugeLegende(wb: ExcelJS.Workbook, projekt: Projekt, qualitaeten: Set<string>, farben: Set<string>) {
  const ws = wb.addWorksheet('Legende', {
    pageSetup: { paperSize: 9 as any, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  })
  ws.headerFooter.oddHeader = `&L&"${FONT},Bold"${esc(`Pflanzenliste ${projekt.name} – Legende`)}`
  ws.headerFooter.oddFooter = `&C&"${FONT},Regular"Seite &P von &N&R&"${FONT},Regular"&D`
  ws.getColumn(1).width = 16
  ws.getColumn(2).width = 90
  ws.getCell('A1').value = 'Legende Pflanzqualitäten'
  ws.getCell('A1').font = { name: 'Arial Black', size: 14 }
  let r = 3
  const kopf = (a: string, b: string) => {
    const row = ws.getRow(r++)
    ;[a, b].forEach((t, i) => {
      const c = row.getCell(i + 1)
      c.value = t
      c.font = { name: FONT, size: 10, bold: true }
      c.fill = FILL(KOPF_HEX)
      c.border = { bottom: { style: 'medium', color: { argb: 'FF333333' } } }
    })
  }
  const zeile = (a: string, b: string) => {
    const row = ws.getRow(r++)
    row.getCell(1).value = a
    row.getCell(2).value = b
    row.getCell(1).font = { name: FONT, size: 10, bold: true }
    row.getCell(2).font = { name: FONT, size: 10 }
    row.getCell(2).alignment = { wrapText: true, vertical: 'top' }
  }
  kopf('Abkürzung', 'Bedeutung')
  const sortiert = [...qualitaeten].sort((a, b) => a.localeCompare(b, 'de-CH'))
  for (const q of sortiert) zeile(q, qualitaetsText(q, projekt.qualitaetsTexte) || '(Erklärung ergänzen)')
  zeile('Stk/m²', 'Anzahl Pflanzen pro m² gemäss Pflanzabstand iGarten')

  r++
  ws.getCell(`A${r++}`).value = 'Blütenfarben'
  ws.getCell(`A${r - 1}`).font = { name: FONT, size: 11, bold: true }
  for (const f of PALETTE.filter((p) => farben.has(p.name))) {
    ws.getCell(`A${r}`).fill = FILL(f.hex)
    ws.getCell(`A${r}`).border = { top: { style: 'thin', color: { argb: 'FF888888' } }, bottom: { style: 'thin', color: { argb: 'FF888888' } } }
    ws.getCell(`B${r}`).value = f.name
    ws.getCell(`B${r}`).font = { name: FONT, size: 10 }
    r++
  }
  ws.getCell(`A${r}`).fill = FILL(LAUB_HEX)
  ws.getCell(`B${r}`).value = LAUB_NAME
  ws.getCell(`B${r}`).font = { name: FONT, size: 10 }
}

export async function excelBuffer(projekt: Projekt, pflanzen: Map<number, Pflanze>, bilder?: ExcelBilder): Promise<ArrayBuffer> {
  const wb = erzeugeWorkbook(projekt, pflanzen, bilder)
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}

export function dateiname(projekt: Projekt, endung: string): string {
  const n = projekt.name.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '') || 'Projekt'
  return `Pflanzenliste_${n}.${endung}`
}

function erzeugePflegeplan(wb: ExcelJS.Workbook, projekt: Projekt, pflanzen: Map<number, Pflanze>) {
  const zeilen = pflegeplan(projekt, pflanzen)
  if (!zeilen.length) return
  const ws = wb.addWorksheet('Pflegeplan', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }],
    pageSetup: { paperSize: 8 as any, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '3:3' },
  })
  ws.headerFooter.oddHeader = `&L&"${FONT},Bold"${esc(`Pflegeplan ${projekt.name}`)}&R&"${FONT},Regular"${esc(projekt.untertitel || '')}`
  ws.headerFooter.oddFooter = `&L&"${FONT},Regular"&8Abgeleitet aus den Pflegehinweisen von iGarten (igarten.ch), Monate als Faustregel Mittelland&C&"${FONT},Regular"Seite &P von &N`
  ws.getColumn(1).width = 8
  ws.getColumn(2).width = 32
  for (let i = 0; i < 12; i++) ws.getColumn(3 + i).width = 13
  ws.getCell('A1').value = 'Pflegeplan'
  ws.getCell('A1').font = { name: 'Arial Black', size: 16 }
  const kopf = ws.getRow(3)
  ;['Kürzel', 'Pflanze', ...MONATE].forEach((t, i) => {
    const c = kopf.getCell(i + 1)
    c.value = t
    c.font = { name: FONT, size: 10, bold: true }
    c.fill = FILL(KOPF_HEX)
    c.alignment = { horizontal: i >= 2 ? 'center' : 'left' }
    c.border = { bottom: { style: 'medium', color: { argb: 'FF333333' } } }
  })
  let r = 4
  for (const z of zeilen) {
    const row = ws.getRow(r)
    row.getCell(1).value = z.kuerzel
    row.getCell(2).value = z.name
    row.getCell(2).font = { name: FONT, size: 10, italic: true }
    row.getCell(1).font = { name: FONT, size: 10 }
    let maxZeilen = 1
    for (let m = 1; m <= 12; m++) {
      const e = z.eintraege.filter((x) => x.monate.includes(m))
      const c = row.getCell(2 + m)
      c.border = { left: { style: 'thin', color: { argb: 'FFD0D0D0' } }, bottom: { style: 'hair', color: { argb: 'FFCCCCCC' } } }
      if (!e.length) continue
      c.value = e.map((x) => x.massnahme + (x.hinweis && x.massnahme === 'Teilen' ? ` (${x.hinweis})` : '')).join('\n')
      c.font = { name: FONT, size: 8 }
      c.alignment = { wrapText: true, vertical: 'top' }
      c.fill = FILL(MASSNAHME_FARBE[e[0].massnahme])
      maxZeilen = Math.max(maxZeilen, e.length)
    }
    if (!z.eintraege.length) {
      row.getCell(3).value = 'keine besondere Pflege'
      row.getCell(3).font = { name: FONT, size: 8, color: { argb: 'FF888888' } }
    }
    row.height = Math.max(17, 12 * maxZeilen + 4)
    r++
  }
}
