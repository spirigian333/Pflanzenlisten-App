import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { normQualitaet, type LieferantAngebot } from '../lib/preise'

interface Eintrag {
  qualitaet: string
  preisCHF?: number
  text?: string
}

/**
 * Qualitätsfeld mit Auswahlliste: zeigt die Qualitäten, die der gewählte Lieferant für diese Pflanze
 * führt (mit Preis), lässt aber weiterhin jede eigene Eingabe zu.
 * Ohne Sortiment des Lieferanten werden übliche Qualitäten vorgeschlagen.
 */
export default function QualitaetWahl({
  wert,
  onWert,
  angebote,
  allgemein,
  lieferant,
  laden,
  title,
  className = '',
}: {
  wert: string
  onWert: (s: string) => void
  /** Sortiment des Lieferanten für diese Pflanze; undefined = nicht bekannt */
  angebote: LieferantAngebot[] | undefined
  allgemein: string[]
  lieferant?: string
  laden?: boolean
  title?: string
  className?: string
}) {
  const [offen, setOffen] = useState(false)
  const [alle, setAlle] = useState(true) // true: ganze Liste zeigen, false: nach Eingabe filtern
  const [aktiv, setAktiv] = useState(-1)
  const [lage, setLage] = useState<{ links: number; oben: number; breite: number; nachOben: boolean } | null>(null)
  const huelle = useRef<HTMLDivElement>(null)
  const eingabe = useRef<HTMLInputElement>(null)
  const listeRef = useRef<HTMLUListElement>(null)
  const listenId = useId()

  const vomLieferanten = !!angebote?.length
  const eintraege: Eintrag[] = vomLieferanten
    ? angebote!.map((a) => ({ qualitaet: a.qualitaet, preisCHF: a.preisCHF, text: a.qualitaetText }))
    : allgemein.map((q) => ({ qualitaet: q }))
  const suche = normQualitaet(wert)
  const gefiltert = alle || !suche ? eintraege : eintraege.filter((e) => normQualitaet(e.qualitaet).includes(suche))
  const gewaehlt = (e: Eintrag) => normQualitaet(e.qualitaet) === suche && suche !== ''

  // Liste als fixierte Ebene über der Tabelle (die Tabelle scrollt seitlich und würde sie sonst abschneiden)
  useLayoutEffect(() => {
    if (!offen) return
    const messen = () => {
      const r = eingabe.current?.getBoundingClientRect()
      if (!r) return
      const nachOben = window.innerHeight - r.bottom < 240 && r.top > window.innerHeight - r.bottom
      setLage({ links: r.left, oben: nachOben ? r.top - 4 : r.bottom + 4, breite: Math.max(r.width, 240), nachOben })
    }
    messen()
    window.addEventListener('scroll', messen, true)
    window.addEventListener('resize', messen)
    return () => {
      window.removeEventListener('scroll', messen, true)
      window.removeEventListener('resize', messen)
    }
  }, [offen])

  useEffect(() => {
    if (!offen) return
    const weg = (ev: PointerEvent) => {
      if (!huelle.current?.contains(ev.target as Node)) setOffen(false)
    }
    document.addEventListener('pointerdown', weg)
    return () => document.removeEventListener('pointerdown', weg)
  }, [offen])

  useEffect(() => {
    if (aktiv < 0) return
    listeRef.current?.children[aktiv]?.scrollIntoView({ block: 'nearest' })
  }, [aktiv])

  const oeffnen = (ganz: boolean) => {
    setAlle(ganz)
    setOffen(true)
    const i = eintraege.findIndex(gewaehlt)
    setAktiv(ganz ? i : -1)
  }
  const waehlen = (e: Eintrag) => {
    onWert(e.qualitaet)
    setOffen(false)
    setAlle(true)
  }

  return (
    <div ref={huelle} className={`relative ${className}`}>
      <input
        ref={eingabe}
        className="feld w-full pr-6"
        value={wert}
        placeholder="Qualität"
        title={title}
        role="combobox"
        aria-expanded={offen}
        aria-controls={listenId}
        aria-autocomplete="list"
        autoComplete="off"
        onFocus={() => oeffnen(true)}
        onClick={() => !offen && oeffnen(true)}
        onChange={(e) => {
          onWert(e.target.value)
          setAlle(false)
          setOffen(true)
          setAktiv(-1)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!offen) return oeffnen(true)
            const n = gefiltert.length
            if (!n) return
            setAktiv((a) => (e.key === 'ArrowDown' ? (a + 1) % n : (a - 1 + n) % n))
          } else if (e.key === 'Enter') {
            if (offen && aktiv >= 0 && gefiltert[aktiv]) {
              e.preventDefault()
              waehlen(gefiltert[aktiv])
            } else setOffen(false)
          } else if (e.key === 'Escape' || e.key === 'Tab') {
            setOffen(false)
          }
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Qualitäten anzeigen"
        className="absolute inset-y-0 right-0 flex w-6 items-center justify-center text-stone-500 hover:text-stone-900"
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => {
          if (offen && alle) return setOffen(false)
          eingabe.current?.focus()
          oeffnen(true)
        }}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {offen && lage && (
        <div
          className="qualitaet-liste fixed z-50 overflow-hidden rounded-lg text-sm"
          style={{ left: lage.links, top: lage.oben, width: lage.breite, transform: lage.nachOben ? 'translateY(-100%)' : undefined }}
          onPointerDown={(e) => e.preventDefault()}
        >
          <div className="titel-klein border-b px-2.5 py-1.5" style={{ borderColor: 'var(--karte-rand)' }}>
            {vomLieferanten ? `Bei ${lieferant} erhältlich` : laden ? 'Sortiment wird abgefragt … übliche Qualitäten' : 'Übliche Qualitäten'}
          </div>
          <ul id={listenId} ref={listeRef} role="listbox" className="max-h-60 overflow-y-auto py-1">
            {gefiltert.map((e, i) => (
              <li
                key={e.qualitaet}
                role="option"
                aria-selected={i === aktiv}
                className={`flex cursor-pointer items-baseline gap-2 px-2.5 py-1 ${i === aktiv ? 'qualitaet-aktiv' : ''}`}
                onPointerEnter={() => setAktiv(i)}
                onClick={() => waehlen(e)}
              >
                <span className="w-3 shrink-0 text-emerald-700">{gewaehlt(e) ? '✓' : ''}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{e.qualitaet}</span>
                  {e.text && <span className="block truncate text-[11px] text-stone-500" title={e.text}>{e.text}</span>}
                </span>
                {e.preisCHF !== undefined && <span className="shrink-0 tabular-nums text-stone-600">{e.preisCHF.toFixed(2)}</span>}
              </li>
            ))}
            {gefiltert.length === 0 && <li className="px-2.5 py-1.5 text-stone-500">Keine passende Qualität – eigene Eingabe wird übernommen.</li>}
          </ul>
          <div className="border-t px-2.5 py-1 text-[11px] text-stone-500" style={{ borderColor: 'var(--karte-rand)' }}>
            Andere Qualität? Einfach ins Feld schreiben.
          </div>
        </div>
      )}
    </div>
  )
}
