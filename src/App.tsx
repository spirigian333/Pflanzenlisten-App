import { useEffect, useMemo, useState } from 'react'
import { ladeIgarten, type IgartenDaten } from './lib/daten'
import { baueIndex } from './lib/suche'
import { ladeProjekt } from './lib/speicher'
import type { Projekt } from './lib/model'
import Projekte from './components/Projekte'
import ProjektAnsicht from './components/ProjektAnsicht'

export default function App() {
  const [daten, setDaten] = useState<IgartenDaten>()
  const [fehler, setFehler] = useState<string>()
  const [offen, setOffen] = useState<Projekt>()
  const [dunkel, setDunkel] = useState(() => document.documentElement.classList.contains('dark'))
  function umschalten() {
    const neu = !dunkel
    setDunkel(neu)
    // Hell/Dunkel sanft überblenden statt hart umzuschalten
    const html = document.documentElement
    html.classList.add('thema-wechsel')
    html.classList.toggle('dark', neu)
    window.setTimeout(() => html.classList.remove('thema-wechsel'), 400)
    try {
      localStorage.setItem('darstellung', neu ? 'dunkel' : 'hell')
    } catch {}
  }

  useEffect(() => {
    ladeIgarten().then(setDaten, (e) => setFehler(String(e.message ?? e)))
  }, [])

  // Zuletzt geöffnetes Projekt nach Neuladen wieder öffnen
  useEffect(() => {
    const id = sessionStorage.getItem('offenesProjekt')
    if (id) ladeProjekt(id).then((p) => p && setOffen(p))
  }, [])
  useEffect(() => {
    if (offen) sessionStorage.setItem('offenesProjekt', offen.id)
    else sessionStorage.removeItem('offenesProjekt')
  }, [offen?.id])

  const index = useMemo(() => (daten ? baueIndex(daten.liste) : undefined), [daten])

  return (
    <div className="min-h-screen">
      <header className="kopfzeile flex h-14 items-center justify-between px-4">
        <button className="titel-app text-lg font-semibold" onClick={() => setOffen(undefined)}>
          🌿 Pflanzenliste
        </button>
        <div className="flex items-center gap-3 text-xs opacity-90">
          <button className="knopf px-2 py-0.5 text-xs" onClick={umschalten} title="Hell- oder Dunkelmodus">
            {dunkel ? '☀ Hell' : '☾ Dunkel'}
          </button>
          <span>
          Pflanzendaten:{' '}
          <a className="underline" href="https://www.igarten.ch" target="_blank" rel="noreferrer">
            iGarten.ch
          </a>
          {daten?.stand && <> · Stand {new Date(daten.stand).toLocaleDateString('de-CH')}</>}
          {daten && <> · {daten.liste.length.toLocaleString('de-CH')} Pflanzen</>}
          </span>
        </div>
      </header>

      {fehler && (
        <div className="m-4 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-semibold">Die iGarten-Daten konnten nicht geladen werden.</p>
          <p className="mt-1">{fehler}</p>
          <p className="mt-2">Läuft der lokale Server (npm run dev) und besteht eine Internetverbindung?</p>
        </div>
      )}
      {!daten && !fehler && <div className="p-8 text-center text-stone-500">Lade iGarten-Daten …</div>}

      {daten && index && !offen && <Projekte onOeffnen={setOffen} />}
      {daten && index && offen && (
        <ProjektAnsicht key={offen.id} start={offen} daten={daten} index={index} onSchliessen={() => setOffen(undefined)} />
      )}
    </div>
  )
}
