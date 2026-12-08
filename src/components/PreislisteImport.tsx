import { useMemo, useState, useSyncExternalStore } from 'react'
import type { Pflanze } from '../lib/igarten'
import {
  abonniereKataloge,
  alleKataloge,
  dateiLesen,
  katalogErgebnis,
  katalogFuer,
  kiAntwortLesen,
  kiPrompt,
  loescheKatalog,
  ratenZuordnung,
  speichereKatalog,
  textStuecke,
  webseiteLesen,
  zeilenZuEintraegen,
  type EingeleseneTabelle,
  type Katalog,
  type KatalogEintrag,
  type SpaltenZuordnung,
} from '../lib/katalog'
import type { Projekt } from '../lib/model'
import Segmente from './Segmente'

type Gefunden = { url: string; text: string; typ: string }

/**
 * Preisliste einer Baumschule einlesen: Webseite eingeben → Preisliste (PDF, Excel, CSV) wählen →
 * Spalten zuordnen oder mit KI-Hilfe auslesen → als Katalog speichern. Danach kommen die Preise automatisch.
 */
export default function PreislisteImport({
  projekt,
  pflanzen,
  start,
  onLieferantFuerAlle,
}: {
  projekt: Projekt
  pflanzen: Map<number, Pflanze>
  start?: string
  onLieferantFuerAlle: (l: string) => void
}) {
  const kataloge = useSyncExternalStore(abonniereKataloge, alleKataloge)
  const [lieferant, setLieferant] = useState(start ?? '')
  const [webseite, setWebseite] = useState(() => katalogFuer(start)?.webseite ?? '')
  const [dateien, setDateien] = useState<Gefunden[]>()
  const [datei, setDatei] = useState<string>()
  const [tabelle, setTabelle] = useState<EingeleseneTabelle>()
  const [zu, setZu] = useState<SpaltenZuordnung>()
  const [modus, setModus] = useState<'tabelle' | 'ki'>('tabelle')
  const [laeuft, setLaeuft] = useState('')
  const [fehler, setFehler] = useState('')
  const [gespeichert, setGespeichert] = useState('')
  // KI-Hilfe
  const [handText, setHandText] = useState('')
  const [stueck, setStueck] = useState(0)
  const [kiText, setKiText] = useState('')
  const [kiEintraege, setKiEintraege] = useState<KatalogEintrag[]>([])
  const [kopiert, setKopiert] = useState('')

  function neueTabelle(t: EingeleseneTabelle, quelle: string) {
    setTabelle(t)
    setDatei(quelle)
    setZu(ratenZuordnung(t))
    setStueck(0)
    setKiEintraege([])
    setGespeichert('')
  }

  async function suchen() {
    setFehler('')
    setDateien(undefined)
    setTabelle(undefined)
    setLaeuft('Webseite wird geladen …')
    try {
      const r = await webseiteLesen(webseite)
      if (r.tabelle) neueTabelle(r.tabelle, r.url)
      else setDateien(r.dateien)
    } catch (e) {
      setFehler((e as Error).message)
    } finally {
      setLaeuft('')
    }
  }

  async function einlesen(url: string) {
    setFehler('')
    setLaeuft('Preisliste wird eingelesen …')
    try {
      const r = await webseiteLesen(url)
      if (!r.tabelle) throw new Error('Unter dieser Adresse ist keine Preisliste-Datei.')
      neueTabelle(r.tabelle, r.url)
    } catch (e) {
      setFehler((e as Error).message)
    } finally {
      setLaeuft('')
    }
  }

  async function dateiGewaehlt(f: File | undefined) {
    if (!f) return
    setFehler('')
    setLaeuft(`${f.name} wird eingelesen …`)
    try {
      neueTabelle(await dateiLesen(f), f.name)
    } catch (e) {
      setFehler((e as Error).message)
    } finally {
      setLaeuft('')
    }
  }

  const ausTabelle = useMemo(() => (tabelle && zu ? zeilenZuEintraegen(tabelle.zeilen, zu) : []), [tabelle, zu])
  const eintraege = modus === 'ki' ? kiEintraege : ausTabelle
  const kiQuelle = tabelle?.text ?? handText
  const stuecke = useMemo(() => (kiQuelle.trim() ? textStuecke(kiQuelle) : []), [kiQuelle])

  // Wie viele Pflanzen dieses Projekts sind in der Liste?
  const probe: Katalog = { lieferant, stand: '', quelle: modus, eintraege }
  const projektPflanzen = [...new Set(projekt.positionen.map((p) => p.plantId))].map((id) => pflanzen.get(id)).filter(Boolean) as Pflanze[]
  const treffer = eintraege.length ? projektPflanzen.filter((p) => katalogErgebnis(probe, p).gefunden) : []

  async function speichern() {
    const l = lieferant.trim()
    if (!l || !eintraege.length) return
    setFehler('')
    try {
      await speichereKatalog({
        lieferant: l,
        webseite: webseite.trim() || undefined,
        datei,
        stand: new Date().toISOString(),
        zuordnung: modus === 'tabelle' ? zu : undefined,
        quelle: modus,
        eintraege,
      })
      setGespeichert(l)
    } catch (e) {
      setFehler((e as Error).message)
    }
  }

  async function aktualisieren(k: Katalog) {
    if (!k.datei || !/^https?:/.test(k.datei) || !k.zuordnung) return
    setFehler('')
    setLaeuft(`Preisliste von ${k.lieferant} wird neu geladen …`)
    try {
      const r = await webseiteLesen(k.datei)
      if (!r.tabelle) throw new Error('Unter der gespeicherten Adresse ist keine Preisliste mehr. Bitte die Webseite neu durchsuchen.')
      const neu = zeilenZuEintraegen(r.tabelle.zeilen, k.zuordnung)
      if (!neu.length) throw new Error('Die neue Preisliste ist anders aufgebaut. Bitte neu einlesen und die Spalten zuordnen.')
      await speichereKatalog({ ...k, eintraege: neu, stand: new Date().toISOString() })
      setLaeuft('')
      setGespeichert(k.lieferant)
    } catch (e) {
      setFehler((e as Error).message)
    } finally {
      setLaeuft('')
    }
  }

  async function kopieren(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setKopiert('Prompt kopiert')
    } catch {
      setKopiert('Kopieren ging nicht, bitte den Text markieren und mit Ctrl+C kopieren')
    }
  }

  function kiUebernehmen() {
    setFehler('')
    try {
      const neu = kiAntwortLesen(kiText)
      setKiEintraege((alt) => [...alt, ...neu])
      setKiText('')
      setKopiert('')
      if (stueck < stuecke.length - 1) setStueck(stueck + 1)
    } catch (e) {
      setFehler((e as Error).message)
    }
  }

  const breite = tabelle ? Math.min(12, Math.max(0, ...tabelle.zeilen.slice(0, 200).map((z) => z.length))) : 0
  const spaltenWahl = (wert: number | string, onWahl: (v: string) => void, extra: [string, string][]) => (
    <select className="feld" value={String(wert)} onChange={(e) => onWahl(e.target.value)}>
      {extra.map(([v, t]) => (
        <option key={v} value={v}>
          {t}
        </option>
      ))}
      {Array.from({ length: breite }, (_, i) => (
        <option key={i} value={i}>
          Spalte {i + 1}
        </option>
      ))}
    </select>
  )
  const alsSpalte = (v: string) => (/^\d+$/.test(v) ? Number(v) : v)

  return (
    <section className="karte space-y-3 p-3 text-sm">
      <div>
        <h3 className="font-semibold">Preisliste einer Baumschule einlesen</h3>
        <p className="text-xs text-stone-500">
          Webseite der Baumschule eingeben: Die App sucht dort nach der Preisliste (PDF, Excel oder CSV), liest sie ein und speichert sie auf diesem Computer. Danach kommen die
          Preise für diesen Lieferanten automatisch in die Liste. Abgerufen wird nur die Adresse, die du eingibst.
        </p>
      </div>

      {kataloge.length > 0 && (
        <div className="getoent space-y-1 rounded-lg p-2 text-xs">
          <div className="font-medium">Gespeicherte Preislisten</div>
          {kataloge.map((k) => (
            <div key={k.lieferant} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{k.lieferant}</span>
              <span className="text-stone-500">
                {k.eintraege.length.toLocaleString('de-CH')} Preise · Stand {new Date(k.stand).toLocaleDateString('de-CH')}
                {k.quelle === 'ki' && ' · mit KI-Hilfe'}
              </span>
              {k.datei && /^https?:/.test(k.datei) && (
                <a className="text-stone-500 underline" href={k.datei} target="_blank" rel="noreferrer">
                  Quelle
                </a>
              )}
              <span className="ml-auto flex gap-1">
                <button className="knopf py-0.5" onClick={() => onLieferantFuerAlle(k.lieferant)} disabled={!projekt.positionen.length}>
                  Für alle Pflanzen
                </button>
                {k.zuordnung && k.datei && /^https?:/.test(k.datei) && (
                  <button className="knopf py-0.5" onClick={() => aktualisieren(k)} disabled={!!laeuft} title="Dieselbe Datei neu laden, z. B. für die neue Jahresliste">
                    Aktualisieren
                  </button>
                )}
                <button
                  className="knopf py-0.5"
                  onClick={() => {
                    setLieferant(k.lieferant)
                    setWebseite(k.webseite ?? '')
                  }}
                >
                  Neu einlesen
                </button>
                <button className="knopf py-0.5" onClick={() => loescheKatalog(k.lieferant)}>
                  Löschen
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-[14rem_1fr_auto]">
        <label className="text-xs text-stone-600">
          1. Baumschule (Lieferant)
          <input className="feld w-full" list="lieferanten" placeholder="z. B. Hauenstein AG" value={lieferant} onChange={(e) => setLieferant(e.target.value)} />
        </label>
        <label className="text-xs text-stone-600">
          2. Webseite mit der Preisliste
          <input
            className="feld w-full"
            type="url"
            placeholder="https://www.baumschule.ch/preisliste"
            value={webseite}
            onChange={(e) => setWebseite(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && webseite.trim() && suchen()}
          />
        </label>
        <div className="flex items-end gap-2">
          <button className="knopf-primaer" onClick={suchen} disabled={!webseite.trim() || !!laeuft}>
            Preisliste suchen
          </button>
          <label className="knopf cursor-pointer" title="Preisliste, die du selbst heruntergeladen hast">
            Datei wählen
            <input type="file" className="hidden" accept=".pdf,.xlsx,.csv,.txt" onChange={(e) => dateiGewaehlt(e.target.files?.[0])} />
          </label>
        </div>
      </div>

      {laeuft && <p className="text-xs text-stone-500">{laeuft}</p>}
      {fehler && (
        <div className="rounded bg-red-50 p-2 text-xs text-red-800">
          {fehler}
          {!tabelle && (
            <div className="mt-1">
              Du kannst auch die Datei von Hand herunterladen und mit «Datei wählen» einlesen, oder den Text der Preisliste kopieren und unten mit der{' '}
              <button className="underline" onClick={() => setModus('ki')}>
                KI-Hilfe
              </button>{' '}
              auslesen.
            </div>
          )}
        </div>
      )}

      {dateien && !tabelle && (
        <div className="space-y-1">
          <div className="text-xs font-medium">3. Gefundene Dateien: welche ist die Preisliste?</div>
          {dateien.slice(0, 15).map((d) => (
            <div key={d.url} className="flex items-center gap-2 text-xs">
              <span className="w-10 rounded bg-stone-100 px-1 text-center uppercase text-stone-600">{d.typ}</span>
              <a className="min-w-0 flex-1 truncate underline" href={d.url} target="_blank" rel="noreferrer" title={d.url}>
                {d.text}
              </a>
              <button className="knopf py-0.5" onClick={() => einlesen(d.url)} disabled={!!laeuft}>
                Einlesen
              </button>
            </div>
          ))}
        </div>
      )}

      {(tabelle || modus === 'ki') && (
        <>
          <Segmente
            werte={[['tabelle', 'Spalten zuordnen'], ['ki', 'KI-Hilfe']] as const}
            aktiv={modus}
            onWahl={(m) => {
              setModus(m)
              setFehler('')
            }}
          />
          {tabelle && (
            <p className="text-xs text-stone-500">
              Eingelesen: {tabelle.typ.toUpperCase()}
              {tabelle.seiten ? `, ${tabelle.seiten} Seiten` : ''}, {tabelle.zeilen.length.toLocaleString('de-CH')} Zeilen
              {datei && <> · {datei.split('/').pop()}</>}
            </p>
          )}
        </>
      )}

      {tabelle && zu && modus === 'tabelle' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1">
              Name
              {spaltenWahl(zu.name, (v) => setZu({ ...zu, name: alsSpalte(v) as SpaltenZuordnung['name'] }), [['auto', 'automatisch erkennen']])}
            </label>
            <label className="flex items-center gap-1">
              Qualität
              {spaltenWahl(zu.qualitaet, (v) => setZu({ ...zu, qualitaet: alsSpalte(v) as SpaltenZuordnung['qualitaet'] }), [
                ['auto', 'automatisch erkennen'],
                ['keine', 'keine'],
              ])}
            </label>
            <label className="flex items-center gap-1">
              Preis CHF
              {spaltenWahl(zu.preis, (v) => setZu({ ...zu, preis: alsSpalte(v) as SpaltenZuordnung['preis'] }), [['auto', 'automatisch (erster Preis)']])}
            </label>
            <label className="flex items-center gap-1" title="Weitere Qualitäten stehen oft ohne Namen unter der ersten Zeile">
              <input type="checkbox" checked={zu.nameVonOben} onChange={(e) => setZu({ ...zu, nameVonOben: e.target.checked })} />
              Zeilen ohne Namen gehören zur Pflanze darüber
            </label>
          </div>

          <details className="text-xs">
            <summary className="cursor-pointer text-stone-500">Rohdaten ansehen (erste 30 Zeilen)</summary>
            <div className="mt-1 max-h-64 overflow-auto">
              <table className="text-[11px]">
                <thead>
                  <tr className="text-stone-500">
                    {Array.from({ length: breite }, (_, i) => (
                      <th key={i} className="px-1 text-left font-normal">
                        Spalte {i + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tabelle.zeilen.slice(0, 30).map((z, i) => (
                    <tr key={i} className="border-t border-stone-200">
                      {Array.from({ length: breite }, (_, j) => (
                        <td key={j} className={`px-1 ${zu.name === j ? 'font-medium' : ''} ${zu.preis === j ? 'text-emerald-800' : ''}`}>
                          {z[j] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      )}

      {modus === 'ki' && (
        <div className="space-y-2 text-xs">
          <p className="text-stone-500">
            Für Preislisten, die sich nicht sauber zuordnen lassen: Die App teilt den Text in Stücke. Kopiere den Prompt in eine KI (Claude, ChatGPT, Gemini, Copilot), füge die
            Antwort hier ein und mach mit dem nächsten Stück weiter. Prüfe danach einige Preise stichprobenartig.
          </p>
          {!tabelle && (
            <label className="block">
              Text der Preisliste (aus der PDF oder Webseite kopiert)
              <textarea className="feld h-24 w-full font-mono text-[11px]" value={handText} onChange={(e) => setHandText(e.target.value)} />
            </label>
          )}
          {stuecke.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  Stück {stueck + 1} von {stuecke.length}
                </span>
                <button className="knopf py-0.5" disabled={stueck === 0} onClick={() => setStueck(stueck - 1)}>
                  ‹
                </button>
                <button className="knopf py-0.5" disabled={stueck >= stuecke.length - 1} onClick={() => setStueck(stueck + 1)}>
                  ›
                </button>
                <button className="knopf-primaer ml-auto py-0.5" onClick={() => kopieren(kiPrompt(lieferant, stuecke[stueck], stueck + 1, stuecke.length))}>
                  Prompt kopieren
                </button>
                {kopiert && <span className="text-emerald-800">{kopiert}</span>}
              </div>
              <textarea
                className="feld h-28 w-full font-mono text-[11px]"
                placeholder="Antwort der KI hier einfügen (die ganze Antwort mit dem Codeblock)"
                value={kiText}
                onChange={(e) => setKiText(e.target.value)}
              />
              <div className="flex items-center gap-2">
                <button className="knopf" onClick={kiUebernehmen} disabled={!kiText.trim()}>
                  Antwort übernehmen
                </button>
                <span className="text-stone-500">{kiEintraege.length.toLocaleString('de-CH')} Preise gesammelt</span>
                {kiEintraege.length > 0 && (
                  <button className="underline" onClick={() => setKiEintraege([])}>
                    zurücksetzen
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {eintraege.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs">
            <span className="font-medium">{eintraege.length.toLocaleString('de-CH')} Preise erkannt.</span>{' '}
            {projektPflanzen.length > 0 && (
              <span className={treffer.length ? 'text-emerald-800' : 'text-amber-800'}>
                {treffer.length} von {projektPflanzen.length} Pflanzen dieses Projekts gefunden.
              </span>
            )}
          </div>
          <div className="max-h-56 overflow-auto rounded border border-stone-200">
            <table className="w-full text-[11px]">
              <thead className="text-stone-500">
                <tr>
                  <th className="px-2 text-left font-normal">Name</th>
                  <th className="px-2 text-left font-normal">Qualität</th>
                  <th className="px-2 text-right font-normal">CHF</th>
                </tr>
              </thead>
              <tbody>
                {eintraege.slice(0, 40).map((e, i) => (
                  <tr key={i} className="border-t border-stone-200">
                    <td className="px-2">{e.name}</td>
                    <td className="px-2">{e.qualitaet}</td>
                    <td className="px-2 text-right tabular-nums">{e.preisCHF.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className="knopf-primaer" onClick={speichern} disabled={!lieferant.trim()}>
              Als Preisliste von {lieferant.trim() || '…'} speichern
            </button>
            {!lieferant.trim() && <span className="text-xs text-amber-800">Bitte oben den Namen der Baumschule eingeben.</span>}
          </div>
        </div>
      )}
      {tabelle && modus === 'tabelle' && !eintraege.length && (
        <p className="text-xs text-amber-800">Mit dieser Zuordnung wurden keine Preise erkannt. Wähle die Spalten von Hand oder nimm die KI-Hilfe.</p>
      )}

      {gespeichert && (
        <div className="flex flex-wrap items-center gap-2 rounded bg-emerald-50 p-2 text-xs text-emerald-900">
          Preisliste von {gespeichert} gespeichert. Pflanzen mit diesem Lieferanten bekommen die Preise jetzt automatisch.
          {projekt.positionen.length > 0 && (
            <button className="knopf py-0.5" onClick={() => onLieferantFuerAlle(gespeichert)}>
              {gespeichert} für alle Pflanzen setzen
            </button>
          )}
        </div>
      )}
    </section>
  )
}
