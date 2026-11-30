// CSV für den Import in Vectorworks/CAD: Kürzel, Name, Pflanzabstand, Stückzahl.
import { stueck } from './berechnung'
import type { Pflanze } from './igarten'
import { gruppiere } from './liste'
import type { Projekt } from './model'

function feld(x: string | number | undefined): string {
  const s = x === undefined ? '' : String(x)
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function erzeugeCsv(projekt: Projekt, pflanzen: Map<number, Pflanze>): string {
  const zeilen = [['Kürzel', 'Botanischer Name', 'Deutscher Name', 'Gruppe', 'Bereich', 'Pflanzabstand cm', 'Stk/m²', 'Fläche m²', 'Stück']]
  for (const g of gruppiere(projekt, pflanzen)) {
    for (const z of g.zeilen) {
      const p = z.pos
      zeilen.push([
        p.kuerzel,
        `${z.botanisch}${z.sorte ? ' ' + z.sorte : ''}`,
        z.deutsch,
        g.gruppe,
        p.bereich,
        String(z.pflanze?.pflanzabstandCm ?? ''),
        p.mengenmodus === 'flaeche' ? String(p.stkProM2 ?? '') : '',
        p.mengenmodus === 'flaeche' ? String(p.flaecheM2 ?? '') : '',
        String(stueck(p)),
      ])
    }
  }
  // BOM, damit Excel die Umlaute richtig liest; Semikolon für Schweizer Excel
  return '﻿' + zeilen.map((z) => z.map(feld).join(';')).join('\r\n') + '\r\n'
}
