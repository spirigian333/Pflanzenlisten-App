import { useEffect, useRef, useState } from 'react'
import { berechneZeile, chf } from '../lib/berechnung'
import { PALETTE } from '../lib/farben'
import type { ListenGruppe } from '../lib/liste'
import { GRUPPEN, GRUPPEN_FARBE, type Gruppe, type Position, type Projekt } from '../lib/model'
import { stkVorschlag } from '../lib/menge'
import { alleKataloge } from '../lib/katalog'
import { istRoth, preisStatus, ROTH } from '../lib/preise'
import { qualitaetsText } from '../lib/qualitaet'
import type { PreisAbfrage } from './usePreise'
import BildWahl from './BildWahl'
import { TextFeld, ZahlFeld } from './Felder'

const QUALITAETEN = ['T', 'T1.5', 'C2', 'C3', 'C5', 'C7', 'C15', 'P9', 'LBU 60/100', 'LBU 100/125', 'LBU 60/100 (WR)', 'HEB 100/125', 'MB 100/125', 'MSTB 200/225', 'HOB 12/14', 'HOB 14/16', 'HOB 16/18', 'HOC 14/16']

export default function Liste({
  projekt,
  gruppen,
  preise,
  onNochmals,
  onAendern,
  onEntfernen,
  onVerschieben,
}: {
  projekt: Projekt
  gruppen: ListenGruppe[]
  preise: PreisAbfrage
  onNochmals: (plantId: number) => void
  onAendern: (id: string, x: Partial<Position>) => void
  onEntfernen: (id: string) => void
  onVerschieben: (id: string, richtung: -1 | 1) => void
}) {
  const lieferanten = [...new Set(projekt.positionen.map((p) => p.angebot.lieferant).filter(Boolean))]
  const mitBild = !!projekt.bilder?.zeigen
  const bildTyp = projekt.bilder?.typ ?? 'habitus'
  const spalten = mitBild ? 11 : 10
  const bereiche = [...new Set(projekt.positionen.map((p) => p.bereich).filter(Boolean))]

  // Neu hinzugefügte Zeilen kurz aufleuchten lassen und ins Bild holen,
  // damit man sieht, wo die Pflanze gelandet ist.
  const bekannt = useRef<Set<string>>(undefined)
  const tabelle = useRef<HTMLTableElement>(null)
  const [frisch, setFrisch] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    const ids = projekt.positionen.map((p) => p.id)
    const vorher = bekannt.current
    bekannt.current = new Set(ids)
    if (!vorher) return
    const neu = ids.filter((id) => !vorher.has(id))
    if (!neu.length) return
    setFrisch(new Set(neu))
    const zeile = tabelle.current?.querySelector<HTMLElement>(`[data-pos="${neu[0]}"]`)
    const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches
    zeile?.scrollIntoView({ block: 'nearest', behavior: ruhig ? 'auto' : 'smooth' })
    const t = window.setTimeout(() => setFrisch(new Set()), 1600)
    return () => window.clearTimeout(t)
  }, [projekt.positionen])

  if (gruppen.length === 0)
    return (
      <div className="rounded border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
        Die Liste ist leer. Suche links eine Pflanze und füge sie mit «+» hinzu.
      </div>
    )

  return (
    <div className="karte overflow-x-auto">
      <datalist id="qualitaeten">
        {QUALITAETEN.map((q) => (
          <option key={q} value={q} />
        ))}
      </datalist>
      <datalist id="lieferanten">
        {[ROTH, ...alleKataloge().map((k) => k.lieferant), 'Hauenstein AG', 'Zulauf AG', ...lieferanten].filter((x, i, a) => a.indexOf(x) === i).map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <datalist id="bereiche">
        {bereiche.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>
      <table ref={tabelle} className="w-full min-w-[1000px] text-sm">
        <thead className="tabellenkopf text-left text-xs font-semibold">
          <tr>
            <th className="px-2 py-2">Kürzel</th>
            {mitBild && <th className="px-2">Bild</th>}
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
            <tr className="gruppe-kopf">
              <td colSpan={spalten} className="px-2 py-1.5 font-semibold">
                <span className="mr-2 inline-block h-3 w-1.5 rounded-sm align-[-1px]" style={{ background: GRUPPEN_FARBE[g.gruppe] }} />
                {g.gruppe} <span className="font-normal text-stone-500">({g.zeilen.length})</span>
              </td>
            </tr>
            {g.zeilen.map((z) => {
              const p = z.pos
              const calc = berechneZeile(p, projekt)
              const vorschlag = z.pflanze ? stkVorschlag(z.pflanze) : undefined
              const pz = preise(p.plantId, p.angebot.lieferant)
              const status = preisStatus(p, pz?.ergebnis, !!pz?.laden, !!pz?.fehler)
              const problem = status === 'nicht_im_sortiment' || status === 'qualitaet_fehlt'
              const stkInfo =
                p.stkQuelle === 'igarten' || (p.stkQuelle === undefined && vorschlag?.quelle === 'igarten' && p.stkProM2 === vorschlag.stk)
                  ? `iGarten, Abstand ${z.pflanze?.pflanzabstandCm} cm`
                  : p.stkQuelle === 'roth'
                    ? 'Angabe Roth'
                    : p.stkQuelle === 'schaetzung'
                      ? 'geschätzt nach Höhe'
                      : p.stkProM2 !== undefined
                        ? 'von Hand'
                        : ''
              const qText = qualitaetsText(p.angebot.qualitaet ?? '', projekt.qualitaetsTexte)
              const hinweise = [
                calc.preisFehlt && 'Preis fehlt',
                z.pflanze?.giftig && 'giftig',
                z.pflanze?.invasiv && 'invasiver Neophyt',
                p.mengenmodus === 'flaeche' && !p.stkProM2 && 'Stk/m² fehlt',
              ].filter(Boolean) as string[]
              return (
                <tr key={p.id} data-pos={p.id} className={`zeile align-top ${frisch.has(p.id) ? 'zeile-neu' : ''} ${problem ? 'bg-amber-50 outline outline-1 -outline-offset-1 outline-amber-300' : ''}`}>
                  <td className="px-2 py-1">
                    <TextFeld className="w-16" wert={p.kuerzel} onWert={(kuerzel) => onAendern(p.id, { kuerzel })} />
                  </td>
                  {mitBild && (
                    <td className="px-2 py-1">
                      <BildWahl pflanze={z.pflanze} typ={bildTyp} eigene={p.bild} onWahl={(bild) => onAendern(p.id, { bild })} />
                    </td>
                  )}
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
                        onClick={() =>
                          onAendern(p.id, p.stkProM2 !== undefined || !vorschlag ? { mengenmodus: 'flaeche' } : { mengenmodus: 'flaeche', stkProM2: vorschlag.stk, stkQuelle: vorschlag.quelle })
                        }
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
                      <>
                      <div className="flex items-center gap-1 text-xs">
                        <ZahlFeld className="w-16" wert={p.flaecheM2} onWert={(n) => onAendern(p.id, { flaecheM2: n })} placeholder="m²" title="Fläche in m²" />
                        ×
                        <ZahlFeld
                          className={`w-14 ${p.stkQuelle === 'schaetzung' ? 'bg-amber-50' : ''}`}
                          wert={p.stkProM2}
                          onWert={(n) => onAendern(p.id, { stkProM2: n, stkQuelle: 'manuell' })}
                          placeholder="Stk/m²"
                          title={vorschlag ? `Vorschlag: ${vorschlag.stk} Stk/m² (${vorschlag.quelle === 'igarten' ? 'iGarten-Pflanzabstand' : 'Schätzung nach Wuchshöhe'})` : undefined}
                        />
                      </div>
                      {stkInfo && <div className="mt-0.5 text-right text-[11px] text-stone-500">Stk/m²: {stkInfo}</div>}
                      </>
                    ) : (
                      <ZahlFeld className="w-16" wert={p.stueckDirekt} onWert={(n) => onAendern(p.id, { stueckDirekt: n })} placeholder="Stk" />
                    )}
                  </td>
                  <td className="px-2 py-1 text-right font-semibold tabular-nums">{calc.stueck}</td>
                  <td className="px-2 py-1">
                    <TextFeld
                      className="w-32"
                      list={status === 'ok' ? `q-${p.id}` : 'qualitaeten'}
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
                    {status === 'laden' && <div className="mt-0.5 text-[11px] text-stone-500">Preis wird abgefragt …</div>}
                    {status === 'fehler' && (
                      <div className="mt-0.5 max-w-[10rem] text-[11px] text-red-700">Abfrage fehlgeschlagen: {pz?.fehler}{' '}
                        <button className="underline" onClick={() => onNochmals(p.plantId)}>
                          Nochmals
                        </button>
                      </div>
                    )}
                    {status === 'nicht_im_sortiment' && <div className="mt-0.5 max-w-[10rem] text-[11px] font-semibold text-amber-800">Nicht im Sortiment von {p.angebot.lieferant}</div>}
                    {status === 'qualitaet_fehlt' && (
                      <div className="mt-0.5 max-w-[11rem] text-[11px] text-amber-800">
                        <span className="font-semibold">{p.angebot.qualitaet} gibt es nicht.</span> Verfügbar:
                        <div className="flex flex-wrap gap-1">
                          {pz!.ergebnis!.angebote.slice(0, 8).map((a) => (
                            <button key={a.qualitaet} className="rounded bg-white px-1 underline hover:bg-amber-100" title={a.qualitaetText} onClick={() => onAendern(p.id, { angebot: { ...p.angebot, qualitaet: a.qualitaet } })}>
                              {a.qualitaet} {a.preisCHF.toFixed(2)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {status === 'ok' && pz?.ergebnis && (
                      <datalist id={`q-${p.id}`}>
                        {pz.ergebnis.angebote.map((a) => (
                          <option key={a.qualitaet} value={a.qualitaet}>
                            {a.preisCHF.toFixed(2)} CHF
                          </option>
                        ))}
                      </datalist>
                    )}
                  </td>
                  <td className="px-2 py-1 text-right">
                    <ZahlFeld
                      className={`w-20 ${calc.preisFehlt ? 'border-amber-400' : ''}`}
                      wert={p.angebot.preisCHF}
                      onWert={(n) => onAendern(p.id, { angebot: { ...p.angebot, preisCHF: n, stand: new Date().toISOString().slice(0, 10), quelle: 'manuell' } })}
                      placeholder="CHF"
                    />
                    {p.angebot.quelle === 'adapter' && p.angebot.preisCHF !== undefined && (
                      <div className="text-[11px] text-stone-500">
                        {p.angebot.url ? (
                          <a className="underline" href={p.angebot.url} target="_blank" rel="noreferrer">
                            {istRoth(p.angebot.lieferant) ? 'Roth' : 'Preisliste'}
                          </a>
                        ) : istRoth(p.angebot.lieferant) ? (
                          'Roth'
                        ) : (
                          'Preisliste'
                        )}
                        {p.angebot.stand && `, ${new Date(p.angebot.stand).toLocaleDateString('de-CH')}`}
                      </div>
                    )}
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
