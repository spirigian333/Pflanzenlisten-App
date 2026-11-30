// Jahresaspekt: was im Beet in welchem Monat wirkt (Blüte, Frucht, Herbstfärbung, Winterstruktur).
import { kategorien, monateIn, type Pflanze } from './igarten'
import type { Position, Projekt } from './model'

export type Aspekt = 'Blüte' | 'Frucht' | 'Herbstfärbung' | 'Winterstruktur' | 'Rinde'

export const ASPEKT_BILDTYP: Record<Aspekt, string> = {
  Blüte: 'bluete',
  Frucht: 'frucht',
  Herbstfärbung: 'herbstfaerbung',
  Winterstruktur: 'winterhabitus',
  Rinde: 'rinde',
}

export interface AspektEintrag {
  pos: Position
  pflanze: Pflanze
  aspekt: Aspekt
}

const WINTER = new Set([11, 12, 1, 2, 3])

export function aspekteImMonat(projekt: Projekt, pflanzen: Map<number, Pflanze>, m: number): AspektEintrag[] {
  const out: AspektEintrag[] = []
  const gesehen = new Set<number>()
  for (const pos of projekt.positionen) {
    const p = pflanzen.get(pos.plantId)
    if (!p || gesehen.has(p.id)) continue
    gesehen.add(p.id)
    const k = kategorien(p)
    let a: Aspekt | undefined
    if (monateIn(p.bluete).has(m) && !p.bluetenfarben.every((b) => b === 1)) a = 'Blüte'
    else if (p.fruchtschmuck && monateIn(p.frucht).has(m)) a = 'Frucht'
    else if (p.herbstfaerbung && (m === 10 || m === 11)) a = 'Herbstfärbung'
    else if (WINTER.has(m) && (p.immergruen || k.has('graeser'))) a = 'Winterstruktur'
    else if (WINTER.has(m) && p.rindeZierwert) a = 'Rinde'
    else if (monateIn(p.bluete).has(m)) a = 'Blüte'
    if (a) out.push({ pos, pflanze: p, aspekt: a })
  }
  const ordnung: Aspekt[] = ['Blüte', 'Frucht', 'Herbstfärbung', 'Winterstruktur', 'Rinde']
  return out.sort((x, y) => ordnung.indexOf(x.aspekt) - ordnung.indexOf(y.aspekt))
}
