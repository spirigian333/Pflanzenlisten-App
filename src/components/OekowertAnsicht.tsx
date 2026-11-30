import { MONATE, type Pflanze } from '../lib/igarten'
import type { Projekt } from '../lib/model'
import { berechneOekowert, insektenfreundlich } from '../lib/oekowert'

const pct = (x: number) => `${Math.round(x * 100)} %`

/** Ökowert: Biodiversität der Pflanzenliste auf einen Blick. */
export default function OekowertAnsicht({ projekt, pflanzen }: { projekt: Projekt; pflanzen: Map<number, Pflanze> }) {
  const o = berechneOekowert(projekt, pflanzen)
  if (!o.stueck) return <div className="rounded border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">Füge zuerst Pflanzen zur Liste hinzu.</div>
  const farbe = o.punkte >= 70 ? 'text-emerald-700' : o.punkte >= 40 ? 'text-amber-700' : 'text-red-700'
  return (
    <section className="space-y-3 rounded border border-stone-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <h2 className="font-semibold">Ökowert</h2>
          <div className={`text-4xl font-bold tabular-nums ${farbe}`}>
            {o.punkte}
            <span className="text-base font-normal text-stone-500"> / 100</span>
          </div>
        </div>
        <p className="max-w-xl text-xs text-stone-500">
          Gewichtet nach Stückzahl. iGarten kennt kein Feld «insektenfreundlich»; dieser Teil ist aus Herkunft, Blüte und Blütenform geschätzt. Jeder invasive Neophyt zieht 20 Punkte ab.
        </p>
      </div>
      {o.neophyten.length > 0 && <div className="rounded bg-red-50 p-2 text-red-800">⚠ Invasive Neophyten in der Liste: {o.neophyten.join(', ')}</div>}
      <div className="space-y-2">
        {o.teile.map((t) => (
          <div key={t.name}>
            <div className="flex justify-between text-xs">
              <span title={t.text}>
                {t.name} <span className="text-stone-400">({t.gewicht} Punkte)</span>
              </span>
              <span className="tabular-nums">{pct(Math.min(1, t.wert))}</span>
            </div>
            <div className="h-2 overflow-hidden rounded bg-stone-100">
              <div className="h-full bg-emerald-600" style={{ width: pct(Math.min(1, t.wert)) }} />
            </div>
          </div>
        ))}
      </div>
      <div className="text-xs">
        <span className="text-stone-500">Blühangebot für Insekten:</span>{' '}
        {MONATE.slice(2, 10).map((m, i) => (
          <span key={m} className={`mr-1 inline-block rounded px-1 ${o.bluehMonate.includes(i + 3) ? 'bg-emerald-100 text-emerald-900' : 'bg-stone-100 text-stone-400 line-through'}`}>
            {m}
          </span>
        ))}
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer text-emerald-800">Bewertung pro Pflanze</summary>
        <table className="mt-1 w-full">
          <thead className="text-left text-stone-500">
            <tr>
              <th className="font-normal">Pflanze</th>
              <th className="font-normal">einheimisch</th>
              <th className="font-normal">Insekten</th>
              <th className="font-normal">Wildform</th>
              <th className="font-normal">Früchte</th>
            </tr>
          </thead>
          <tbody>
            {projekt.positionen.map((pos) => {
              const p = pflanzen.get(pos.plantId)
              if (!p) return null
              const j = (b: boolean) => (b ? '✓' : '–')
              return (
                <tr key={pos.id} className="border-t border-stone-100">
                  <td>
                    <span className="mr-1 font-mono text-stone-500">{pos.kuerzel}</span>
                    <i>{p.vollname}</i> {p.invasiv ? <span className="text-red-700">invasiv</span> : null}
                  </td>
                  <td>{j(p.heimischCH)}</td>
                  <td>{j(insektenfreundlich(p))}</td>
                  <td>{j(!p.zuechtung)}</td>
                  <td>{j(p.fruchtschmuck)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </details>
    </section>
  )
}
