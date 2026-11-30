import { useMemo } from 'react'
import { bluetenFarbe, KLASSE_NAME, KLASSE_ZU_FARBE, farbeNachName } from '../lib/farben'
import { bluehLuecken, farbenProMonat, farbnamen, KONZEPT_KLASSEN, unpassendeFarben, VORLAGEN } from '../lib/farbkonzept'
import { MONATE, type Pflanze } from '../lib/igarten'
import type { Farbkonzept, Projekt } from '../lib/model'

/** Farbkonzept: Farben festlegen, Farb-Blühkalender pro Monat, Abweichungen und Blühlücken. */
export default function FarbkonzeptAnsicht({
  projekt,
  pflanzen,
  onKonzept,
}: {
  projekt: Projekt
  pflanzen: Map<number, Pflanze>
  onKonzept: (k: Farbkonzept | undefined) => void
}) {
  const k = projekt.farbkonzept
  const monate = useMemo(() => farbenProMonat(projekt, pflanzen), [projekt, pflanzen])
  const luecken = useMemo(() => bluehLuecken(projekt, pflanzen), [projekt, pflanzen])
  const abweichend = projekt.positionen
    .map((pos) => ({ pos, p: pflanzen.get(pos.plantId) }))
    .filter((x) => x.p && unpassendeFarben(x.p, k).length > 0)

  if (!projekt.positionen.length && !k) return null

  const toggle = (b: number) => {
    const klassen = k?.klassen.includes(b) ? k.klassen.filter((x) => x !== b) : [...(k?.klassen ?? []), b]
    onKonzept({ vorlage: 'Eigenes', klassen })
  }

  return (
    <section className="rounded border border-stone-200 bg-white p-3 text-sm">
      <h2 className="font-semibold">Farbkonzept</h2>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <select
          className="feld py-0.5"
          value={k?.vorlage ?? ''}
          onChange={(e) => {
            const v = VORLAGEN.find((x) => x.name === e.target.value)
            onKonzept(v ? { vorlage: v.name, klassen: [...v.klassen] } : e.target.value === 'Eigenes' ? { vorlage: 'Eigenes', klassen: k?.klassen ?? [] } : undefined)
          }}
        >
          <option value="">Kein Farbkonzept</option>
          {VORLAGEN.map((v) => (
            <option key={v.name} value={v.name}>
              {v.name} ({v.text})
            </option>
          ))}
          <option value="Eigenes">Eigene Auswahl</option>
        </select>
        {k && (
          <>
            <span className="text-stone-500">Erlaubte Farben:</span>
            {KONZEPT_KLASSEN.map((b) => {
              const f = farbeNachName(KLASSE_ZU_FARBE[b])
              const an = k.klassen.includes(b)
              return (
                <button
                  key={b}
                  onClick={() => toggle(b)}
                  className={`flex items-center gap-1 rounded-full border px-2 py-0.5 ${an ? 'border-emerald-700 bg-emerald-50' : 'border-stone-300 text-stone-400 line-through'}`}
                >
                  <span className="inline-block h-3 w-3 rounded-full border border-stone-400" style={{ background: `#${f?.hex}` }} />
                  {KLASSE_NAME[b]}
                </button>
              )
            })}
            <span className="text-stone-500">Weiss, Grün und Beige passen immer.</span>
          </>
        )}
      </div>

      {projekt.positionen.length > 0 && (
        <>
          <h3 className="mt-3 text-xs font-semibold text-stone-600">Farbwirkung pro Monat (Anteil der blühenden Pflanzen nach Stückzahl)</h3>
          <div className="mt-1 grid grid-cols-12 gap-1 text-[10px]">
            {monate.map((farben, i) => (
              <div key={i} className="text-center">
                <div className="flex h-24 flex-col-reverse overflow-hidden rounded border border-stone-200 bg-stone-50" title={farben.map((f) => `${f.farbe.name} ${Math.round(f.anteil * 100)} %`).join(', ')}>
                  {farben.map((f) => (
                    <div key={f.farbe.name} style={{ height: `${f.anteil * 100}%`, background: `#${f.farbe.hex}` }} className="border-t border-white/60" />
                  ))}
                </div>
                <div className={luecken.includes(i + 1) ? 'font-semibold text-amber-700' : 'text-stone-500'}>{MONATE[i]}</div>
              </div>
            ))}
          </div>
          <ul className="mt-2 space-y-0.5 text-xs">
            {luecken.length > 0 && (
              <li className="text-amber-700">
                ⚠ Keine Blüte im {luecken.map((m) => MONATE[m - 1]).join(', ')}. Der Standort-Assistent bevorzugt Pflanzen, die diese Lücke füllen.
              </li>
            )}
            {abweichend.map(({ pos, p }) => (
              <li key={pos.id} className="text-amber-700">
                ⚠ <span className="font-mono">{pos.kuerzel}</span> <i>{p!.botanisch}</i> {p!.sorte}: {farbnamen(unpassendeFarben(p!, k))} passt nicht zu «{k!.vorlage}»
                {pos.farbe && bluetenFarbe([], pos.farbe) ? ` (gewählte Farbe ${pos.farbe})` : ''}
              </li>
            ))}
            {k && abweichend.length === 0 && <li className="text-emerald-800">✓ Alle Pflanzen passen zum Farbkonzept.</li>}
          </ul>
        </>
      )}
    </section>
  )
}
