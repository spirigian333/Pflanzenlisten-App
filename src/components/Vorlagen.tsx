import { useEffect, useState } from 'react'
import type { Pflanze } from '../lib/igarten'
import type { Projekt } from '../lib/model'
import { ladeVorlagen, loescheVorlage, speichereVorlage, vorlageAusProjekt, vorlageEinfuegen, type Vorlage } from '../lib/vorlagen'
import { ZahlFeld } from './Felder'

/** Vorlagen: aktuelle Pflanzenkombination speichern oder eine gespeicherte einfügen. */
export default function Vorlagen({ projekt, pflanzen, onProjekt }: { projekt: Projekt; pflanzen: Map<number, Pflanze>; onProjekt: (f: (p: Projekt) => Projekt) => void }) {
  const [liste, setListe] = useState<Vorlage[]>([])
  const [name, setName] = useState('')
  const [beschreibung, setBeschreibung] = useState('')
  const [flaeche, setFlaeche] = useState<number>()
  const [bereich, setBereich] = useState('')
  const [meldung, setMeldung] = useState('')
  const neuLaden = () => ladeVorlagen().then(setListe)
  useEffect(() => {
    neuLaden()
  }, [])

  async function speichern() {
    const v = vorlageAusProjekt(projekt, name.trim() || projekt.name, beschreibung.trim())
    await speichereVorlage(v)
    setName('')
    setBeschreibung('')
    setMeldung(`Vorlage «${v.name}» gespeichert (${v.positionen.length} Pflanzen).`)
    neuLaden()
  }

  return (
    <section className="space-y-3 rounded border border-stone-200 bg-white p-3 text-sm">
      <h3 className="font-semibold">Vorlagen</h3>
      <div className="flex flex-wrap items-end gap-2 text-xs">
        <label>
          Name
          <input className="feld block w-56" placeholder={projekt.name} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex-1">
          Beschreibung
          <input className="feld block w-full" placeholder="z. B. sonniger Kiesgarten, trocken, blau-gelb" value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} />
        </label>
        <button className="knopf-primaer" disabled={!projekt.positionen.length} onClick={speichern}>
          Liste als Vorlage speichern
        </button>
      </div>
      {meldung && <p className="text-xs text-emerald-800">{meldung}</p>}
      {liste.length > 0 && (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
            Beim Einfügen
            <label className="flex items-center gap-1">
              Fläche verteilen auf
              <ZahlFeld className="w-16 py-0.5" wert={flaeche} onWert={setFlaeche} placeholder="m²" />
              m²
            </label>
            <label className="flex items-center gap-1">
              Bereich
              <input className="feld w-28 py-0.5" value={bereich} onChange={(e) => setBereich(e.target.value)} placeholder="Beet" />
            </label>
          </div>
          <ul className="divide-y divide-stone-100 rounded border border-stone-200">
            {liste.map((v) => (
              <li key={v.id} className="flex items-center gap-2 px-2 py-1.5 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{v.name}</div>
                  <div className="truncate text-stone-500">
                    {v.positionen.length} Pflanzen
                    {v.beschreibung && ` · ${v.beschreibung}`}
                    {' · '}
                    {v.positionen
                      .slice(0, 6)
                      .map((x) => pflanzen.get(x.plantId)?.botanisch)
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                </div>
                <button
                  className="knopf py-0.5"
                  onClick={() => {
                    onProjekt((p) => vorlageEinfuegen(p, v, pflanzen, flaeche, bereich.trim()))
                    setMeldung(`«${v.name}» eingefügt.`)
                  }}
                >
                  Einfügen
                </button>
                <button
                  className="px-1 text-stone-400 hover:text-red-700"
                  title="Vorlage löschen"
                  onClick={async () => {
                    await loescheVorlage(v.id)
                    neuLaden()
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {liste.length === 0 && <p className="text-xs text-stone-500">Noch keine Vorlagen. Speichere eine gelungene Liste, um sie in anderen Projekten wiederzuverwenden.</p>}
    </section>
  )
}
