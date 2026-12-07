import { useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * Umschalter mit gleitender Markierung (wie ein Segment-Schalter auf dem Mac):
 * Die Markierung startet immer an ihrer aktuellen Position, auch wenn man mitten
 * in der Bewegung schon das nächste Segment wählt.
 */
export default function Segmente<K extends string>({
  werte,
  aktiv,
  onWahl,
  className = '',
  segmentKlasse = '',
}: {
  werte: readonly (readonly [K, ReactNode])[]
  aktiv: K
  onWahl: (k: K) => void
  className?: string
  segmentKlasse?: string
}) {
  const huelle = useRef<HTMLDivElement>(null)
  const daumen = useRef<HTMLSpanElement>(null)
  const ersteMessung = useRef(true)

  useLayoutEffect(() => {
    const h = huelle.current
    const d = daumen.current
    if (!h || !d) return
    const setzen = () => {
      const knopf = h.querySelector<HTMLElement>('[data-aktiv="true"]')
      if (!knopf) return
      d.style.width = `${knopf.offsetWidth}px`
      d.style.height = `${knopf.offsetHeight}px`
      d.style.transform = `translate(${knopf.offsetLeft}px, ${knopf.offsetTop}px)`
      if (ersteMessung.current) {
        // erste Position ohne Bewegung setzen, erst danach gleiten
        d.style.transition = 'none'
        d.getBoundingClientRect()
        d.style.transition = ''
        ersteMessung.current = false
      }
    }
    setzen()
    const ro = new ResizeObserver(setzen)
    ro.observe(h)
    return () => ro.disconnect()
  }, [aktiv])

  return (
    <div ref={huelle} className={`segmente ${className}`} data-gleitend="" role="tablist">
      <span ref={daumen} className="segment-daumen" aria-hidden />
      {werte.map(([k, t]) => (
        <button
          key={k}
          role="tab"
          aria-selected={k === aktiv}
          data-aktiv={k === aktiv}
          className={`segment ${segmentKlasse} ${k === aktiv ? 'segment-aktiv' : ''}`}
          onClick={() => onWahl(k)}
        >
          {t}
        </button>
      ))}
    </div>
  )
}
