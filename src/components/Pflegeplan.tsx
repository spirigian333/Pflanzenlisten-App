import { MONATE, type Pflanze } from '../lib/igarten'
import type { Projekt } from '../lib/model'
import { MASSNAHME_FARBE, pflegeplan, pflegeProMonat } from '../lib/pflege'

/** Pflegeplan: Massnahmen pro Pflanze und Monat (aus dem iGarten-Pflegetext abgeleitet). */
export default function Pflegeplan({ projekt, pflanzen }: { projekt: Projekt; pflanzen: Map<number, Pflanze> }) {
  const zeilen = pflegeplan(projekt, pflanzen)
  const monate = pflegeProMonat(zeilen)
  if (!zeilen.length) return <div className="rounded border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">Füge zuerst Pflanzen zur Liste hinzu.</div>
  return (
    <section className="space-y-4 rounded border border-stone-200 bg-white p-3">
      <div>
        <h2 className="font-semibold">Pflegeplan</h2>
        <p className="text-xs text-stone-500">Aus den Pflegehinweisen von iGarten abgeleitet, Monate als Faustregel für das Mittelland. Erscheint im Excel als zweites Blatt.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse text-xs">
          <thead>
            <tr>
              <th className="w-56 text-left font-normal text-stone-500" />
              {MONATE.map((m) => (
                <th key={m} className="w-[6%] text-center font-normal text-stone-500">
                  {m}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z) => (
              <tr key={z.kuerzel + z.name} className="border-t border-stone-100 align-top">
                <td className="py-1 pr-2">
                  <span className="mr-1 font-mono text-stone-500">{z.kuerzel}</span>
                  <i>{z.name}</i>
                  {z.eintraege.length === 0 && <div className="text-stone-400">keine besondere Pflege</div>}
                </td>
                {MONATE.map((_, i) => {
                  const e = z.eintraege.filter((x) => x.monate.includes(i + 1))
                  return (
                    <td key={i} className="border-l border-stone-100 p-0.5">
                      {e.map((x) => (
                        <div key={x.massnahme} className="mb-0.5 truncate rounded px-0.5 text-[10px] text-stone-900" style={{ background: `#${MASSNAHME_FARBE[x.massnahme]}` }} title={`${x.massnahme}${x.hinweis ? ` (${x.hinweis})` : ''}`}>
                          {x.massnahme}
                        </div>
                      ))}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h3 className="text-sm font-semibold">Arbeiten pro Monat</h3>
        <div className="mt-1 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
          {monate
            .map((m, i) => ({ ...m, i }))
            .filter((m) => m.massnahmen.length)
            .map((m) => (
              <div key={m.monat} className="rounded border border-stone-200 p-2">
                <div className="font-semibold">{m.monat}</div>
                {m.massnahmen.map((x) => (
                  <div key={x.massnahme}>
                    <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: `#${MASSNAHME_FARBE[x.massnahme]}` }} />
                    {x.massnahme}: <span className="font-mono">{x.kuerzel.join(', ')}</span>
                  </div>
                ))}
              </div>
            ))}
        </div>
      </div>
    </section>
  )
}
