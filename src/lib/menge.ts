// Stk/m² automatisch bestimmen: iGarten-Pflanzabstand, sonst Roth-Angabe «Stück pro m2»
// (wird nachgeladen, siehe preise.ts), bis dahin Schätzung nach Wuchshöhe.
import { stkProM2AusAbstand } from './berechnung'
import type { Pflanze } from './igarten'

/**
 * Faustregel nach Wuchshöhe, wenn iGarten keinen Pflanzabstand kennt.
 * Werte entsprechen gängigen Pflanzabständen: 25 cm ≈ 16, 30 cm ≈ 11, 40 cm ≈ 6, 50 cm ≈ 4, 70 cm ≈ 2 Stk/m².
 */
export function stkSchaetzung(p: Pflanze): number {
  const h = p.hoeheBis ?? p.hoeheVon ?? 0.5
  if (h <= 0.15) return 16
  if (h <= 0.3) return 11.1
  if (h <= 0.6) return 6.3
  if (h <= 1.0) return 4
  if (h <= 1.6) return 2
  return 1
}

export function stkVorschlag(p: Pflanze): { stk: number; quelle: 'igarten' | 'schaetzung' } {
  const aus = stkProM2AusAbstand(p.pflanzabstandCm)
  if (aus !== undefined) return { stk: aus, quelle: 'igarten' }
  return { stk: stkSchaetzung(p), quelle: 'schaetzung' }
}
