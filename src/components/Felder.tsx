import { useEffect, useState } from 'react'

/** Zahlenfeld, das Zwischenzustände wie «8.» erlaubt und Komma akzeptiert. */
export function ZahlFeld({
  wert,
  onWert,
  className = '',
  placeholder,
  title,
}: {
  wert: number | undefined
  onWert: (n: number | undefined) => void
  className?: string
  placeholder?: string
  title?: string
}) {
  const [text, setText] = useState(wert === undefined ? '' : String(wert))
  useEffect(() => {
    const aktuell = text.trim() === '' ? undefined : Number(text.replace(',', '.'))
    if (aktuell !== wert) setText(wert === undefined ? '' : String(wert))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wert])
  return (
    <input
      className={`feld text-right tabular-nums ${className}`}
      inputMode="decimal"
      value={text}
      placeholder={placeholder}
      title={title}
      onChange={(e) => {
        const t = e.target.value
        setText(t)
        if (t.trim() === '') return onWert(undefined)
        const n = Number(t.replace(',', '.').replace(/'/g, ''))
        if (Number.isFinite(n)) onWert(n)
      }}
    />
  )
}

export function TextFeld({
  wert,
  onWert,
  className = '',
  placeholder,
  list,
  title,
}: {
  wert: string
  onWert: (s: string) => void
  className?: string
  placeholder?: string
  list?: string
  title?: string
}) {
  return (
    <input
      className={`feld ${className}`}
      value={wert}
      placeholder={placeholder}
      list={list}
      title={title}
      onChange={(e) => onWert(e.target.value)}
    />
  )
}
