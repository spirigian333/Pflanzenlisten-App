import { useEffect, useRef, useState } from 'react'
import type { Pflanze } from '../lib/igarten'
import type { Position, Projekt } from '../lib/model'
import { hatAbfrage, ladeRoth, preisUebernehmen, type PreisErgebnis } from '../lib/preise'

export interface PreisZustand {
  laden?: boolean
  fehler?: string
  ergebnis?: PreisErgebnis
}

/**
 * Holt die Preise beim Lieferanten (zurzeit Roth), sobald eine Position diesen Lieferanten hat,
 * und trägt Preis, Qualität und Stk/m² automatisch ein.
 * Wechselt Lieferant oder Qualität, wird der Preis neu übernommen (auch über einen Hand-Preis).
 */
export function usePreise(
  projekt: Projekt,
  pflanzen: Map<number, Pflanze>,
  setProjekt: (f: (p: Projekt) => Projekt) => void,
): { preise: Record<number, PreisZustand>; nochmals: (id: number) => void } {
  const [preise, setPreise] = useState<Record<number, PreisZustand>>({})
  const angefragt = useRef(new Set<number>())
  const angewendet = useRef(new Map<string, string>()) // Position → «Lieferant|Qualität» beim letzten Übernehmen

  // 1) fehlende Abfragen starten (kurz verzögert, damit beim Tippen nicht jede Taste eine Abfrage auslöst)
  const offen = [...new Set(projekt.positionen.filter((p) => hatAbfrage(p.angebot.lieferant) || projekt.vergleich?.lieferanten.some(hatAbfrage)).map((p) => p.plantId))].filter(
    (id) => !angefragt.current.has(id),
  )
  const offenKey = offen.join(',')
  useEffect(() => {
    if (!offen.length) return
    const t = setTimeout(async () => {
      for (const id of offen) {
        if (angefragt.current.has(id)) continue
        const pf = pflanzen.get(id)
        if (!pf) continue
        angefragt.current.add(id)
        setPreise((alt) => ({ ...alt, [id]: { laden: true } }))
        try {
          const ergebnis = await ladeRoth(pf)
          setPreise((alt) => ({ ...alt, [id]: { ergebnis } }))
        } catch (e) {
          // kein automatischer neuer Versuch (keine Massenabfragen), in der Liste gibt es «Nochmals»
          setPreise((alt) => ({ ...alt, [id]: { fehler: e instanceof Error ? e.message : String(e) } }))
        }
      }
    }, 700)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offenKey])

  // 2) Ergebnisse in die Positionen übernehmen
  useEffect(() => {
    const aenderungen = new Map<string, Partial<Position>>()
    for (const pos of projekt.positionen) {
      const key = `${pos.angebot.lieferant ?? ''}|${(pos.angebot.qualitaet ?? '').trim()}`
      const vorher = angewendet.current.get(pos.id)
      if (!hatAbfrage(pos.angebot.lieferant)) {
        angewendet.current.set(pos.id, key)
        continue
      }
      const e = preise[pos.plantId]?.ergebnis
      if (!e) continue
      if (vorher === key) continue
      const erzwingen = vorher !== undefined // Lieferant oder Qualität wurde in dieser Sitzung geändert
      const x = preisUebernehmen(pos, e, pflanzen.get(pos.plantId), erzwingen)
      // Schlüssel nach der Übernahme (die Qualität kann sich ändern, z. B. leer → T)
      const neuQ = x?.angebot?.qualitaet ?? pos.angebot.qualitaet ?? ''
      angewendet.current.set(pos.id, `${pos.angebot.lieferant ?? ''}|${neuQ.trim()}`)
      if (x) aenderungen.set(pos.id, x)
    }
    if (aenderungen.size)
      setProjekt((p) => ({ ...p, positionen: p.positionen.map((ps) => (aenderungen.has(ps.id) ? { ...ps, ...aenderungen.get(ps.id) } : ps)) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projekt.positionen, preise])

  const nochmals = (id: number) => {
    angefragt.current.delete(id)
    setPreise((alt) => {
      const n = { ...alt }
      delete n[id]
      return n
    })
  }

  return { preise, nochmals }
}
