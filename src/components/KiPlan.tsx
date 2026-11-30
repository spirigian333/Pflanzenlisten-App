import { useEffect, useMemo, useRef, useState } from 'react'
import type MiniSearch from 'minisearch'
import type { Pflanze } from '../lib/igarten'
import { baueNamenIndex, bildVorbereiten, kiPlanVorschlag, kiStatus, standortText, TREFFER_TEXT, zuordnen, type KiAntwort, type KiPflanze, type Zuordnung } from '../lib/ki'
import { GRUPPEN, type Gruppe, type Projekt } from '../lib/model'

interface Zeile {
  v: KiPflanze
  z: Zuordnung
  wahl?: number // gewählte iGarten-ID
  gruppe: Gruppe
  an: boolean
}

export interface KiUebernahme {
  pflanze: Pflanze
  gruppe: Gruppe
  vorschlag: KiPflanze
  /** Sortenname aus dem Plan, wenn iGarten nur die Art kennt */
  sorteAusPlan?: string
}

const TREFFER_FARBE: Record<string, string> = {
  genau: 'bg-emerald-100 text-emerald-900',
  synonym: 'bg-emerald-100 text-emerald-900',
  deutsch: 'bg-amber-100 text-amber-900',
  art: 'bg-amber-100 text-amber-900',
  unsicher: 'bg-amber-100 text-amber-900',
  keiner: 'bg-red-100 text-red-900',
}

/** KI-Vorschlag: Screenshot eines Plans an Claude schicken und die erkannten Pflanzen übernehmen. */
export default function KiPlan({
  projekt,
  liste,
  pflanzen,
  index,
  onUebernehmen,
}: {
  projekt: Projekt
  liste: Pflanze[]
  pflanzen: Map<number, Pflanze>
  index: MiniSearch<Pflanze>
  onUebernehmen: (x: KiUebernahme[]) => void
}) {
  const [status, setStatus] = useState<{ aktiv: boolean; modell: string } | null>(null)
  const [bild, setBild] = useState<Awaited<ReturnType<typeof bildVorbereiten>>>()
  const [hinweis, setHinweis] = useState('')
  const [mitStandort, setMitStandort] = useState(true)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')
  const [antwort, setAntwort] = useState<KiAntwort>()
  const [zeilen, setZeilen] = useState<Zeile[]>([])
  const [meldung, setMeldung] = useState('')
  const abbruch = useRef<AbortController>(undefined)
  const dateiFeld = useRef<HTMLInputElement>(null)
  const namen = useMemo(() => baueNamenIndex(liste), [liste])
  const imProjekt = new Set(projekt.positionen.map((p) => p.plantId))
  const standort = standortText(projekt.standort)

  useEffect(() => {
    kiStatus()
      .then(setStatus)
      .catch(() => setStatus({ aktiv: false, modell: '' }))
  }, [])

  async function laden(datei: Blob | null | undefined) {
    if (!datei || !datei.type.startsWith('image/')) {
      setFehler('Bitte ein Bild (PNG, JPEG) wählen. PDF-Pläne zuerst als Screenshot speichern.')
      return
    }
    setFehler('')
    try {
      setBild(await bildVorbereiten(datei))
    } catch {
      setFehler('Das Bild konnte nicht gelesen werden.')
    }
  }

  // Screenshot aus der Zwischenablage einfügen (Ctrl+V), solange das Fenster offen ist
  useEffect(() => {
    const f = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'))
      if (!item) return
      e.preventDefault()
      laden(item.getAsFile())
    }
    window.addEventListener('paste', f)
    return () => window.removeEventListener('paste', f)
  }, [])

  async function senden() {
    if (!bild) return
    setLaeuft(true)
    setFehler('')
    setMeldung('')
    abbruch.current = new AbortController()
    try {
      const a = await kiPlanVorschlag(
        {
          bild: bild.bild,
          mediaType: bild.mediaType,
          hinweis,
          standort: mitStandort ? standort : undefined,
          vorhanden: projekt.positionen.map((p) => pflanzen.get(p.plantId)?.vollname).filter((n): n is string => !!n),
        },
        abbruch.current.signal,
      )
      setAntwort(a)
      setZeilen(
        a.pflanzen.map((v) => {
          const z = zuordnen(v, namen, index, pflanzen)
          return { v, z, wahl: z.pflanze?.id, gruppe: v.gruppe, an: !!z.pflanze && !imProjekt.has(z.pflanze.id) }
        }),
      )
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setFehler((e as Error).message)
    } finally {
      setLaeuft(false)
    }
  }

  function uebernehmen(nur?: number) {
    const auswahl = zeilen
      .map((z, i) => ({ z, i }))
      .filter(({ z, i }) => (nur === undefined ? z.an : i === nur) && z.wahl !== undefined)
      .map(({ z }) => ({ pflanze: pflanzen.get(z.wahl!)!, gruppe: z.gruppe, vorschlag: z.v, sorteAusPlan: z.z.treffer === 'art' && z.wahl === z.z.pflanze?.id ? z.v.botanisch.trim() : undefined }))
      .filter((x) => x.pflanze)
    if (!auswahl.length) return
    onUebernehmen(auswahl)
    setZeilen((alt) => alt.map((z, i) => ((nur === undefined ? z.an : i === nur) ? { ...z, an: false } : z)))
    setMeldung(`${auswahl.length} ${auswahl.length === 1 ? 'Pflanze' : 'Pflanzen'} in die Liste übernommen.`)
  }

  const setZeile = (i: number, x: Partial<Zeile>) => setZeilen((alt) => alt.map((z, j) => (j === i ? { ...z, ...x } : z)))
  const angewaehlt = zeilen.filter((z) => z.an && z.wahl !== undefined).length

  return (
    <section className="space-y-3 rounded border border-stone-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">KI-Vorschlag aus Plan</h3>
        <span className="text-xs text-stone-500">Das Bild wird zur Auswertung an Claude (Anthropic) geschickt.</span>
      </div>

      {status && !status.aktiv && (
        <div className="rounded bg-amber-50 p-2 text-xs text-amber-900">
          <p className="font-medium">Noch kein API-Schlüssel eingerichtet.</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4">
            <li>
              Auf <span className="font-mono">console.anthropic.com</span> ein Konto erstellen, Guthaben laden und unter «API Keys» einen Schlüssel erstellen.
            </li>
            <li>
              Im App-Ordner die Datei <span className="font-mono">.env.beispiel</span> kopieren, die Kopie <span className="font-mono">.env</span> nennen und den Schlüssel nach{' '}
              <span className="font-mono">ANTHROPIC_API_KEY=</span> einfügen.
            </li>
            <li>Die App neu starten. Die Datei .env bleibt auf deinem Computer und kommt nie ins Repository.</li>
          </ol>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div
          className="flex min-h-40 cursor-pointer flex-col items-center justify-center rounded border-2 border-dashed border-stone-300 bg-stone-50 p-2 text-center text-xs text-stone-600 hover:border-emerald-600"
          onClick={() => dateiFeld.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            laden(e.dataTransfer.files[0])
          }}
        >
          {bild ? (
            <>
              <img src={bild.vorschau} alt="Plan" className="max-h-64 max-w-full object-contain" />
              <span className="mt-1">
                {bild.breite} × {bild.hoehe} px, klicken für ein anderes Bild
              </span>
            </>
          ) : (
            <>
              <span className="font-medium">Screenshot hier hineinziehen, klicken oder mit Ctrl+V einfügen</span>
              <span>Pflanzplan mit Legende, Situationsplan oder Skizze</span>
            </>
          )}
          <input ref={dateiFeld} type="file" accept="image/*" className="hidden" onChange={(e) => laden(e.target.files?.[0])} />
        </div>
        <div className="flex flex-col gap-2 text-xs">
          <label className="flex flex-1 flex-col">
            Zusatzinfos (freiwillig)
            <textarea
              className="feld min-h-24 flex-1"
              placeholder="z. B. Massstab 1:100, sonnig und trocken, Farben blau-weiss, nur einheimische Pflanzen, nur das Beet oben links"
              value={hinweis}
              onChange={(e) => setHinweis(e.target.value)}
            />
          </label>
          {standort && (
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={mitStandort} onChange={(e) => setMitStandort(e.target.checked)} />
              Standort aus dem Assistenten mitschicken ({standort})
            </label>
          )}
          <div className="flex items-center gap-2">
            <button className="knopf-primaer" disabled={!bild || laeuft || !status?.aktiv} onClick={senden}>
              {laeuft ? 'Plan wird ausgewertet …' : 'Vorschlag erstellen'}
            </button>
            {laeuft && (
              <button className="knopf" onClick={() => abbruch.current?.abort()}>
                Abbrechen
              </button>
            )}
          </div>
          {laeuft && <p className="text-stone-500">Das dauert meist 20 bis 90 Sekunden.</p>}
          {fehler && <p className="rounded bg-red-50 p-1.5 text-red-800">{fehler}</p>}
        </div>
      </div>

      {antwort && (
        <div className="space-y-2">
          <div className="rounded bg-stone-50 p-2 text-xs">
            <p>{antwort.planBeschreibung}</p>
            {antwort.massstab && <p className="mt-0.5 text-stone-600">Massstab: {antwort.massstab}</p>}
            {antwort.hinweise.length > 0 && (
              <ul className="mt-1 list-disc pl-4 text-stone-600">
                {antwort.hinweise.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            )}
          </div>

          {zeilen.length === 0 ? (
            <p className="text-xs text-stone-500">Keine Pflanzen erkannt.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-left text-stone-500">
                  <tr>
                    <th className="p-1"></th>
                    <th className="p-1">Vorschlag der KI</th>
                    <th className="p-1">Pflanze in iGarten</th>
                    <th className="p-1">Gruppe</th>
                    <th className="p-1">Menge</th>
                    <th className="p-1">Begründung</th>
                    <th className="p-1"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {zeilen.map((z, i) => {
                    const optionen = [z.z.pflanze, ...z.z.alternativen].filter((p): p is Pflanze => !!p)
                    const gewaehlt = z.wahl !== undefined ? pflanzen.get(z.wahl) : undefined
                    return (
                      <tr key={i} className="align-top">
                        <td className="p-1">
                          <input type="checkbox" checked={z.an} disabled={z.wahl === undefined} onChange={(e) => setZeile(i, { an: e.target.checked })} />
                        </td>
                        <td className="p-1">
                          <div className="font-medium italic">{z.v.botanisch}</div>
                          <div className="text-stone-500">
                            {[z.v.deutsch, z.v.kuerzel && `Kürzel ${z.v.kuerzel}`, z.v.bereich].filter(Boolean).join(' · ')}
                          </div>
                          <span className={`mt-0.5 inline-block rounded px-1 ${z.v.quelle === 'im Plan' ? 'bg-sky-100 text-sky-900' : 'bg-violet-100 text-violet-900'}`}>{z.v.quelle}</span>
                        </td>
                        <td className="p-1">
                          {optionen.length ? (
                            <select className="feld w-56 py-0.5" value={z.wahl ?? ''} onChange={(e) => setZeile(i, { wahl: e.target.value ? Number(e.target.value) : undefined, an: !!e.target.value })}>
                              {optionen.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.vollname}
                                  {p.deutsch ? ` (${p.deutsch})` : ''}
                                </option>
                              ))}
                              <option value="">nicht übernehmen</option>
                            </select>
                          ) : (
                            <span className="text-stone-500">Bitte links in der Suche von Hand suchen.</span>
                          )}
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            <span className={`rounded px-1 ${TREFFER_FARBE[z.z.treffer]}`}>{TREFFER_TEXT[z.z.treffer]}</span>
                            {gewaehlt && imProjekt.has(gewaehlt.id) && <span className="rounded bg-stone-200 px-1">schon in der Liste</span>}
                          </div>
                        </td>
                        <td className="p-1">
                          <select className="feld py-0.5" value={z.gruppe} onChange={(e) => setZeile(i, { gruppe: e.target.value as Gruppe })}>
                            {GRUPPEN.map((g) => (
                              <option key={g}>{g}</option>
                            ))}
                          </select>
                        </td>
                        <td className="whitespace-nowrap p-1">
                          {z.v.stueck != null && <div>{z.v.stueck} Stk.</div>}
                          {z.v.flaecheM2 != null && <div>{z.v.flaecheM2} m²</div>}
                          {z.v.stkProM2 != null && <div>{z.v.stkProM2} Stk/m²</div>}
                        </td>
                        <td className="p-1 text-stone-600">{z.v.begruendung}</td>
                        <td className="p-1">
                          <button className="knopf py-0.5" disabled={z.wahl === undefined} onClick={() => uebernehmen(i)} title="Diese Pflanze übernehmen">
                            +
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button className="knopf-primaer" disabled={!angewaehlt} onClick={() => uebernehmen()}>
              {angewaehlt} angewählte übernehmen
            </button>
            {meldung && <span className="text-emerald-800">{meldung}</span>}
            <span className="ml-auto text-stone-500">
              {antwort.modell}
              {antwort.kostenUSD !== undefined && `, Kosten etwa ${antwort.kostenUSD < 0.01 ? 'unter USD 0.01' : `USD ${antwort.kostenUSD.toFixed(2)}`}`} ({antwort.token.eingabe.toLocaleString('de-CH')} + {antwort.token.ausgabe.toLocaleString('de-CH')} Token)
            </span>
          </div>
        </div>
      )}
    </section>
  )
}
