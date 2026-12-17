import { useEffect, useMemo, useRef, useState } from 'react'
import type MiniSearch from 'minisearch'
import { berechneSummen, chf } from '../lib/berechnung'
import { erzeugeCsv } from '../lib/csv'
import type { IgartenDaten } from '../lib/daten'
import { dateiname, excelBuffer, type ExcelBilder } from '../lib/excel'
import { BILDTYPEN, bildUrl, kategorien, waehleBild, type Pflanze } from '../lib/igarten'
import { erzeugeKuerzel } from '../lib/kuerzel'
import { gruppiere } from '../lib/liste'
import { neueId, type Gruppe, type Position, type Projekt } from '../lib/model'
import { stkVorschlag } from '../lib/menge'
import { hatAbfrage, preisStatus, ROTH } from '../lib/preise'
import { qualitaetsText, erklaereQualitaet } from '../lib/qualitaet'
import { herunterladen, projektAlsJson, speichereProjekt } from '../lib/speicher'
import { gruppeVorschlag } from '../lib/suche'
import { TextFeld, ZahlFeld } from './Felder'
import Assistent from './Assistent'
import FarbkonzeptAnsicht from './FarbkonzeptAnsicht'
import Jahresaspekt from './Jahresaspekt'
import Kalender from './Kalender'
import KiPlan, { type KiUebernahme } from './KiPlan'
import Kostenvergleich from './Kostenvergleich'
import OekowertAnsicht from './OekowertAnsicht'
import Pflanzplan from './Pflanzplan'
import Pflegeplan from './Pflegeplan'
import PreislisteImport from './PreislisteImport'
import Vorlagen from './Vorlagen'
import Liste from './Liste'
import Suche from './Suche'
import Segmente from './Segmente'
import Vectorworks from './Vectorworks'
import { usePreise } from './usePreise'

type Tab = 'liste' | 'plan' | 'vw' | 'aspekt' | 'pflege' | 'kosten' | 'oeko'
const TABS: [Tab, string][] = [
  ['liste', 'Liste'],
  ['plan', 'Pflanzplan (CAD)'],
  ['vw', 'Vectorworks'],
  ['aspekt', 'Jahresaspekt'],
  ['pflege', 'Pflegeplan'],
  ['kosten', 'Kostenvergleich'],
  ['oeko', 'Ökowert'],
]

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
  const [projekt, setProjekt] = useState(() => mitStk(start, daten.pflanzen))
  const [links, setLinks] = useState<'suche' | 'assistent'>('suche')
  const [alleLieferant, setAlleLieferant] = useState('')
  const [einstellungen, setEinstellungen] = useState(false)
  const [vorlagen, setVorlagen] = useState(false)
  const [ki, setKi] = useState(false)
  const [preisliste, setPreisliste] = useState<{ start: string } | undefined>()
  const [tab, setTab] = useState<Tab>('liste')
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

  const { preise, nochmals } = usePreise(projekt, daten.pflanzen, setProjekt)

  function hinzufuegen(pf: Pflanze, gruppe?: Gruppe, extra?: (p: Projekt, gehoelz: boolean) => Partial<Position>) {
    setProjekt((p) => {
      const gehoelz = kategorien(pf).has('gehoelze')
      const vorschlag = gehoelz ? undefined : stkVorschlag(pf)
      const letzter = p.positionen.at(-1)?.angebot.lieferant ?? ''
      let pos: Position = {
        id: neueId(),
        plantId: pf.id,
        kuerzel: erzeugeKuerzel(pf.gattung, pf.art, p.positionen.map((x) => x.kuerzel), p.kuerzelStil),
        gruppe: gruppe ?? gruppeVorschlag(pf),
        bereich: p.positionen.at(-1)?.bereich ?? '',
        mengenmodus: gehoelz ? 'stueck' : 'flaeche',
        stkProM2: vorschlag?.stk,
        stkQuelle: vorschlag?.quelle,
        stueckDirekt: gehoelz ? 1 : undefined,
        angebot: { lieferant: letzter, qualitaet: gehoelz ? '' : 'T', quelle: 'manuell' },
      }
      if (extra) pos = { ...pos, ...extra(p, gehoelz) }
      return { ...p, positionen: [...p.positionen, pos] }
    })
  }

  /** Pflanzen aus dem KI-Vorschlag übernehmen: Kürzel, Bereich und Mengen aus dem Plan, wo vorhanden. */
  function kiUebernehmen(liste: KiUebernahme[]) {
    for (const { pflanze, gruppe, vorschlag: v, sorteAusPlan } of liste) {
      hinzufuegen(pflanze, gruppe, (p, gehoelz) => {
        const x: Partial<Position> = {}
        const k = v.kuerzel?.trim()
        if (k && k.length <= 8 && !p.positionen.some((ps) => ps.kuerzel === k)) x.kuerzel = k
        if (v.bereich?.trim()) x.bereich = v.bereich.trim()
        if (sorteAusPlan) x.nameAnzeige = sorteAusPlan // Sorte aus dem Plan anzeigen, Daten von der Art
        const stueckweise = gehoelz || (v.stueck != null && v.flaecheM2 == null)
        if (stueckweise) {
          x.mengenmodus = 'stueck'
          x.stueckDirekt = v.stueck != null && v.stueck > 0 ? Math.round(v.stueck) : 1
        } else {
          x.mengenmodus = 'flaeche'
          if (v.flaecheM2 != null && v.flaecheM2 > 0) x.flaecheM2 = Math.round(v.flaecheM2 * 100) / 100
          // Stk/m² aus dem Plan hat Vorrang; KI-Schätzungen nur, wenn iGarten nichts weiss
          if (v.stkProM2 != null && v.stkProM2 > 0 && v.quelle === 'im Plan') {
            x.stkProM2 = v.stkProM2
            x.stkQuelle = 'manuell'
          } else if (v.stkProM2 != null && v.stkProM2 > 0 && !stkVorschlag(pflanze)) {
            x.stkProM2 = v.stkProM2
            x.stkQuelle = 'schaetzung'
          }
        }
        return x
      })
    }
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

  function lieferantFuerAlle(name = alleLieferant) {
    const l = name.trim()
    if (!l) return
    setProjekt((p) => ({ ...p, positionen: p.positionen.map((ps) => ({ ...ps, angebot: { ...ps.angebot, lieferant: l } })) }))
  }

  // Positionen, die der gewählte Lieferant nicht führt
  const pz = (ps: Position) => preise(ps.plantId, ps.angebot.lieferant)
  const fehlend = projekt.positionen.filter((ps) => hatAbfrage(ps.angebot.lieferant) && pz(ps)?.ergebnis && !pz(ps)!.ergebnis!.gefunden)
  const fehlendBei = [...new Set(fehlend.map((f) => f.angebot.lieferant.trim()))]
  const qFehlt = projekt.positionen.filter((ps) => preisStatus(ps, pz(ps)?.ergebnis, false, false) === 'qualitaet_fehlt')
  const ladend = projekt.positionen.filter((ps) => hatAbfrage(ps.angebot.lieferant) && (!pz(ps) || pz(ps)!.laden)).length

  async function excel() {
    let bilder: ExcelBilder | undefined
    if (projekt.bilder?.zeigen) {
      setExportiert('Bilder werden geladen …')
      bilder = new Map()
      let fehlt = 0
      for (const ps of projekt.positionen) {
        const b = waehleBild(daten.pflanzen.get(ps.plantId), projekt.bilder.typ, ps.bild)
        if (!b) continue
        try {
          const r = await fetch(bildUrl(b))
          if (!r.ok) throw new Error()
          bilder.set(ps.id, { daten: new Uint8Array(await r.arrayBuffer()), ext: /\.png$/i.test(b.datei) ? 'png' : 'jpeg' })
        } catch {
          fehlt++
        }
      }
      if (fehlt) setExportiert(`${fehlt} Bilder konnten nicht geladen werden`)
    }
    const buf = await excelBuffer(projekt, daten.pflanzen, bilder)
    herunterladen(buf, dateiname(projekt, 'xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    setExportiert((alt) => (alt?.includes('nicht geladen') ? `Excel-Datei erstellt (${alt})` : 'Excel-Datei erstellt'))
  }

  const gruppen = useMemo(() => gruppiere(projekt, daten.pflanzen), [projekt, daten.pflanzen])
  const summen = berechneSummen(projekt)
  const imProjekt = useMemo(() => new Set(projekt.positionen.map((p) => p.plantId)), [projekt.positionen])
  const lieferanten = [...new Set(projekt.positionen.map((p) => p.angebot.lieferant?.trim()).filter(Boolean))] as string[]
  const qualitaeten = [...new Set(projekt.positionen.map((p) => p.angebot.qualitaet?.trim()).filter(Boolean))] as string[]

  return (
    <div className={`grid grid-cols-1 gap-4 p-4 ${tab === 'plan' ? '' : 'lg:grid-cols-[360px_1fr]'}`}>
      <aside className={`karte flex flex-col p-3 lg:sticky lg:top-[4.5rem] lg:h-[calc(100vh-5.5rem)] ${tab === 'plan' ? 'hidden' : ''}`}>
        <Segmente
          className="mb-3 flex w-full"
          segmentKlasse="flex-1"
          werte={[['suche', 'Suche'], ['assistent', 'Standort-Assistent']] as const}
          aktiv={links}
          onWahl={setLinks}
        />
        <div key={links} className="erscheinen min-h-0 flex-1">
          {links === 'suche' ? (
            <Suche index={index} pflanzen={daten.pflanzen} codes={daten.codes} imProjekt={imProjekt} farbkonzept={projekt.farbkonzept} onHinzufuegen={(p) => hinzufuegen(p)} />
          ) : (
            <Assistent
              projekt={projekt}
              alle={daten.liste}
              pflanzen={daten.pflanzen}
              codes={daten.codes}
              onStandort={(standort) => aendere({ standort })}
              onHinzufuegen={hinzufuegen}
            />
          )}
        </div>
      </aside>

      <main className="min-w-0 space-y-4">
        <section className="karte p-4">
          <div className="flex flex-wrap items-center gap-2">
            <button className="text-sm text-stone-500 hover:text-stone-900" onClick={onSchliessen}>
              ← Projekte
            </button>
            <input className="min-w-0 flex-1 rounded-md bg-transparent px-1 text-2xl font-semibold tracking-tight hover:bg-stone-50 focus:outline-emerald-600" value={projekt.name} onChange={(e) => aendere({ name: e.target.value })} />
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
            <button className="knopf" onClick={() => setVorlagen(!vorlagen)}>
              Vorlagen
            </button>
            <button className={ki ? 'knopf-primaer' : 'knopf'} onClick={() => setKi(!ki)} title="Plan-Screenshot oder Liste (Text, PDF) von einer KI auswerten lassen">
              KI-Vorschlag
            </button>
            <button className={preisliste ? 'knopf-primaer' : 'knopf'} onClick={() => setPreisliste(preisliste ? undefined : { start: '' })} title="Preisliste einer Baumschule von ihrer Webseite einlesen">
              Preislisten
            </button>
            <button className="knopf" onClick={() => setEinstellungen(!einstellungen)}>
              Einstellungen
            </button>
          </div>
          {exportiert && <p className="mt-1 text-xs text-emerald-800">{exportiert}</p>}
          {projekt.positionen.length > 0 && (
            <div className="getoent mt-3 flex flex-wrap items-center gap-2 rounded-lg p-2 text-xs">
              <span className="font-medium">Lieferant für alle Pflanzen</span>
              <input className="feld w-44" list="lieferanten" placeholder={ROTH} value={alleLieferant} onChange={(e) => setAlleLieferant(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && lieferantFuerAlle()} />
              <button className="knopf" onClick={() => lieferantFuerAlle()} disabled={!alleLieferant.trim()}>
                Für alle übernehmen
              </button>
              <button className="knopf" onClick={() => setPreisliste(preisliste ? undefined : { start: alleLieferant.trim() })} title="Preisliste einer Baumschule von ihrer Webseite einlesen">
                Preisliste von Webseite …
              </button>
              {ladend > 0 && <span className="text-stone-500">Preise werden abgefragt ({ladend}) …</span>}
              {fehlend.length > 0 && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">
                  {fehlend.length} {fehlend.length === 1 ? 'Pflanze' : 'Pflanzen'} nicht bei {fehlendBei.length === 1 ? fehlendBei[0] : 'diesen Lieferanten'}: {fehlend.map((f) => f.kuerzel).join(', ')}
                </span>
              )}
              {qFehlt.length > 0 && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">Qualität nicht lieferbar: {qFehlt.map((f) => `${f.kuerzel} (${f.angebot.qualitaet})`).join(', ')}</span>
              )}
              {alleLieferant.trim() && !hatAbfrage(alleLieferant) && (
                <span className="text-stone-500">
                  Für diesen Lieferanten gibt es noch keine Preise. Von Hand eintragen oder{' '}
                  <button className="underline" onClick={() => setPreisliste({ start: alleLieferant.trim() })}>
                    Preisliste von der Webseite einlesen
                  </button>
                  .
                </span>
              )}
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-stone-600 sm:grid-cols-6">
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
            <div className="flex flex-col gap-1">
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={!!projekt.bilder?.zeigen}
                  onChange={(e) => aendere({ bilder: { typ: projekt.bilder?.typ ?? 'habitus', zeigen: e.target.checked } })}
                />
                Bilder (Liste und Excel)
              </label>
              {projekt.bilder?.zeigen && (
                <select
                  className="feld w-full py-0.5 text-xs"
                  title="Bildtyp für alle Pflanzen; einzelne Bilder per Klick auf das Bild ändern"
                  value={projekt.bilder.typ}
                  onChange={(e) => aendere({ bilder: { zeigen: true, typ: e.target.value } })}
                >
                  {Object.entries(BILDTYPEN).map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
              )}
            </div>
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

        {ki && <KiPlan projekt={projekt} liste={daten.liste} pflanzen={daten.pflanzen} index={index} onUebernehmen={kiUebernehmen} />}

        {preisliste && (
          <PreislisteImport
            key={preisliste.start}
            projekt={projekt}
            pflanzen={daten.pflanzen}
            start={preisliste.start}
            onLieferantFuerAlle={(l) => {
              setAlleLieferant(l)
              lieferantFuerAlle(l)
            }}
          />
        )}

        {vorlagen && <Vorlagen projekt={projekt} pflanzen={daten.pflanzen} onProjekt={setProjekt} />}

        <nav>
          <Segmente werte={TABS} aktiv={tab} onWahl={setTab} />
        </nav>

        {einstellungen && (
          <section className="space-y-3 karte p-3 text-sm">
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

        <div key={tab} className="erscheinen space-y-4">
        {tab === 'liste' && (
          <>
          <Liste
            projekt={projekt}
            gruppen={gruppen}
            preise={preise}
            onNochmals={nochmals}
            onAendern={aenderePos}
            onEntfernen={(id) => setProjekt((p) => ({ ...p, positionen: p.positionen.filter((x) => x.id !== id) }))}
            onVerschieben={verschieben}
          />
  
          {projekt.positionen.length > 0 && (
            <section className="ml-auto w-full max-w-sm karte p-3 text-sm tabular-nums">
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
  
          <FarbkonzeptAnsicht projekt={projekt} pflanzen={daten.pflanzen} onKonzept={(farbkonzept) => aendere({ farbkonzept })} />
          </>
        )}
        {tab === 'aspekt' && <Jahresaspekt projekt={projekt} pflanzen={daten.pflanzen} />}
        {tab === 'pflege' && <Pflegeplan projekt={projekt} pflanzen={daten.pflanzen} />}
        {tab === 'kosten' && <Kostenvergleich projekt={projekt} pflanzen={daten.pflanzen} preise={preise} onProjekt={setProjekt} />}
        {tab === 'oeko' && <OekowertAnsicht projekt={projekt} pflanzen={daten.pflanzen} />}
        {tab === 'vw' && <Vectorworks projekt={projekt} pflanzen={daten.pflanzen} onProjekt={setProjekt} />}
        {tab === 'plan' && <Pflanzplan projekt={projekt} pflanzen={daten.pflanzen} onProjekt={setProjekt} />}
        </div>
      </main>
    </div>
  )
}

/** Ältere Projekte: fehlende Stk/m² bei Stauden ergänzen (iGarten-Pflanzabstand, sonst Schätzung). */
function mitStk(p: Projekt, pflanzen: Map<number, Pflanze>): Projekt {
  let geaendert = false
  const positionen = p.positionen.map((ps) => {
    const pf = pflanzen.get(ps.plantId)
    if (ps.stkProM2 !== undefined || !pf || kategorien(pf).has('gehoelze')) return ps
    const v = stkVorschlag(pf)
    geaendert = true
    return { ...ps, stkProM2: v.stk, stkQuelle: v.quelle }
  })
  return geaendert ? { ...p, positionen } : p
}
