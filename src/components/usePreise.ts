import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Pflanze } from '../lib/igarten'
import { abonniereKataloge, alleKataloge, katalogErgebnis, katalogFuer, ladeKataloge } from '../lib/katalog'
import type { Position, Projekt } from '../lib/model'
import { hatAbfrage, istRoth, ladeRoth, preisUebernehmen, type PreisErgebnis } from '../lib/preise'

export interface PreisZustand {
  laden?: boolean
  fehler?: string
  ergebnis?: PreisErgebnis
}

/** Preiszustand einer Pflanze bei einem Lieferanten. */
export type PreisAbfrage = (plantId: number, lieferant: string | undefined) => PreisZustand | undefined

/**
 * Holt die Preise beim Lieferanten (Roth über die Webseite, andere aus einer eingelesenen Preisliste),
 * sobald eine Position diesen Lieferanten hat, und trägt Preis, Qualität und Stk/m² automatisch ein.
 * Wechselt Lieferant oder Qualität, wird der Preis neu übernommen (auch über einen Hand-Preis).
 */
export function usePreise(
  projekt: Projekt,
  pflanzen: Map<number, Pflanze>,
  setProjekt: (f: (p: Projekt) => Projekt) => void,
): { preise: PreisAbfrage; nochmals: (id: number) => void } {
  const [preise, setPreise] = useState<Record<number, PreisZustand>>({})
  const kataloge = useSyncExternalStore(abonniereKataloge, alleKataloge)
  useEffect(() => {
    ladeKataloge()
  }, [])
  const zustand: PreisAbfrage = (id, lieferant) => {
    const k = katalogFuer(lieferant)
    if (k) {
      const pf = pflanzen.get(id)
      return pf ? { ergebnis: katalogErgebnis(k, pf) } : undefined
    }
    return istRoth(lieferant) ? preise[id] : undefined
  }
  const angefragt = useRef(new Set<number>())
  const angewendet = useRef(new Map<string, string>()) // Position → «Lieferant|Qualität» beim letzten Übernehmen
  const katalogStand = useRef(new Map<string, string>()) // Position → Stand der Preisliste beim letzten Übernehmen

  // 1) fehlende Abfragen starten (kurz verzögert, damit beim Tippen nicht jede Taste eine Abfrage auslöst)
  const offen = [...new Set(projekt.positionen.filter((p) => istRoth(p.angebot.lieferant) || projekt.vergleich?.lieferanten.some(istRoth)).map((p) => p.plantId))].filter(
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
      const e = zustand(pos.plantId, pos.angebot.lieferant)?.ergebnis
      if (!e) continue
      // neu eingelesene Preisliste: automatische Preise auffrischen (Hand-Preise bleiben)
      const standNeu = katalogFuer(pos.angebot.lieferant) && katalogStand.current.get(pos.id) !== e.stand
      katalogStand.current.set(pos.id, e.stand)
      if (vorher === key && !standNeu) continue
      const erzwingen = vorher !== undefined && vorher !== key // Lieferant oder Qualität wurde in dieser Sitzung geändert
      const x = preisUebernehmen(pos, e, pflanzen.get(pos.plantId), erzwingen)
      // Schlüssel nach der Übernahme (die Qualität kann sich ändern, z. B. leer → T)
      const neuQ = x?.angebot?.qualitaet ?? pos.angebot.qualitaet ?? ''
      angewendet.current.set(pos.id, `${pos.angebot.lieferant ?? ''}|${neuQ.trim()}`)
      if (x) aenderungen.set(pos.id, x)
    }
    if (aenderungen.size)
      setProjekt((p) => ({ ...p, positionen: p.positionen.map((ps) => (aenderungen.has(ps.id) ? { ...ps, ...aenderungen.get(ps.id) } : ps)) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projekt.positionen, preise, kataloge])

  const nochmals = (id: number) => {
    angefragt.current.delete(id)
    setPreise((alt) => {
      const n = { ...alt }
      delete n[id]
      return n
    })
  }

  return { preise: zustand, nochmals }
}
