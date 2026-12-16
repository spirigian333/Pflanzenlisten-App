import { useEffect, useMemo, useRef, useState } from 'react'
import type MiniSearch from 'minisearch'
import type { Pflanze } from '../lib/igarten'
import { antwortLesen, baueNamenIndex, bildVorbereiten, kiPlanVorschlag, kiStatus, standortText, TREFFER_TEXT, universalPrompt, zuordnen, type KiAntwort, type KiPflanze, type Zuordnung } from '../lib/ki'
import { GRUPPEN, type Gruppe, type Projekt } from '../lib/model'
import { pdfAlsText } from '../lib/pdftext'
import Segmente from './Segmente'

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

/** KI-Vorschlag: Screenshot eines Plans oder eine Liste (Text/PDF) an eine KI geben und die erkannten Pflanzen übernehmen. */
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
  const [modus, setModus] = useState<'kopieren' | 'api'>(() => {
    try {
      return localStorage.getItem('ki-modus') === 'api' ? 'api' : 'kopieren'
    } catch {
      return 'kopieren'
    }
  })
  const [quelle, setQuelle] = useState<'plan' | 'liste'>(() => {
    try {
      return localStorage.getItem('ki-quelle') === 'liste' ? 'liste' : 'plan'
    } catch {
      return 'plan'
    }
  })
  const [listeText, setListeText] = useState('')
  const [listeInfo, setListeInfo] = useState('')
  const [liestPdf, setLiestPdf] = useState(false)
  const listeFeld = useRef<HTMLInputElement>(null)
  const [kiText, setKiText] = useState('')
  const [kopiert, setKopiert] = useState('')
  const [fehler, setFehler] = useState('')
  const [antwort, setAntwort] = useState<KiAntwort>()
  const [antwortAusListe, setAntwortAusListe] = useState(false)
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

  function waehleQuelle(q: 'plan' | 'liste') {
    setQuelle(q)
    setFehler('')
    try {
      localStorage.setItem('ki-quelle', q)
    } catch {
      // egal
    }
  }

  /** Liste aus einer Datei: PDF (Text wird im Browser gelesen) oder Textdatei (TXT, CSV). */
  async function listeLaden(datei: File | null | undefined) {
    if (!datei) return
    setFehler('')
    const name = datei.name || 'Datei'
    try {
      if (datei.type === 'application/pdf' || /\.pdf$/i.test(name)) {
        setLiestPdf(true)
        const { text, seiten } = await pdfAlsText(datei)
        setListeText(text)
        setListeInfo(`${name}, ${seiten} ${seiten === 1 ? 'Seite' : 'Seiten'}`)
      } else if (datei.type.startsWith('text/') || /\.(txt|csv|tsv|md)$/i.test(name)) {
        setListeText((await datei.text()).replace(/\t/g, '  |  '))
        setListeInfo(name)
      } else if (datei.type.startsWith('image/')) {
        waehleQuelle('plan')
        laden(datei)
      } else {
        setFehler('Bitte eine PDF- oder Textdatei wählen. Aus Word oder Excel den Text einfach kopieren und ins Feld einfügen.')
      }
    } catch (e) {
      setFehler((e as Error).message || 'Die Datei konnte nicht gelesen werden.')
    } finally {
      setLiestPdf(false)
    }
  }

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
      setQuelle('plan')
      laden(item.getAsFile())
    }
    window.addEventListener('paste', f)
    return () => window.removeEventListener('paste', f)
  }, [])

  const vorhanden = () => projekt.positionen.map((p) => pflanzen.get(p.plantId)?.vollname).filter((n): n is string => !!n)
  const mitListe = quelle === 'liste'
  const prompt = universalPrompt({ hinweis, standort: mitStandort ? standort : undefined, vorhanden: vorhanden(), liste: mitListe ? listeText : undefined })

  function waehleModus(m: 'kopieren' | 'api') {
    setModus(m)
    setFehler('')
    try {
      localStorage.setItem('ki-modus', m)
    } catch {
      // egal
    }
  }

  function zeigen(a: KiAntwort) {
    setAntwort(a)
    setAntwortAusListe(quelle === 'liste')
    setMeldung('')
    setZeilen(
      a.pflanzen.map((v) => {
        const z = zuordnen(v, namen, index, pflanzen)
        return { v, z, wahl: z.pflanze?.id, gruppe: v.gruppe, an: !!z.pflanze && !imProjekt.has(z.pflanze.id) }
      }),
    )
  }

  async function kopieren(was: 'prompt' | 'bild') {
    try {
      if (was === 'prompt') await navigator.clipboard.writeText(prompt)
      else {
        const blob = await (await fetch(bild!.vorschau)).blob()
        await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })])
      }
      setKopiert(was === 'prompt' ? 'Prompt kopiert' : 'Bild kopiert')
    } catch {
      setKopiert(was === 'prompt' ? 'Kopieren ging nicht, bitte den Text markieren und mit Ctrl+C kopieren' : 'Bild kopieren ging nicht, bitte die Bilddatei in der KI hochladen')
    }
    setTimeout(() => setKopiert(''), 4000)
  }

  function einlesen() {
    setFehler('')
    try {
      zeigen(antwortLesen(kiText))
    } catch (e) {
      setFehler((e as Error).message)
    }
  }

  async function senden() {
    if (mitListe ? !listeText.trim() : !bild) return
    setLaeuft(true)
    setFehler('')
    setMeldung('')
    abbruch.current = new AbortController()
    try {
      const a = await kiPlanVorschlag(
        {
          ...(mitListe ? { liste: listeText } : { bild: bild!.bild, mediaType: bild!.mediaType }),
          hinweis,
          standort: mitStandort ? standort : undefined,
          vorhanden: vorhanden(),
        },
        abbruch.current.signal,
      )
      zeigen(a)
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
    <section className="space-y-3 karte p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">KI-Vorschlag</h3>
        <Segmente
          werte={[['plan', 'Aus Plan (Bild)'], ['liste', 'Aus Liste (Text oder PDF)']] as const}
          aktiv={quelle}
          onWahl={waehleQuelle}
        />
      </div>

      <div className="flex flex-wrap gap-1 text-xs">
        <button className={`rounded px-2 py-1 ${modus === 'kopieren' ? 'bg-emerald-700 text-white' : 'bg-stone-100 hover:bg-stone-200'}`} onClick={() => waehleModus('kopieren')}>
          Mit beliebiger KI (kostenlos, Kopieren und Einfügen)
        </button>
        <button className={`rounded px-2 py-1 ${modus === 'api' ? 'bg-emerald-700 text-white' : 'bg-stone-100 hover:bg-stone-200'}`} onClick={() => waehleModus('api')}>
          Direkt per Claude API (eigener Schlüssel)
        </button>
      </div>

      {modus === 'api' && status && !status.aktiv && (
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
        {mitListe ? (
          <div className="flex flex-col gap-1 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-medium">1. Liste mit Pflanzennamen und Mengen</span>
              <button className="knopf ml-auto whitespace-nowrap py-0.5" onClick={() => listeFeld.current?.click()} disabled={liestPdf}>
                {liestPdf ? 'PDF wird gelesen …' : 'PDF oder Textdatei wählen'}
              </button>
              <input ref={listeFeld} type="file" accept=".pdf,application/pdf,.txt,.csv,.tsv,text/plain,text/csv" className="hidden" onChange={(e) => (listeLaden(e.target.files?.[0]), (e.target.value = ''))} />
            </div>
            <textarea
              className="feld min-h-40 flex-1 font-mono text-[11px]"
              placeholder={'Text hier einfügen oder ein PDF hineinziehen, z. B.\nSalvia nemorosa  22 Stk.\nEchinacea purpurea  309 Stk.\nCarpinus betulus  1631 Stk.'}
              value={listeText}
              onChange={(e) => (setListeText(e.target.value), setListeInfo(''))}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                if (!e.dataTransfer.files.length) return
                e.preventDefault()
                listeLaden(e.dataTransfer.files[0])
              }}
            />
            <span className="text-stone-500">
              {listeInfo ? `Eingelesen: ${listeInfo}. ` : ''}
              {listeText.trim() ? `${listeText.trim().split('\n').filter((z) => z.trim()).length} Zeilen. Du kannst den Text hier noch anpassen.` : 'Das PDF wird nur auf deinem Computer gelesen.'}
            </span>
          </div>
        ) : (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium">{modus === 'kopieren' ? '1. Plan (freiwillig, zum Kopieren und als Vorschau)' : '1. Plan'}</span>
          <div
            className="flex min-h-40 flex-1 cursor-pointer flex-col items-center justify-center rounded border-2 border-dashed border-stone-300 bg-stone-50 p-2 text-center text-xs text-stone-600 hover:border-emerald-600"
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
          {modus === 'kopieren' && bild && (
            <button className="knopf self-start text-xs" onClick={() => kopieren('bild')}>
              Bild kopieren
            </button>
          )}
        </div>
        )}
        <div className="flex flex-col gap-2 text-xs">
          <label className="flex flex-1 flex-col">
            {modus === 'kopieren' ? '2. Zusatzinfos (freiwillig, kommen in den Prompt)' : '2. Zusatzinfos (freiwillig)'}
            <textarea
              className="feld min-h-24 flex-1"
              placeholder={mitListe ? 'z. B. Hecke Carpinus als Sträucher/Hecke, Fläche Staudenbeet 120 m², Bereich «Innenhof»' : 'z. B. Massstab 1:100, sonnig und trocken, Farben blau-weiss, nur einheimische Pflanzen, nur das Beet oben links'}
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
          {modus === 'api' && (
            <>
              <span className="text-stone-500">
                {mitListe ? 'Die Liste wird zur Auswertung an Claude (Anthropic) geschickt, das kostet pro Liste etwa einen bis wenige Rappen.' : 'Das Bild wird zur Auswertung an Claude (Anthropic) geschickt, das kostet pro Plan einige Rappen.'}
              </span>
              <div className="flex items-center gap-2">
                <button className="knopf-primaer" disabled={(mitListe ? !listeText.trim() : !bild) || laeuft || !status?.aktiv} onClick={senden}>
                  {laeuft ? (mitListe ? 'Liste wird ausgewertet …' : 'Plan wird ausgewertet …') : mitListe ? 'Pflanzenliste erstellen' : 'Vorschlag erstellen'}
                </button>
                {laeuft && (
                  <button className="knopf" onClick={() => abbruch.current?.abort()}>
                    Abbrechen
                  </button>
                )}
              </div>
              {laeuft && <p className="text-stone-500">{mitListe ? 'Das dauert meist 10 bis 60 Sekunden.' : 'Das dauert meist 20 bis 90 Sekunden.'}</p>}
            </>
          )}
        </div>
      </div>

      {modus === 'kopieren' && (
        <div className="grid gap-3 text-xs md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="font-medium">{mitListe ? '3. Prompt kopieren und in eine KI geben' : '3. Prompt kopieren und zusammen mit dem Bild in eine KI geben'}</span>
              <button className="knopf-primaer ml-auto whitespace-nowrap py-0.5" disabled={mitListe && !listeText.trim()} onClick={() => kopieren('prompt')}>
                Prompt kopieren
              </button>
            </div>
            <textarea className="feld h-40 font-mono text-[11px]" readOnly value={prompt} onFocus={(e) => e.target.select()} />
            <span className="text-stone-500">
              {mitListe
                ? listeText.trim()
                  ? 'Die Liste steht schon im Prompt, du musst nichts anhängen. Funktioniert mit jeder KI, z. B. Claude, ChatGPT, Gemini oder Copilot: neuen Chat öffnen, Prompt einfügen, senden.'
                  : 'Zuerst links die Liste einfügen oder ein PDF wählen, dann kommt sie in den Prompt.'
                : 'Funktioniert mit KIs, die Bilder lesen können, z. B. Claude, ChatGPT, Gemini oder Copilot. Neuen Chat öffnen, Bild hochladen oder einfügen, Prompt einfügen, senden.'}
            </span>
            {kopiert && <span className="text-emerald-800">{kopiert}</span>}
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="font-medium">4. Antwort der KI hier einfügen</span>
              <button className="knopf-primaer ml-auto whitespace-nowrap py-0.5" disabled={!kiText.trim()} onClick={einlesen}>
                Antwort einlesen
              </button>
            </div>
            <textarea
              className="feld h-40 font-mono text-[11px]"
              placeholder="Ganze Antwort kopieren (am besten mit dem Kopieren-Knopf des Codeblocks) und hier einfügen"
              value={kiText}
              onChange={(e) => setKiText(e.target.value)}
            />
          </div>
        </div>
      )}

      {fehler && <p className="rounded bg-red-50 p-1.5 text-xs text-red-800">{fehler}</p>}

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
                          <span className={`mt-0.5 inline-block rounded px-1 ${z.v.quelle === 'im Plan' ? 'bg-sky-100 text-sky-900' : 'bg-violet-100 text-violet-900'}`}>{z.v.quelle === 'im Plan' && antwortAusListe ? 'aus der Liste' : z.v.quelle}</span>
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
            {antwort.modell && antwort.token && (
              <span className="ml-auto text-stone-500">
                {antwort.modell}
                {antwort.kostenUSD !== undefined && `, Kosten etwa ${antwort.kostenUSD < 0.01 ? 'unter USD 0.01' : `USD ${antwort.kostenUSD.toFixed(2)}`}`} ({antwort.token.eingabe.toLocaleString('de-CH')} +{' '}
                {antwort.token.ausgabe.toLocaleString('de-CH')} Token)
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
