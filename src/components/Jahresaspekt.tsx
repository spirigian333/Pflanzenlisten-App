import { useState } from 'react'
import { bluetenFarbe } from '../lib/farben'
import { bildUrl, MONATE, waehleBild, type Pflanze } from '../lib/igarten'
import { ASPEKT_BILDTYP, aspekteImMonat } from '../lib/jahresaspekt'
import type { Projekt } from '../lib/model'

const MONATE_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

/** Jahresaspekt: pro Monat Bilder der Pflanzen, die blühen oder Struktur geben. */
export default function Jahresaspekt({ projekt, pflanzen }: { projekt: Projekt; pflanzen: Map<number, Pflanze> }) {
  const [monat, setMonat] = useState(() => new Date().getMonth() + 1)
  const alle = MONATE.map((_, i) => aspekteImMonat(projekt, pflanzen, i + 1))
  const eintraege = alle[monat - 1]
  if (!projekt.positionen.length) return <Leer />
  return (
    <section className="rounded border border-stone-200 bg-white p-3">
      <h2 className="font-semibold">Jahresaspekt</h2>
      <div className="mt-2 grid grid-cols-6 gap-1 sm:grid-cols-12">
        {MONATE.map((m, i) => {
          const a = alle[i]
          const farben = a.filter((e) => e.aspekt === 'Blüte').map((e) => bluetenFarbe(e.pflanze.bluetenfarben, e.pos.farbe)?.hex).filter(Boolean)
          return (
            <button
              key={m}
              onClick={() => setMonat(i + 1)}
              className={`rounded border p-1 text-xs ${monat === i + 1 ? 'border-emerald-700 ring-1 ring-emerald-700' : 'border-stone-200 hover:bg-stone-50'}`}
            >
              <div className="font-medium">{m}</div>
              <div className="mt-1 flex h-2 overflow-hidden rounded bg-stone-100">
                {farben.map((h, j) => (
                  <span key={j} className="flex-1" style={{ background: `#${h}` }} />
                ))}
              </div>
              <div className="mt-0.5 text-[10px] text-stone-500">{a.length || '–'}</div>
            </button>
          )
        })}
      </div>
      <h3 className="mt-3 text-sm font-semibold">{MONATE_LANG[monat - 1]}</h3>
      {eintraege.length === 0 && <p className="mt-1 text-sm text-stone-500">In diesem Monat wirkt keine Pflanze der Liste besonders.</p>}
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {eintraege.map((e) => {
          const bild = waehleBild(e.pflanze, ASPEKT_BILDTYP[e.aspekt], undefined)
          return (
            <figure key={e.pflanze.id} className="overflow-hidden rounded border border-stone-200">
              {bild ? (
                <img src={bildUrl(bild)} alt={e.pflanze.vollname} loading="lazy" className="aspect-[3/2] w-full object-cover" />
              ) : (
                <div className="flex aspect-[3/2] items-center justify-center bg-stone-100 text-xs text-stone-400">kein Bild</div>
              )}
              <figcaption className="p-1.5 text-xs">
                <span className="mr-1 rounded bg-stone-100 px-1 font-mono">{e.pos.kuerzel}</span>
                <i>{e.pflanze.botanisch}</i> {e.pflanze.sorte}
                <div className="text-stone-500">{e.aspekt}</div>
              </figcaption>
            </figure>
          )
        })}
      </div>
      <p className="mt-2 text-[11px] text-stone-500">Bilder und Daten: iGarten.ch. Winterstruktur = immergrüne Pflanzen und Gräser, die über den Winter stehen bleiben.</p>
    </section>
  )
}

function Leer() {
  return <div className="rounded border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">Füge zuerst Pflanzen zur Liste hinzu.</div>
}
