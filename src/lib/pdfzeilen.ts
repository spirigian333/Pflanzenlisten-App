// Textstücke einer PDF-Seite (pdf.js) zu Zeilen und Zellen zusammensetzen. Ohne pdf.js selbst,
// damit es im Server (Preislisten) und im Browser (Liste für die KI) gleich funktioniert.

export interface PdfStueck {
  str: string
  x: number
  y: number
  w: number
  h: number
}

export interface PdfZeile {
  y: number
  h: number
  zellen: string[]
}

/** Textstücke nach Position zu Zeilen (mit Höhe auf der Seite) zusammensetzen. */
export function stueckeZuZeilenMitPosition(stuecke: PdfStueck[]): PdfZeile[] {
  const sortiert = stuecke.filter((s) => s.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)
  const zeilen: PdfStueck[][] = []
  for (const s of sortiert) {
    const z = zeilen.at(-1)
    const toleranz = Math.max(2, (s.h || 8) * 0.4)
    if (z && Math.abs(z[0].y - s.y) <= toleranz) z.push(s)
    else zeilen.push([s])
  }
  return zeilen.map((z) => {
    z.sort((a, b) => a.x - b.x)
    const zellen: string[] = []
    let ende = -Infinity
    for (const s of z) {
      const luecke = s.x - ende
      const groesse = s.h || 8
      if (zellen.length && luecke < groesse * 0.9) zellen[zellen.length - 1] += (luecke > groesse * 0.15 ? ' ' : '') + s.str
      else zellen.push(s.str)
      ende = s.x + s.w
    }
    return { y: z[0].y, h: Math.max(...z.map((s) => s.h || 8)), zellen: zellen.map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean) }
  })
}

/** Textstücke einer PDF-Seite zu Zeilen und Zellen zusammensetzen (nach Position auf der Seite). */
export function stueckeZuZeilen(stuecke: PdfStueck[]): string[][] {
  return stueckeZuZeilenMitPosition(stuecke).map((z) => z.zellen)
}

/**
 * Zeilen als lesbaren Text: Zellen mit «  |  » getrennt, grössere Abstände als Leerzeile
 * (in Pflanzenlisten trennen sie oft die Gruppen, z. B. Stauden, Gehölze, Zwiebeln).
 */
export function zeilenAlsText(zeilen: PdfZeile[]): string {
  const aus: string[] = []
  zeilen.forEach((z, i) => {
    const vorher = zeilen[i - 1]
    if (vorher && vorher.y - z.y > Math.max(vorher.h, z.h) * 2.2) aus.push('')
    aus.push(z.zellen.join('  |  '))
  })
  return aus.join('\n')
}
