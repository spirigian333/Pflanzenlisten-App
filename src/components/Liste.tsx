import { berechneZeile, chf, stkProM2AusAbstand } from '../lib/berechnung'
import { PALETTE } from '../lib/farben'
import type { ListenGruppe } from '../lib/liste'
import { GRUPPEN, type Gruppe, type Position, type Projekt } from '../lib/model'
import { qualitaetsText } from '../lib/qualitaet'
import { TextFeld, ZahlFeld } from './Felder'

const QUALITAETEN = ['T', 'T1.5', 'C2', 'C3', 'C5', 'C7', 'C15', 'P9', 'LBU 60/100', 'LBU 100/125', 'LBU 60/100 (WR)', 'HEB 100/125', 'MB 100/125', 'MSTB 200/225', 'HOB 12/14', 'HOB 14/16', 'HOB 16/18', 'HOC 14/16']

export default function Liste({
  projekt,
  gruppen,
  onAendern,
  onEntfernen,
  onVerschieben,
}: {
  projekt: Projekt
  gruppen: ListenGruppe[]
  onAendern: (id: string, x: Partial<Position>) => void
  onEntfernen: (id: string) => void
  onVerschieben: (id: string, richtung: -1 | 1) => void
}) {
  const lieferanten = [...new Set(projekt.positionen.map((p) => p.angebot.lieferant).filter(Boolean))]
  const bereiche = [...new Set(projekt.positionen.map((p) => p.bereich).filter(Boolean))]

  if (gruppen.length === 0)
    return (
      <div className="rounded border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
        Die Liste ist leer. Suche links eine Pflanze und füge sie mit «+» hinzu.
      </div>
    )

  return (
    <div className="overflow-x-auto rounded border border-stone-200 bg-white">
      <datalist id="qualitaeten">
        {QUALITAETEN.map((q) => (
          <option key={q} value={q} />
        ))}
      </datalist>
      <datalist id="lieferanten">
        {['Roth Pflanzen AG', 'Hauenstein AG', 'Zulauf AG', ...lieferanten].filter((x, i, a) => a.indexOf(x) === i).map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <datalist id="bereiche">
        {bereiche.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>
      <table className="w-full min-w-[1000px] text-sm">
        <thead className="bg-stone-100 text-left text-xs text-stone-600">
          <tr>
            <th className="px-2 py-1.5">Kürzel</th>
            <th className="px-2">Pflanze</th>
            <th className="px-2">Gruppe / Bereich</th>
            <th className="px-2">Menge</th>
            <th className="px-2 text-right">Stück</th>
            <th className="px-2">Qualität / Lieferant</th>
            <th className="px-2 text-right">Stückpreis</th>
            <th className="px-2 text-right">Total</th>
            <th className="px-2">Farbe</th>
            <th className="px-2" />
          </tr>
        </thead>
        {gruppen.map((g) => (
          <tbody key={g.gruppe}>
            <tr className="border-t-2 border-stone-300 bg-stone-50">
              <td colSpan={10} className="px-2 py-1 font-semibold">
                {g.gruppe} <span className="font-normal text-stone-500">({g.zeilen.length})</span>
              </td>
            </tr>
            {g.zeilen.map((z) => {
              const p = z.pos
              const calc = berechneZeile(p, projekt)
              const abstandStk = stkProM2AusAbstand(z.pflanze?.pflanzabstandCm)
              const qText = qualitaetsText(p.angebot.qualitaet ?? '', projekt.qualitaetsTexte)
              const hinweise = [
                calc.preisFehlt && 'Preis fehlt',
                z.pflanze?.giftig && 'giftig',
                z.pflanze?.invasiv && 'invasiver Neophyt',
                p.mengenmodus === 'flaeche' && !p.stkProM2 && 'Stk/m² fehlt',
              ].filter(Boolean) as string[]
              return (
                <tr key={p.id} className="border-t border-stone-100 align-top">
                  <td className="px-2 py-1">
                    <TextFeld className="w-16" wert={p.kuerzel} onWert={(kuerzel) => onAendern(p.id, { kuerzel })} />
                  </td>
                  <td className="max-w-[260px] px-2 py-1">
                    <div className="truncate" title={z.botanisch + ' ' + z.sorte}>
                      <i>{z.botanisch}</i> {z.sorte}
                    </div>
                    <div className="truncate text-xs text-stone-500">
                      {z.deutsch} · {z.hoehe} · {z.bluetezeit}
                    </div>
                    {hinweise.length > 0 && <div className="text-xs text-amber-700">⚠ {hinweise.join(', ')}</div>}
                  </td>
                  <td className="px-2 py-1">
                    <select className="feld w-36" value={p.gruppe} onChange={(e) => onAendern(p.id, { gruppe: e.target.value as Gruppe })}>
                      {GRUPPEN.map((gr) => (
                        <option key={gr}>{gr}</option>
                      ))}
                    </select>
                    <TextFeld className="mt-1 w-36" list="bereiche" placeholder="Bereich/Beet" wert={p.bereich} onWert={(bereich) => onAendern(p.id, { bereich })} />
                  </td>
                  <td className="px-2 py-1">
                    <div className="mb-1 flex gap-1 text-xs">
                      <button
                        className={`rounded px-1.5 ${p.mengenmodus === 'flaeche' ? 'bg-emerald-700 text-white' : 'bg-stone-100'}`}
                        onClick={() => onAendern(p.id, { mengenmodus: 'flaeche', stkProM2: p.stkProM2 ?? abstandStk })}
                      >
                        m² × Stk/m²
                      </button>
                      <button
                        className={`rounded px-1.5 ${p.mengenmodus === 'stueck' ? 'bg-emerald-700 text-white' : 'bg-stone-100'}`}
                        onClick={() => onAendern(p.id, { mengenmodus: 'stueck' })}
                      >
                        Stück
                      </button>
                    </div>
                    {p.mengenmodus === 'flaeche' ? (
                      <div className="flex items-center gap-1 text-xs">
                        <ZahlFeld className="w-16" wert={p.flaecheM2} onWert={(n) => onAendern(p.id, { flaecheM2: n })} placeholder="m²" title="Fläche in m²" />
                        ×
                        <ZahlFeld
                          className={`w-14 ${abstandStk !== undefined && p.stkProM2 !== abstandStk ? 'bg-amber-50' : ''}`}
                          wert={p.stkProM2}
                          onWert={(n) => onAendern(p.id, { stkProM2: n })}
                          placeholder="Stk/m²"
                          title={abstandStk !== undefined ? `iGarten: ${abstandStk} Stk/m² (Pflanzabstand ${z.pflanze?.pflanzabstandCm} cm)` : 'Kein Pflanzabstand in iGarten'}
                        />
                      </div>
                    ) : (
                      <ZahlFeld className="w-16" wert={p.stueckDirekt} onWert={(n) => onAendern(p.id, { stueckDirekt: n })} placeholder="Stk" />
                    )}
                  </td>
                  <td className="px-2 py-1 text-right font-semibold tabular-nums">{calc.stueck}</td>
                  <td className="px-2 py-1">
                    <TextFeld
                      className="w-32"
                      list="qualitaeten"
                      placeholder="Qualität"
                      title={qText}
                      wert={p.angebot.qualitaet ?? ''}
                      onWert={(qualitaet) => onAendern(p.id, { angebot: { ...p.angebot, qualitaet } })}
                    />
                    <TextFeld
                      className="mt-1 w-32"
                      list="lieferanten"
                      placeholder="Lieferant"
                      wert={p.angebot.lieferant ?? ''}
                      onWert={(lieferant) => onAendern(p.id, { angebot: { ...p.angebot, lieferant } })}
                    />
                  </td>
                  <td className="px-2 py-1 text-right">
                    <ZahlFeld
                      className={`w-20 ${calc.preisFehlt ? 'border-amber-400' : ''}`}
                      wert={p.angebot.preisCHF}
                      onWert={(n) => onAendern(p.id, { angebot: { ...p.angebot, preisCHF: n, stand: new Date().toISOString().slice(0, 10), quelle: 'manuell' } })}
                      placeholder="CHF"
                    />
                    {calc.rabatt > 0 && <div className="text-xs text-stone-500">−{Math.round(calc.rabatt * 1000) / 10} %</div>}
                  </td>
                  <td className="px-2 py-1 text-right tabular-nums">{chf(calc.total)}</td>
                  <td className="px-2 py-1">
                    <select
                      className="feld w-28"
                      value={p.farbe ?? ''}
                      onChange={(e) => onAendern(p.id, { farbe: e.target.value || undefined })}
                      style={z.farbe ? { borderLeft: `8px solid #${z.farbe.hex}` } : undefined}
                    >
                      <option value="">{z.farbe ? `${z.farbe.name} (iGarten)` : '–'}</option>
                      {PALETTE.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-stone-500">
                    <button className="px-1 hover:text-stone-900" title="Nach oben" onClick={() => onVerschieben(p.id, -1)}>
                      ↑
                    </button>
                    <button className="px-1 hover:text-stone-900" title="Nach unten" onClick={() => onVerschieben(p.id, 1)}>
                      ↓
                    </button>
                    <button className="px-1 hover:text-red-700" title="Entfernen" onClick={() => onEntfernen(p.id)}>
                      ✕
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        ))}
      </table>
    </div>
  )
}
