import { useEffect, useRef, useState } from 'react'
import { neueId, neuesProjekt, type Projekt } from '../lib/model'
import { herunterladen, ladeProjekte, loescheProjekt, projektAlsJson, projektAusJson, speichereProjekt } from '../lib/speicher'

export default function Projekte({ onOeffnen }: { onOeffnen: (p: Projekt) => void }) {
  const [liste, setListe] = useState<Projekt[]>([])
  const [name, setName] = useState('')
  const [fehler, setFehler] = useState<string>()
  const datei = useRef<HTMLInputElement>(null)

  const neuLaden = () => ladeProjekte().then(setListe)
  useEffect(() => {
    neuLaden()
  }, [])

  async function anlegen() {
    const p = neuesProjekt(name.trim() || 'Neues Projekt')
    await speichereProjekt(p)
    onOeffnen(p)
  }

  async function importieren(f: File) {
    try {
      const p = projektAusJson(await f.text())
      const existiert = liste.some((x) => x.id === p.id)
      const neu = existiert ? { ...p, id: neueId(), name: `${p.name} (Kopie)` } : p
      await speichereProjekt(neu)
      setFehler(undefined)
      neuLaden()
    } catch (e) {
      setFehler((e as Error).message)
    }
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Projekte</h1>
      <div className="mt-4 flex gap-2">
        <input
          className="feld flex-1"
          placeholder="Name des neuen Projekts, z. B. Staudenplatz"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && anlegen()}
        />
        <button className="knopf-primaer" onClick={anlegen}>
          Neues Projekt
        </button>
        <button className="knopf" onClick={() => datei.current?.click()}>
          Import (.json)
        </button>
        <input
          ref={datei}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => e.target.files?.[0] && importieren(e.target.files[0])}
        />
      </div>
      {fehler && <p className="mt-2 text-sm text-red-700">{fehler}</p>}

      <ul className="karte mt-6 divide-y divide-stone-100 overflow-hidden">
        {liste.length === 0 && <li className="p-4 text-sm text-stone-500">Noch keine Projekte. Lege oben eines an.</li>}
        {liste.map((p) => (
          <li key={p.id} className="zeile flex items-center gap-3 p-3">
            <button className="flex-1 text-left" onClick={() => onOeffnen(p)}>
              <div className="font-medium">{p.name}</div>
              <div className="text-xs text-stone-500">
                {[p.ort, p.bearbeiter, `${p.positionen.length} Pflanzen`, `geändert ${new Date(p.geaendert).toLocaleString('de-CH')}`]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </button>
            <button
              className="knopf"
              title="Als JSON-Datei speichern"
              onClick={() => herunterladen(projektAlsJson(p), `${p.name}.pflanzenliste.json`, 'application/json')}
            >
              Export
            </button>
            <button
              className="knopf text-red-700"
              onClick={async () => {
                if (confirm(`Projekt «${p.name}» löschen?`)) {
                  await loescheProjekt(p.id)
                  neuLaden()
                }
              }}
            >
              Löschen
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-stone-500">
        Projekte werden nur in diesem Browser gespeichert. Mit «Export» sicherst du ein Projekt als Datei.
      </p>
    </main>
  )
}
