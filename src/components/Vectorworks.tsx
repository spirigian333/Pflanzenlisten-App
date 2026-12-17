import { useCallback, useEffect, useMemo, useState } from 'react'
import { bluetenFarbe } from '../lib/farben'
import type { Pflanze } from '../lib/igarten'
import type { Position, Projekt } from '../lib/model'
import { durchmesser, LEERER_PLAN } from '../lib/plan'
import { herunterladen } from '../lib/speicher'
import {
  erzeugeVwPaket,
  leseVwMengen,
  vwAbgleich,
  vwAnweisung,
  vwMengenUebernehmen,
  vwOrdnerName,
  vwScriptEinfuegen,
  vwScriptMengen,
  VW_ARBEITSBLATT,
  type VwAbgleich,
  type VwMengen,
} from '../lib/vectorworks'

interface Status {
  gefunden: boolean
  lebt: boolean
  pausiert: boolean
  version?: string
  meldung: string
}

interface Dateien {
  einfuegen: string
  mengen: string
  ergebnis: string
}

async function json<T>(res: Response): Promise<T> {
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.fehler ?? `Fehler ${res.status}`)
  return d as T
}

/** Austausch mit Vectorworks: Liste als Symbole und Legende hinüber, gezählte Mengen zurück. */
export default function Vectorworks({ projekt, pflanzen, onProjekt }: { projekt: Projekt; pflanzen: Map<number, Pflanze>; onProjekt: (f: (p: Projekt) => Projekt) => void }) {
  const [status, setStatus] = useState<Status | null>(null)
  const [lokal, setLokal] = useState(true)
  const [busy, setBusy] = useState<string>()
  const [meldung, setMeldung] = useState<{ text: string; fehler?: boolean }>()
  const [dateien, setDateien] = useState<Dateien>()
  const [mengen, setMengen] = useState<VwMengen>()
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set())
  const [eingefuegt, setEingefuegt] = useState('')

  const info = useCallback(
    (pos: Position) => {
      const p = pflanzen.get(pos.plantId)
      return {
        botanisch: pos.nameAnzeige || p?.vollname || pos.kuerzel,
        deutsch: p?.deutsch ?? '',
        d: durchmesser(projekt.plan ?? LEERER_PLAN, pos, p),
        farbe: p ? bluetenFarbe(p.bluetenfarben, pos.farbe)?.hex : undefined,
      }
    },
    [pflanzen, projekt.plan],
  )
  const paket = useMemo(() => erzeugeVwPaket(projekt, info), [projekt, info])
  const abgleich: VwAbgleich[] = useMemo(() => (mengen ? vwAbgleich(projekt, mengen) : []), [projekt, mengen])

  const ladeStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/vectorworks/status')
      if (res.status === 501) {
        setLokal(false)
        return
      }
      setStatus(await json<Status>(res))
    } catch {
      setStatus(null)
    }
  }, [])
  useEffect(() => {
    ladeStatus()
    const t = setInterval(ladeStatus, 5000)
    return () => clearInterval(t)
  }, [ladeStatus])

  function zeigeMengen(m: VwMengen) {
    setMengen(m)
    const a = vwAbgleich(projekt, m)
    setGewaehlt(new Set(a.filter((x) => x.neu !== x.alt).map((x) => x.posId)))
    if (m.projektId && m.projektId !== projekt.id) setMeldung({ text: 'Achtung: Diese Mengen stammen aus einem anderen Projekt. Zuordnung erfolgt über die Kürzel.', fehler: true })
  }

  async function senden(was: 'einfuegen' | 'mengen') {
    setBusy(was)
    setMeldung(undefined)
    try {
      const d = await json<{ dateien: Dateien; bericht?: Record<string, unknown>; mengen?: VwMengen }>(
        await fetch('/api/vectorworks/senden', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ was, paket }) }),
      )
      setDateien(d.dateien)
      if (was === 'mengen' && d.mengen) {
        zeigeMengen(d.mengen)
        setMeldung({ text: `${d.mengen.mengen.reduce((s, m) => s + m.anzahl, 0)} Pflanzen in Vectorworks gezählt. Prüfe die Mengen unten und übernimm sie.` })
      } else {
        const b = d.bericht ?? {}
        const teile = [
          Array.isArray(b.symbole_neu) && `${b.symbole_neu.length} Symbole neu`,
          Array.isArray(b.symbole_vorhanden) && b.symbole_vorhanden.length > 0 && `${b.symbole_vorhanden.length} schon vorhanden`,
          typeof b.pflanzen === 'number' && b.pflanzen > 0 && `${b.pflanzen} Pflanzen gesetzt`,
          typeof b.beete === 'number' && b.beete > 0 && `${b.beete} Beete`,
          typeof b.arbeitsblatt === 'string' && `Arbeitsblatt ${b.arbeitsblatt}`,
        ].filter(Boolean)
        const hinweise = Array.isArray(b.hinweise) ? ` ${b.hinweise.join(' ')}` : ''
        setMeldung({ text: `In Vectorworks eingefügt: ${teile.join(', ') || 'fertig'}.${hinweise}` })
      }
    } catch (e) {
      setMeldung({ text: (e as Error).message, fehler: true })
    } finally {
      setBusy(undefined)
      ladeStatus()
    }
  }

  async function paketSpeichern() {
    setBusy('paket')
    setMeldung(undefined)
    try {
      const d = await json<{ dateien: Dateien }>(await fetch('/api/vectorworks/paket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paket }) }))
      setDateien(d.dateien)
      setMeldung({ text: 'Scripts im App-Ordner gespeichert. Text unten kopieren und Claude geben, oder das Script in Vectorworks ausführen.' })
    } catch (e) {
      setMeldung({ text: (e as Error).message, fehler: true })
    } finally {
      setBusy(undefined)
    }
  }

  async function mengenAusDatei() {
    setBusy('datei')
    setMeldung(undefined)
    try {
      const d = await json<{ mengen: VwMengen; geaendert: string }>(await fetch(`/api/vectorworks/mengen?projekt=${encodeURIComponent(projekt.name)}`))
      zeigeMengen(d.mengen)
      setMeldung({ text: `Mengen vom ${new Date(d.geaendert).toLocaleString('de-CH')} geladen.` })
    } catch (e) {
      setMeldung({ text: (e as Error).message, fehler: true })
    } finally {
      setBusy(undefined)
    }
  }

  function mengenAusText() {
    try {
      zeigeMengen(leseVwMengen(eingefuegt))
      setMeldung({ text: 'Mengen gelesen. Prüfe sie unten und übernimm sie.' })
    } catch (e) {
      setMeldung({ text: (e as Error).message, fehler: true })
    }
  }

  function uebernehmen() {
    onProjekt((p) => vwMengenUebernehmen(p, abgleich, gewaehlt))
    setMeldung({ text: `${gewaehlt.size} Mengen übernommen (Modus «Stück»). Preise und Excel sind aktualisiert.` })
    setMengen(undefined)
  }

  async function kopieren(text: string) {
    await navigator.clipboard.writeText(text)
    setMeldung({ text: 'Kopiert. In Claude (mit deinem Vectorworks-MCP) einfügen.' })
  }

  if (!projekt.positionen.length) return <div className="rounded border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">Füge zuerst Pflanzen zur Liste hinzu.</div>

  const verbunden = !!status?.lebt && !status.pausiert
  const dateiName = vwOrdnerName(projekt)

  return (
    <section className="space-y-4 karte p-3 text-sm">
      <div>
        <h2 className="font-semibold">Vectorworks</h2>
        <p className="text-xs text-stone-500">
          Die Liste kommt als Symbole «Pfl_Kürzel», gezeichnete Legende und Arbeitsblatt «{VW_ARBEITSBLATT}» ins aktive Vectorworks-Dokument. Du setzt die Symbole im Plan; die Spalte «Anzahl Plan» zählt in Vectorworks
          mit. Mit «Mengen aktualisieren» holst du die Anzahl zurück in die Liste.
        </p>
      </div>

      {lokal ? (
        <div className={`rounded border p-2 text-xs ${verbunden ? 'border-green-300 bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100' : 'border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100'}`}>
          <span className={`mr-1 inline-block h-2 w-2 rounded-full ${verbunden ? 'bg-green-600' : 'bg-amber-500'}`} />
          {status ? status.meldung : 'Verbindung wird geprüft …'}
          {status && !verbunden && status.gefunden && <span> Öffne Vectorworks und die Palette «VWX Bridge», dann geht es mit einem Klick.</span>}
        </div>
      ) : (
        <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">Online-Version: keine direkte Verbindung zu Vectorworks. Lade die Scripts herunter und führe sie in Vectorworks aus.</div>
      )}

      <div className="flex flex-wrap gap-2">
        <button className="knopf-primaer px-3 py-1.5" disabled={!lokal || !verbunden || !!busy} onClick={() => senden('einfuegen')}>
          {busy === 'einfuegen' ? 'Wird eingefügt …' : 'In Vectorworks einfügen'}
        </button>
        <button className="knopf-primaer px-3 py-1.5" disabled={!lokal || !verbunden || !!busy} onClick={() => senden('mengen')}>
          {busy === 'mengen' ? 'Zählt …' : 'Mengen aus Vectorworks aktualisieren'}
        </button>
      </div>

      {meldung && <div className={`rounded p-2 text-xs ${meldung.fehler ? 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200' : 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-200'}`}>{meldung.text}</div>}

      {mengen && (
        <div>
          <h3 className="font-semibold">Mengen aus Vectorworks{mengen.dokument ? ` (${mengen.dokument})` : ''}</h3>
          {abgleich.length === 0 ? (
            <p className="text-xs text-stone-500">Keine Kürzel aus der Liste gefunden.</p>
          ) : (
            <table className="mt-1 w-full max-w-xl text-xs tabular-nums">
              <thead>
                <tr className="text-left text-stone-500">
                  <th className="w-6" />
                  <th>Kürzel</th>
                  <th>Pflanze</th>
                  <th className="text-right">bisher</th>
                  <th className="text-right">Vectorworks</th>
                </tr>
              </thead>
              <tbody>
                {abgleich.map((a) => {
                  const pos = projekt.positionen.find((p) => p.id === a.posId)
                  return (
                    <tr key={a.posId} className={`border-t border-stone-100 ${a.neu === a.alt ? 'text-stone-400' : ''}`}>
                      <td>
                        <input
                          type="checkbox"
                          checked={gewaehlt.has(a.posId)}
                          onChange={(e) =>
                            setGewaehlt((g) => {
                              const n = new Set(g)
                              if (e.target.checked) n.add(a.posId)
                              else n.delete(a.posId)
                              return n
                            })
                          }
                        />
                      </td>
                      <td className="font-mono">{a.kuerzel}</td>
                      <td className="italic">{pos ? info(pos).botanisch : ''}</td>
                      <td className="text-right">{a.alt}</td>
                      <td className={`text-right ${a.neu !== a.alt ? 'font-semibold' : ''}`}>{a.neu}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          <div className="mt-2 flex gap-2">
            <button className="knopf-primaer px-3 py-1" disabled={!gewaehlt.size} onClick={uebernehmen}>
              {gewaehlt.size} Mengen übernehmen
            </button>
            <button className="knopf px-3 py-1" onClick={() => setMengen(undefined)}>
              Verwerfen
            </button>
          </div>
          <p className="mt-1 text-xs text-stone-500">Übernommene Positionen wechseln in den Modus «Stück». Flächig gerechnete Stauden ohne Symbole im Plan lässt du einfach abgewählt.</p>
        </div>
      )}

      <details className="rounded border border-stone-200 p-2 dark:border-stone-700">
        <summary className="cursor-pointer font-semibold">Ohne direkte Verbindung (über Claude oder den Script-Editor)</summary>
        <div className="mt-2 space-y-2 text-xs">
          {lokal && (
            <>
              <button className="knopf px-2 py-1" disabled={!!busy} onClick={paketSpeichern}>
                Scripts im App-Ordner speichern
              </button>
              {dateien && (
                <div className="space-y-2">
                  <div>
                    <div className="text-stone-500">1. Einfügen – diesen Text Claude geben (mit deinem Vectorworks-MCP):</div>
                    <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded bg-stone-100 p-2 dark:bg-stone-800">{vwAnweisung(dateien.einfuegen, 'einfuegen')}</pre>
                    <button className="knopf mt-1 px-2 py-0.5" onClick={() => kopieren(vwAnweisung(dateien.einfuegen, 'einfuegen'))}>
                      Kopieren
                    </button>
                  </div>
                  <div>
                    <div className="text-stone-500">2. Mengen zählen – diesen Text Claude geben, danach hier «Mengen aus Datei laden»:</div>
                    <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded bg-stone-100 p-2 dark:bg-stone-800">{vwAnweisung(dateien.mengen, 'mengen')}</pre>
                    <button className="knopf mt-1 px-2 py-0.5" onClick={() => kopieren(vwAnweisung(dateien.mengen, 'mengen'))}>
                      Kopieren
                    </button>
                  </div>
                  <p className="text-stone-500">
                    Ohne Claude: In Vectorworks im Ressourcen-Manager ein neues Script (Sprache Python) anlegen und die Zeile <code>exec(…)</code> von oben einfügen. Ein Doppelklick darauf führt es aus.
                  </p>
                </div>
              )}
              <button className="knopf px-2 py-1" disabled={!!busy} onClick={mengenAusDatei}>
                Mengen aus Datei laden
              </button>
            </>
          )}
          {!lokal && (
            <div className="flex flex-wrap gap-1">
              <button className="knopf px-2 py-1" onClick={() => herunterladen(vwScriptEinfuegen(paket), `einfuegen_${dateiName}.py`, 'text/x-python;charset=utf-8')}>
                einfuegen.py
              </button>
              <button className="knopf px-2 py-1" onClick={() => herunterladen(vwScriptMengen(paket), `mengen_zaehlen_${dateiName}.py`, 'text/x-python;charset=utf-8')}>
                mengen_zaehlen.py
              </button>
            </div>
          )}
          <div>
            <div className="text-stone-500">Ergebnis von «Mengen zählen» einfügen (falls die Datei nicht geschrieben werden konnte):</div>
            <textarea className="feld mt-1 h-20 w-full font-mono" value={eingefuegt} onChange={(e) => setEingefuegt(e.target.value)} placeholder='{"format": "pflanzenliste-vectorworks-mengen", …}' />
            <button className="knopf mt-1 px-2 py-0.5" disabled={!eingefuegt.trim()} onClick={mengenAusText}>
              Mengen lesen
            </button>
          </div>
        </div>
      </details>
    </section>
  )
}
