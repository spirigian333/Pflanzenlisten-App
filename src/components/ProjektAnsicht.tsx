import { useEffect, useMemo, useRef, useState } from 'react'
import type MiniSearch from 'minisearch'
import { berechneSummen, chf, stkProM2AusAbstand } from '../lib/berechnung'
import { erzeugeCsv } from '../lib/csv'
import type { IgartenDaten } from '../lib/daten'
import { dateiname, excelBuffer } from '../lib/excel'
import { kategorien, type Pflanze } from '../lib/igarten'
import { erzeugeKuerzel } from '../lib/kuerzel'
import { gruppiere } from '../lib/liste'
import { neueId, type Position, type Projekt } from '../lib/model'
import { qualitaetsText, erklaereQualitaet } from '../lib/qualitaet'
import { herunterladen, projektAlsJson, speichereProjekt } from '../lib/speicher'
import { gruppeVorschlag } from '../lib/suche'
import { TextFeld, ZahlFeld } from './Felder'
import Kalender from './Kalender'
import Liste from './Liste'
import Suche from './Suche'

export default function ProjektAnsicht({
  start,
  daten,
  index,
  onSchliessen,
}: {
  start: Projekt
  daten: IgartenDaten
  index: MiniSearch<Pflanze>
  onSchliessen: () => void
}) {
  const [projekt, setProjekt] = useState(start)
  const [einstellungen, setEinstellungen] = useState(false)
  const [exportiert, setExportiert] = useState<string>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  // automatisch speichern (kurz verzögert)
  useEffect(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => speichereProjekt(projekt), 400)
    return () => clearTimeout(timer.current)
  }, [projekt])

  const aendere = (x: Partial<Projekt>) => setProjekt((p) => ({ ...p, ...x }))
  const aenderePos = (id: string, x: Partial<Position>) =>
    setProjekt((p) => ({ ...p, positionen: p.positionen.map((ps) => (ps.id === id ? { ...ps, ...x } : ps)) }))

  function hinzufuegen(pf: Pflanze) {
    setProjekt((p) => {
      const gehoelz = kategorien(pf).has('gehoelze')
      const stk = stkProM2AusAbstand(pf.pflanzabstandCm)
      const letzter = p.positionen.at(-1)?.angebot.lieferant ?? ''
      const pos: Position = {
        id: neueId(),
        plantId: pf.id,
        kuerzel: erzeugeKuerzel(pf.gattung, pf.art, p.positionen.map((x) => x.kuerzel), p.kuerzelStil),
        gruppe: gruppeVorschlag(pf),
        bereich: p.positionen.at(-1)?.bereich ?? '',
        mengenmodus: gehoelz || !stk ? 'stueck' : 'flaeche',
        stkProM2: stk,
        stueckDirekt: gehoelz || !stk ? 1 : undefined,
        angebot: { lieferant: letzter, qualitaet: gehoelz ? '' : 'T', quelle: 'manuell' },
      }
      return { ...p, positionen: [...p.positionen, pos] }
    })
  }

  function verschieben(id: string, r: -1 | 1) {
    setProjekt((p) => {
      const pos = [...p.positionen]
      const i = pos.findIndex((x) => x.id === id)
      // innerhalb derselben Gruppe zum nächsten Nachbarn tauschen
      let j = i + r
      while (j >= 0 && j < pos.length && pos[j].gruppe !== pos[i].gruppe) j += r
      if (j < 0 || j >= pos.length) return p
      ;[pos[i], pos[j]] = [pos[j], pos[i]]
      return { ...p, positionen: pos }
    })
  }

  function kuerzelNeu(stil: Projekt['kuerzelStil']) {
    setProjekt((p) => {
      const vergeben: string[] = []
      const positionen = p.positionen.map((ps) => {
        const pf = daten.pflanzen.get(ps.plantId)
        const k = pf ? erzeugeKuerzel(pf.gattung, pf.art, vergeben, stil) : ps.kuerzel
        vergeben.push(k)
        return { ...ps, kuerzel: k }
      })
      return { ...p, kuerzelStil: stil, positionen }
    })
  }

  async function excel() {
    const buf = await excelBuffer(projekt, daten.pflanzen)
    herunterladen(buf, dateiname(projekt, 'xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    setExportiert('Excel-Datei erstellt')
  }

  const gruppen = useMemo(() => gruppiere(projekt, daten.pflanzen), [projekt, daten.pflanzen])
  const summen = berechneSummen(projekt)
  const imProjekt = useMemo(() => new Set(projekt.positionen.map((p) => p.plantId)), [projekt.positionen])
  const lieferanten = [...new Set(projekt.positionen.map((p) => p.angebot.lieferant?.trim()).filter(Boolean))] as string[]
  const qualitaeten = [...new Set(projekt.positionen.map((p) => p.angebot.qualitaet?.trim()).filter(Boolean))] as string[]

  return (
    <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-[360px_1fr]">
      <aside className="lg:sticky lg:top-4 lg:h-[calc(100vh-6rem)]">
        <Suche index={index} pflanzen={daten.pflanzen} codes={daten.codes} imProjekt={imProjekt} onHinzufuegen={hinzufuegen} />
      </aside>

      <main className="min-w-0 space-y-4">
        <section className="rounded border border-stone-200 bg-white p-3">
          <div className="flex flex-wrap items-center gap-2">
            <button className="text-sm text-stone-500 hover:text-stone-900" onClick={onSchliessen}>
              ← Projekte
            </button>
            <input className="min-w-0 flex-1 rounded px-1 text-xl font-semibold hover:bg-stone-50 focus:bg-white focus:outline-emerald-600" value={projekt.name} onChange={(e) => aendere({ name: e.target.value })} />
            <button className="knopf-primaer" onClick={excel} disabled={!projekt.positionen.length}>
              Excel
            </button>
            <button
              className="knopf"
              disabled={!projekt.positionen.length}
              onClick={() => herunterladen(erzeugeCsv(projekt, daten.pflanzen), dateiname(projekt, 'csv'), 'text/csv;charset=utf-8')}
              title="Kürzel, Name, Pflanzabstand, Stückzahl für Vectorworks/CAD"
            >
              CSV
            </button>
            <button className="knopf" onClick={() => herunterladen(projektAlsJson(projekt), `${projekt.name}.pflanzenliste.json`, 'application/json')}>
              Sichern (.json)
            </button>
            <button className="knopf" onClick={() => setEinstellungen(!einstellungen)}>
              Einstellungen
            </button>
          </div>
          {exportiert && <p className="mt-1 text-xs text-emerald-800">{exportiert}</p>}
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
            <label>
              Ort
              <TextFeld className="w-full" wert={projekt.ort} onWert={(ort) => aendere({ ort })} />
            </label>
            <label>
              Bearbeiter/in
              <TextFeld className="w-full" wert={projekt.bearbeiter} onWert={(bearbeiter) => aendere({ bearbeiter })} />
            </label>
            <label>
              Datum
              <input type="date" className="feld w-full" value={projekt.datum} onChange={(e) => aendere({ datum: e.target.value })} />
            </label>
            <label>
              Untertitel (Kopfzeile)
              <TextFeld className="w-full" wert={projekt.untertitel} onWert={(untertitel) => aendere({ untertitel })} />
            </label>
            <div className="flex gap-2">
              <label>
                Rabatt %
                <ZahlFeld className="w-full" wert={projekt.rabattGlobal} onWert={(n) => aendere({ rabattGlobal: n ?? 0 })} />
              </label>
              <label>
                MwSt. %
                <ZahlFeld className="w-full" wert={projekt.mwstProzent} onWert={(n) => aendere({ mwstProzent: n ?? 0 })} />
              </label>
            </div>
          </div>
        </section>

        {einstellungen && (
          <section className="space-y-3 rounded border border-stone-200 bg-white p-3 text-sm">
            <div>
              <h3 className="font-semibold">Rabatt pro Lieferant</h3>
              {lieferanten.length === 0 && <p className="text-xs text-stone-500">Noch keine Lieferanten in der Liste.</p>}
              <div className="mt-1 flex flex-wrap gap-3">
                {lieferanten.map((l) => (
                  <label key={l} className="flex items-center gap-1 text-xs">
                    {l}
                    <ZahlFeld
                      className="w-14"
                      wert={projekt.rabattProLieferant[l]}
                      placeholder={String(projekt.rabattGlobal)}
                      onWert={(n) => {
                        const r = { ...projekt.rabattProLieferant }
                        if (n === undefined) delete r[l]
                        else r[l] = n
                        aendere({ rabattProLieferant: r })
                      }}
                    />
                    %
                  </label>
                ))}
              </div>
            </div>
            <div>
              <h3 className="font-semibold">Kürzel</h3>
              <div className="mt-1 flex gap-2 text-xs">
                <button className="knopf" onClick={() => kuerzelNeu('normal')}>
                  Alle neu erzeugen («Ac ca»)
                </button>
                <button className="knopf" onClick={() => kuerzelNeu('kurz')}>
                  Alle neu mit 2 Buchstaben («Ac»)
                </button>
              </div>
            </div>
            <div>
              <h3 className="font-semibold">Legende der Qualitäten (für Excel)</h3>
              <table className="mt-1 w-full text-xs">
                <tbody>
                  {qualitaeten.map((q) => (
                    <tr key={q}>
                      <td className="w-32 py-0.5 font-medium">{q}</td>
                      <td>
                        <TextFeld
                          className="w-full"
                          wert={qualitaetsText(q, projekt.qualitaetsTexte)}
                          placeholder="Erklärung ergänzen"
                          onWert={(t) => {
                            const qt = { ...projekt.qualitaetsTexte }
                            if (t === erklaereQualitaet(q)) delete qt[q]
                            else qt[q] = t
                            aendere({ qualitaetsTexte: qt })
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <Liste
          projekt={projekt}
          gruppen={gruppen}
          onAendern={aenderePos}
          onEntfernen={(id) => setProjekt((p) => ({ ...p, positionen: p.positionen.filter((x) => x.id !== id) }))}
          onVerschieben={verschieben}
        />

        {projekt.positionen.length > 0 && (
          <section className="ml-auto w-full max-w-sm rounded border border-stone-200 bg-white p-3 text-sm tabular-nums">
            <div className="flex justify-between">
              <span>Summe Pflanzenlieferung exkl. MwSt.</span>
              <span>{chf(summen.summe)}</span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span>zuzüglich MwSt. {projekt.mwstProzent} %</span>
              <span>{chf(summen.mwst)}</span>
            </div>
            <div className="mt-1 flex justify-between border-t border-b-4 border-double border-stone-700 py-1 font-semibold">
              <span>Total inkl. MwSt. (CHF)</span>
              <span>{chf(summen.totalInkl)}</span>
            </div>
            <div className="mt-1 text-xs text-stone-500">{summen.stueckTotal} Pflanzen</div>
          </section>
        )}

        <Kalender gruppen={gruppen} />
      </main>
    </div>
  )
}
