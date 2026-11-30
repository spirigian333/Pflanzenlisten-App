import { useState } from 'react'
import { chf, stueck } from '../lib/berechnung'
import type { Pflanze } from '../lib/igarten'
import type { Position, Projekt } from '../lib/model'
import { hatAbfrage, ROTH } from '../lib/preise'
import { berechneVergleich, rabattFuer } from '../lib/vergleich'
import { ZahlFeld } from './Felder'
import type { PreisZustand } from './usePreise'

/** Kostenvergleich: dieselbe Liste mit mehreren Lieferanten nebeneinander. */
export default function Kostenvergleich({
  projekt,
  pflanzen,
  preise,
  onProjekt,
}: {
  projekt: Projekt
  pflanzen: Map<number, Pflanze>
  preise: Record<number, PreisZustand>
  onProjekt: (f: (p: Projekt) => Projekt) => void
}) {
  const [neu, setNeu] = useState('')
  const lief = projekt.vergleich?.lieferanten ?? []
  const v = berechneVergleich(projekt, pflanzen, (id) => preise[id]?.ergebnis)
  const setLief = (l: string[]) => onProjekt((p) => ({ ...p, vergleich: { lieferanten: l } }))
  const setPreis = (pos: Position, l: string, n: number | undefined) =>
    onProjekt((p) => ({
      ...p,
      positionen: p.positionen.map((x) => {
        if (x.id !== pos.id) return x
        const vp = { ...(x.vergleichPreise ?? {}) }
        if (n === undefined) delete vp[l]
        else vp[l] = n
        return { ...x, vergleichPreise: vp }
      }),
    }))

  function uebernehmen(nurBeste: boolean, spalte?: number) {
    onProjekt((p) => ({
      ...p,
      positionen: p.positionen.map((x) => {
        const i = nurBeste ? v.bester.get(x.id) : spalte
        const preis = i === undefined ? undefined : v.preise.get(x.id)?.[i]
        if (i === undefined || preis === undefined) return x
        return { ...x, angebot: { ...x.angebot, lieferant: lief[i], preisCHF: preis, stand: new Date().toISOString().slice(0, 10), quelle: hatAbfrage(lief[i]) ? 'adapter' : 'manuell' } }
      }),
    }))
  }

  const hinzufuegen = () => {
    const l = neu.trim()
    if (l && !lief.includes(l)) setLief([...lief, l])
    setNeu('')
  }
  const vorschlaege = [ROTH, 'Hauenstein AG', 'Zulauf AG', ...projekt.positionen.map((p) => p.angebot.lieferant?.trim() ?? '')].filter((x, i, a) => x && a.indexOf(x) === i && !lief.includes(x))
  const minTotal = Math.min(...v.spalten.filter((s) => !s.fehlend).map((s) => s.total))

  return (
    <section className="space-y-3 rounded border border-stone-200 bg-white p-3 text-sm">
      <div>
        <h2 className="font-semibold">Kostenvergleich</h2>
        <p className="text-xs text-stone-500">Preise von Roth werden automatisch geholt, für andere Lieferanten trägst du die Stückpreise ein. Rabatte pro Lieferant aus den Einstellungen werden berücksichtigt.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input className="feld w-48" list="vergleich-lief" placeholder="Lieferant hinzufügen" value={neu} onChange={(e) => setNeu(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && hinzufuegen()} />
        <datalist id="vergleich-lief">
          {vorschlaege.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
        <button className="knopf" onClick={hinzufuegen} disabled={!neu.trim()}>
          Hinzufügen
        </button>
        {lief.length === 0 &&
          vorschlaege.slice(0, 3).map((l) => (
            <button key={l} className="text-emerald-800 underline" onClick={() => setLief([...lief, l])}>
              + {l}
            </button>
          ))}
      </div>
      {lief.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-xs tabular-nums">
            <thead className="bg-stone-100 text-stone-600">
              <tr>
                <th className="px-2 py-1 text-left">Pflanze</th>
                <th className="px-2 text-right">Stück</th>
                <th className="px-2 text-left">Qualität</th>
                {lief.map((l, i) => (
                  <th key={l} className="px-2 text-right">
                    {l}
                    <button className="ml-1 text-stone-400 hover:text-red-700" title="Entfernen" onClick={() => setLief(lief.filter((_, j) => j !== i))}>
                      ✕
                    </button>
                    {rabattFuer(projekt, l) > 0 && <div className="font-normal">−{Math.round(rabattFuer(projekt, l) * 100)} %</div>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {projekt.positionen.map((pos) => {
                const p = pflanzen.get(pos.plantId)
                const pr = v.preise.get(pos.id) ?? []
                const best = v.bester.get(pos.id)
                return (
                  <tr key={pos.id} className="border-t border-stone-100">
                    <td className="px-2 py-0.5">
                      <span className="mr-1 font-mono text-stone-500">{pos.kuerzel}</span>
                      <i>{p?.vollname}</i>
                    </td>
                    <td className="px-2 text-right">{stueck(pos)}</td>
                    <td className="px-2">{pos.angebot.qualitaet}</td>
                    {lief.map((l, i) => {
                      const auto = hatAbfrage(l) && pos.vergleichPreise?.[l] === undefined
                      const laden = hatAbfrage(l) && !preise[pos.plantId]?.ergebnis && !preise[pos.plantId]?.fehler
                      return (
                        <td key={l} className={`px-1 text-right ${best === i ? 'bg-emerald-50' : ''}`}>
                          {auto ? (
                            <span className={pr[i] === undefined ? 'text-amber-700' : ''} title={pr[i] === undefined ? 'nicht im Sortiment oder Qualität fehlt' : 'automatisch von Roth'}>
                              {laden ? '…' : pr[i] === undefined ? 'fehlt' : pr[i]!.toFixed(2)}
                            </span>
                          ) : (
                            <ZahlFeld className="w-20 py-0.5" wert={pr[i]} placeholder="CHF" onWert={(n) => setPreis(pos, l, n)} />
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="border-t-2 border-stone-300 font-semibold">
              <tr>
                <td className="px-2 py-1" colSpan={3}>
                  Total netto exkl. MwSt.
                </td>
                {v.spalten.map((s, i) => (
                  <td key={s.lieferant} className={`px-2 text-right ${!s.fehlend && s.total === minTotal ? 'text-emerald-700' : ''}`}>
                    {chf(s.total)}
                    {s.fehlend > 0 && <div className="font-normal text-amber-700">{s.fehlend} ohne Preis</div>}
                    <button className="mt-1 block w-full text-right font-normal text-emerald-800 underline" onClick={() => uebernehmen(false, i)}>
                      Alle von {s.lieferant.split(' ')[0]} übernehmen
                    </button>
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
          {lief.length > 1 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span>
                Günstigste Kombination (jede Pflanze beim günstigsten Lieferanten): <b>{chf(v.totalBeste)}</b>
              </span>
              <button className="knopf" onClick={() => uebernehmen(true)}>
                Günstigste in die Liste übernehmen
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
