import { LAUB_HEX, LAUB_NAME, PALETTE } from '../lib/farben'
import { MONATE } from '../lib/igarten'
import type { ListenGruppe } from '../lib/liste'

/** Blütenkalender: Blütezeit in Blütenfarbe, Laubzeit hellgrün. */
export default function Kalender({ gruppen }: { gruppen: ListenGruppe[] }) {
  const genutzt = new Set<string>()
  gruppen.forEach((g) => g.zeilen.forEach((z) => z.farbe && z.bluetenMonate.size && genutzt.add(z.farbe.name)))
  if (gruppen.length === 0) return null
  return (
    <section className="rounded border border-stone-200 bg-white p-3">
      <h2 className="mb-2 font-semibold">Blütenkalender</h2>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="w-48 text-left font-normal text-stone-500" />
            {MONATE.map((m) => (
              <th key={m} className="w-[6%] pb-1 text-center font-normal text-stone-500">
                {m}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {gruppen.map((g) => [
            <tr key={g.gruppe}>
              <td colSpan={13} className="pt-2 font-semibold">
                {g.gruppe}
              </td>
            </tr>,
            ...g.zeilen.map((z) => (
              <tr key={z.pos.id}>
                <td className="truncate pr-2" title={`${z.botanisch} ${z.sorte}`}>
                  <span className="mr-1 font-mono text-stone-500">{z.pos.kuerzel}</span>
                  <i>{z.botanisch}</i>
                </td>
                {MONATE.map((_, i) => {
                  const m = i + 1
                  const bluete = z.bluetenMonate.has(m) && z.farbe
                  const laub = z.laubMonate.has(m)
                  return (
                    <td key={m} className="border-l border-stone-200 p-0">
                      <div
                        className={`h-4 ${bluete ? 'border-y border-stone-500' : ''}`}
                        style={{ background: bluete ? `#${z.farbe!.hex}` : laub ? `#${LAUB_HEX}` : undefined }}
                        title={bluete ? `${z.farbe!.name}, ${MONATE[i]}` : undefined}
                      />
                    </td>
                  )
                })}
              </tr>
            )),
          ])}
        </tbody>
      </table>
      <div className="mt-3 flex flex-wrap gap-3 text-xs">
        {PALETTE.filter((f) => genutzt.has(f.name)).map((f) => (
          <span key={f.name} className="flex items-center gap-1">
            <span className="inline-block h-3 w-5 border border-stone-400" style={{ background: `#${f.hex}` }} />
            {f.name}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <span className="inline-block h-3 w-5" style={{ background: `#${LAUB_HEX}` }} />
          {LAUB_NAME}
        </span>
      </div>
    </section>
  )
}
