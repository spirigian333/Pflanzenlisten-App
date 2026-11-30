import { useEffect, useState } from 'react'
import { bildTypName, bildUrl, waehleBild, type Pflanze } from '../lib/igarten'

/** Vorschaubild einer Position; Klick öffnet die Auswahl aller iGarten-Bilder dieser Pflanze. */
export default function BildWahl({
  pflanze,
  typ,
  eigene,
  onWahl,
}: {
  pflanze: Pflanze | undefined
  typ: string
  eigene: string | undefined
  onWahl: (datei: string | undefined) => void
}) {
  const [offen, setOffen] = useState(false)
  useEffect(() => {
    if (!offen) return
    const zu = (e: KeyboardEvent) => e.key === 'Escape' && setOffen(false)
    document.addEventListener('keydown', zu)
    return () => document.removeEventListener('keydown', zu)
  }, [offen])

  const bild = waehleBild(pflanze, typ, eigene)
  if (!pflanze?.bilder.length) return <div className="flex h-16 w-24 items-center justify-center rounded bg-stone-100 text-[10px] text-stone-400">kein Bild</div>

  return (
    <div className="relative">
      <button className="block" title={`${bild ? bildTypName(bild.typ) : ''} · Klicken, um ein anderes Bild zu wählen`} onClick={() => setOffen(!offen)}>
        {bild && <img src={bildUrl(bild)} alt={pflanze.vollname} loading="lazy" className="h-16 w-24 rounded object-cover" />}
        {eigene && <span className="absolute right-0.5 top-0.5 rounded bg-emerald-700 px-1 text-[9px] text-white">eigen</span>}
      </button>
      {offen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,.35)' }} onMouseDown={(e) => e.target === e.currentTarget && setOffen(false)}>
        <div className="w-full max-w-xl rounded border border-stone-300 bg-white p-3 shadow-lg">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold">
              Bild für <i>{pflanze.vollname}</i> ({pflanze.bilder.length})
            </span>
            {eigene && (
              <button
                className="text-emerald-800 underline"
                onClick={() => {
                  onWahl(undefined)
                  setOffen(false)
                }}
              >
                Zurück zum Bildtyp für alle
              </button>
            )}
          </div>
          <div className="grid max-h-[70vh] grid-cols-3 gap-1 overflow-y-auto">
            {pflanze.bilder.map((b) => (
              <button
                key={b.datei}
                className={`rounded border-2 p-0.5 text-left ${bild?.datei === b.datei ? 'border-emerald-700' : 'border-transparent hover:border-stone-300'}`}
                onClick={() => {
                  onWahl(b.datei)
                  setOffen(false)
                }}
              >
                <img src={bildUrl(b)} alt="" loading="lazy" className="aspect-[3/2] w-full rounded object-cover" />
                <div className="truncate text-[10px] text-stone-600">
                  {bildTypName(b.typ)}
                  {b.legende && ` · ${b.legende}`}
                </div>
              </button>
            ))}
          </div>
          <div className="mt-1 text-[10px] text-stone-500">Bilder: iGarten.ch · Esc oder Klick daneben schliesst</div>
        </div>
        </div>
      )}
    </div>
  )
}
