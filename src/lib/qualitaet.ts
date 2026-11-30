// Erklärtexte zu den Qualitätskürzeln der Baumschulen (Legende im Excel).
// Eigene Texte im Projekt (qualitaetsTexte) haben Vorrang.

const BIS = (a: string, b: string) => `${a} bis ${b}`

export function erklaereQualitaet(code: string): string {
  const c = code.trim()
  if (!c) return ''
  let m: RegExpMatchArray | null
  let wr = ''
  let k = c
  if (/\(WR\)\s*$/i.test(k)) {
    wr = ', Wildrose'
    k = k.replace(/\s*\(WR\)\s*$/i, '')
  }
  const hoehe = (a: string, b: string, zusatz = '') => `Höhe ${BIS(a, b)} cm${zusatz}`
  if (/^T$/i.test(k)) return 'Pflanze im Topf' + wr
  if ((m = k.match(/^T\s*(\d+(?:[.,]\d+)?)$/i))) return `Pflanze im Topf, Topfvolumen ${m[1].replace(',', '.')} Liter${wr}`
  if ((m = k.match(/^P\s*(\d+)$/i))) return `Pflanze im Topf, Topfdurchmesser ${m[1]} cm${wr}`
  if ((m = k.match(/^C\s*(\d+(?:[.,]\d+)?)$/i))) return `Pflanze im Container, Topfvolumen ${m[1].replace(',', '.')} Liter${wr}`
  if ((m = k.match(/^C\s+(\d+)\/(\d+)$/i))) return `Pflanze im Container, ${hoehe(m[1], m[2], ' (ohne Topf gemessen)')}${wr}`
  if ((m = k.match(/^MB\s+(\d+)\/(\d+)$/i))) return `Pflanze mit Ballen, ${hoehe(m[1], m[2], ' (ohne Ballen gemessen)')}${wr}`
  if ((m = k.match(/^OB\s+(\d+)\/(\d+)$/i))) return `Pflanze wurzelnackt (ohne Ballen), ${hoehe(m[1], m[2])}${wr}`
  if ((m = k.match(/^LBU\s+(\d+)\/(\d+)$/i))) return `Leichter Busch, wurzelnackt, ${hoehe(m[1], m[2])} (Forstqualität)${wr}`
  if ((m = k.match(/^LBUC\s+(\d+)\/(\d+)$/i))) return `Leichter Busch im Container, ${hoehe(m[1], m[2])} (Forstqualität)${wr}`
  if ((m = k.match(/^HE([BC])\s+(\d+)\/(\d+)$/i)))
    return `Heckenpflanze ${m[1].toUpperCase() === 'B' ? 'mit Ballen' : 'im Container'}, ${hoehe(m[2], m[3])}${wr}`
  if ((m = k.match(/^EX([BC])\s+(\d+)\/(\d+)$/i)))
    return `Solitär aus weitem Stand, ${m[1].toUpperCase() === 'B' ? 'mit Ballen' : 'im Container'}, ${hoehe(m[2], m[3])}${wr}`
  if ((m = k.match(/^MST([BC])\s+(\d+)\/(\d+)$/i)))
    return `Mehrstämmig, ${m[1].toUpperCase() === 'B' ? 'mit Ballen' : 'im Container'}, ${hoehe(m[2], m[3])}${wr}`
  if ((m = k.match(/^(HO|HU|HA|ST)([BC])\s+(\d+)\/(\d+)$/i))) {
    const art = { HO: 'Hochstamm', HU: 'Hochstamm, unverpflanzt', HA: 'Halbstamm', ST: 'Stammbusch' }[m[1].toUpperCase()]
    return `${art} ${m[2].toUpperCase() === 'B' ? 'mit Ballen' : 'im Container'}, Stammumfang ${BIS(m[3], m[4])} cm (1 m über Boden gemessen)${wr}`
  }
  return ''
}

export function qualitaetsText(code: string, eigene: Record<string, string> = {}): string {
  return eigene[code.trim()] ?? erklaereQualitaet(code)
}
