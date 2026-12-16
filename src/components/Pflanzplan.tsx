import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { bluetenFarbe } from '../lib/farben'
import type { Pflanze } from '../lib/igarten'
import { neueId, type Beet, type Plan, type PlanPflanze, type Position, type Projekt } from '../lib/model'
import {
  abstand,
  aufRaster,
  durchmesser,
  erzeugeDxf,
  flaeche,
  fuelleBeet,
  imPolygon,
  inRichtung,
  koordinatenCsv,
  LEERER_PLAN,
  ortho,
  reihe,
  schwerpunkt,
  umfang,
  zaehleProPosition,
  type DxfPosition,
  type Punkt,
} from '../lib/plan'
import { herunterladen } from '../lib/speicher'
import { DxfFehler, dxfDekodieren, EINHEITEN, fangIndex, geschlosseneFormen, leseDxf, MAX_DATEI_MB, MAX_PUNKTE, naechsterFangpunkt, zuUnterlage, type DxfGelesen } from '../lib/dxfimport'
import { ZahlFeld } from './Felder'

type Werkzeug = 'auswahl' | 'beet' | 'rechteck' | 'uebernehmen' | 'pflanze' | 'reihe' | 'flaeche' | 'messen' | 'kalibrieren'

const WERKZEUGE: { k: Werkzeug; t: string; taste: string; hilfe: string }[] = [
  { k: 'auswahl', t: 'Auswahl', taste: 'V', hilfe: 'Klicken wählt aus, Ziehen verschiebt. Ziehen auf leerer Fläche = Auswahlrechteck. Beet gewählt: Eckpunkte ziehen. Entf löscht.' },
  { k: 'beet', t: 'Beet (Polygon)', taste: 'B', hilfe: 'Eckpunkte klicken. Zahl tippen + Enter = Länge in m in Mausrichtung. Shift = 45°-Winkel. Enter, Doppelklick oder Klick auf den Startpunkt schliesst. Rücktaste entfernt den letzten Punkt.' },
  { k: 'rechteck', t: 'Beet (Rechteck)', taste: 'R', hilfe: 'Zwei Ecken klicken, oder erste Ecke klicken und «4x3» + Enter tippen.' },
  { k: 'uebernehmen', t: 'Beet aus DXF', taste: 'U', hilfe: 'In eine geschlossene Form der DXF-Unterlage klicken (z. B. Polylinie oder Kreis): wird als Beet übernommen.' },
  { k: 'pflanze', t: 'Pflanze setzen', taste: 'P', hilfe: 'Pflanze links wählen und klicken. Kreis = Pflanzabstand bzw. Kronendurchmesser.' },
  { k: 'reihe', t: 'Reihe', taste: 'L', hilfe: 'Anfang und Ende klicken: Pflanzen im Abstand des Durchmessers. Länge tippen + Enter geht auch.' },
  { k: 'flaeche', t: 'Beet füllen', taste: 'F', hilfe: 'In ein Beet klicken: füllt es im Dreiecksverband mit der gewählten Pflanze und spart bestehende Pflanzen aus.' },
  { k: 'messen', t: 'Messen', taste: 'M', hilfe: 'Zwei Punkte klicken: Abstand wird angezeigt.' },
  { k: 'kalibrieren', t: 'Unterlage einpassen', taste: 'K', hilfe: 'Zwei Punkte auf der Planunterlage klicken, dann die echte Länge in m eingeben.' },
]

interface Ansicht {
  s: number // Pixel pro Meter
  ox: number
  oy: number
}

type Auswahl = { pflanzen: Set<string>; beet?: string }

export default function Pflanzplan({ projekt, pflanzen, onProjekt }: { projekt: Projekt; pflanzen: Map<number, Pflanze>; onProjekt: (f: (p: Projekt) => Projekt) => void }) {
  const plan = projekt.plan ?? LEERER_PLAN
  const [werkzeug, setWerkzeug] = useState<Werkzeug>('beet')
  const [ansicht, setAnsicht] = useState<Ansicht>({ s: 40, ox: 60, oy: 500 })
  const [maus, setMaus] = useState<Punkt>()
  const [punkte, setPunkte] = useState<Punkt[]>([]) // laufende Eingabe
  const [eingabe, setEingabe] = useState('')
  const [shift, setShift] = useState(false)
  const [aktivPos, setAktivPos] = useState<string | undefined>(projekt.positionen[0]?.id)
  const [auswahl, setAuswahl] = useState<Auswahl>({ pflanzen: new Set() })
  const [messung, setMessung] = useState<[Punkt, Punkt]>()
  const [meldung, setMeldung] = useState('')
  const [kalib, setKalib] = useState<{ a: Punkt; b: Punkt; laenge: string }>()
  const [dxfImport, setDxfImport] = useState<{ name: string; d: DxfGelesen; ebenen: Set<string>; faktor: number }>()
  const [dxfOffen, setDxfOffen] = useState(false)
  const svg = useRef<SVGSVGElement>(null)
  const huelle = useRef<HTMLDivElement>(null)
  const [groesse, setGroesse] = useState({ w: 800, h: 560 })
  const verlauf = useRef<{ zurueck: Plan[]; vor: Plan[] }>({ zurueck: [], vor: [] })
  const ziehen = useRef<
    | { art: 'pan'; x: number; y: number; ox: number; oy: number }
    | { art: 'verschieben'; start: Punkt; plan: Plan }
    | { art: 'ecke'; beet: string; i: number; plan: Plan }
    | { art: 'rahmen'; start: Punkt }
    | undefined
  >(undefined)
  const [rahmen, setRahmen] = useState<[Punkt, Punkt]>()
  const leertaste = useRef(false)

  const posMap = useMemo(() => new Map(projekt.positionen.map((p) => [p.id, p])), [projekt.positionen])
  const dVon = useCallback((pos: Position) => durchmesser(plan, pos, pflanzen.get(pos.plantId)), [plan, pflanzen])
  const anzahl = useMemo(() => zaehleProPosition(plan), [plan])
  const unterlage = plan.unterlageDxf
  const dxfFang = useMemo(() => (unterlage ? fangIndex(unterlage) : undefined), [unterlage])
  const dxfPfade = useMemo(() => {
    if (!unterlage) return []
    const d: string[][] = unterlage.ebenen.map(() => [])
    for (const l of unterlage.linien) {
      let s = `M${l.p[0]} ${l.p[1]}`
      for (let i = 2; i < l.p.length; i += 2) s += `L${l.p[i]} ${l.p[i + 1]}`
      d[l.e]?.push(l.z ? s + 'Z' : s)
    }
    return d.map((x) => x.join(''))
  }, [unterlage])
  const dxfRahmen = useMemo(() => {
    if (!unterlage) return undefined
    let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const l of unterlage.linien) {
      if (!unterlage.ebenen[l.e]?.sichtbar) continue
      for (let i = 0; i < l.p.length; i += 2) {
        a = Math.min(a, l.p[i])
        c = Math.max(c, l.p[i])
        b = Math.min(b, l.p[i + 1])
        d = Math.max(d, l.p[i + 1])
      }
    }
    return Number.isFinite(a) ? ([[a, b], [c, d]] as Punkt[]) : undefined
  }, [unterlage])

  // Plan ändern (mit Rückgängig)
  const aendere = useCallback(
    (f: (p: Plan) => Plan, merken = true) => {
      onProjekt((pr) => {
        const alt = pr.plan ?? LEERER_PLAN
        const neu = f(alt)
        if (neu === alt) return pr
        if (merken) {
          verlauf.current.zurueck.push(alt)
          if (verlauf.current.zurueck.length > 100) verlauf.current.zurueck.shift()
          verlauf.current.vor = []
        }
        return { ...pr, plan: neu }
      })
    },
    [onProjekt],
  )
  const rueckgaengig = () => {
    const z = verlauf.current.zurueck.pop()
    if (!z) return
    onProjekt((pr) => {
      verlauf.current.vor.push(pr.plan ?? LEERER_PLAN)
      return { ...pr, plan: z }
    })
  }
  const wiederholen = () => {
    const v = verlauf.current.vor.pop()
    if (!v) return
    onProjekt((pr) => {
      verlauf.current.zurueck.push(pr.plan ?? LEERER_PLAN)
      return { ...pr, plan: v }
    })
  }

  // Grösse der Zeichenfläche
  useEffect(() => {
    const el = huelle.current
    if (!el) return
    const ro = new ResizeObserver(() => setGroesse({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Umrechnung Bildschirm ↔ Meter
  const zuWelt = useCallback((sx: number, sy: number): Punkt => [(sx - ansicht.ox) / ansicht.s, -(sy - ansicht.oy) / ansicht.s], [ansicht])
  const X = (x: number) => x * ansicht.s + ansicht.ox
  const Y = (y: number) => -y * ansicht.s + ansicht.oy

  function evPunkt(e: { clientX: number; clientY: number }): Punkt {
    const r = svg.current!.getBoundingClientRect()
    return zuWelt(e.clientX - r.left, e.clientY - r.top)
  }

  /** Fangen: Eckpunkte und Pflanzenmittelpunkte (8 px), sonst Raster; Shift = 45° zum letzten Punkt. */
  function fange(roh: Punkt, mitOrtho = true): Punkt {
    const tol = 8 / ansicht.s
    for (const b of plan.beete) for (const q of b.punkte) if (abstand(q, roh) < tol) return q
    for (const q of punkte) if (abstand(q, roh) < tol) return q
    const dq = dxfFang && naechsterFangpunkt(dxfFang, roh[0], roh[1], tol)
    if (dq) return dq
    let p: Punkt = [aufRaster(roh[0], plan.raster), aufRaster(roh[1], plan.raster)]
    const letzter = punkte.at(-1) ?? (werkzeug === 'messen' && messung && !messung[1] ? messung[0] : undefined)
    if (mitOrtho && shift && letzter) p = ortho(letzter, roh)
    return p
  }

  const aktiv = aktivPos ? posMap.get(aktivPos) : undefined

  function beetAbschliessen(pts: Punkt[]) {
    if (pts.length < 3) return
    const nr = plan.beete.length + 1
    aendere((p) => ({ ...p, beete: [...p.beete, { id: neueId(), name: `Beet ${nr}`, punkte: pts }] }))
    setPunkte([])
    setMeldung(`Beet ${nr}: ${flaeche(pts).toFixed(2)} m²`)
  }

  function rechteck(a: Punkt, b: Punkt) {
    const pts: Punkt[] = [a, [b[0], a[1]], b, [a[0], b[1]]]
    if (Math.abs(b[0] - a[0]) < 1e-6 || Math.abs(b[1] - a[1]) < 1e-6) return
    beetAbschliessen(pts)
  }

  function setzePflanzen(neu: PlanPflanze[]) {
    if (!neu.length) return
    aendere((p) => ({ ...p, pflanzen: [...p.pflanzen, ...neu] }))
  }

  function klick(pt: Punkt, e: React.MouseEvent) {
    const p = fange(pt)
    switch (werkzeug) {
      case 'beet':
        if (punkte.length >= 3 && abstand(p, punkte[0]) < 8 / ansicht.s) return beetAbschliessen(punkte)
        setPunkte([...punkte, p])
        break
      case 'rechteck':
        if (!punkte.length) setPunkte([p])
        else rechteck(punkte[0], p)
        break
      case 'uebernehmen': {
        if (!unterlage) return setMeldung('Zuerst unter «Planunterlage» ein DXF laden.')
        // kleinste geschlossene Form, die den Klickpunkt enthält
        const treffer = geschlosseneFormen(unterlage)
          .filter((f) => imPolygon(pt, f.punkte))
          .sort((a, b) => flaeche(a.punkte) - flaeche(b.punkte))[0]
        if (!treffer) return setMeldung('Hier ist keine geschlossene Form. Nur geschlossene Polylinien, Kreise usw. können übernommen werden.')
        beetAbschliessen(treffer.punkte)
        break
      }
      case 'pflanze':
        if (!aktiv) return setMeldung('Zuerst links eine Pflanze wählen.')
        setzePflanzen([{ id: neueId(), posId: aktiv.id, x: p[0], y: p[1] }])
        break
      case 'reihe':
        if (!aktiv) return setMeldung('Zuerst links eine Pflanze wählen.')
        if (!punkte.length) setPunkte([p])
        else {
          setzePflanzen(reihe(punkte[0], p, dVon(aktiv), aktiv.id, neueId))
          setPunkte([])
        }
        break
      case 'flaeche': {
        if (!aktiv) return setMeldung('Zuerst links eine Pflanze wählen.')
        const b = [...plan.beete].reverse().find((x) => imPolygon(pt, x.punkte))
        if (!b) return setMeldung('In ein Beet klicken.')
        const best = plan.pflanzen.map((q) => ({ x: q.x, y: q.y, d: posMap.get(q.posId) ? dVon(posMap.get(q.posId)!) : 0.4 }))
        const neu = fuelleBeet(b.punkte, dVon(aktiv), best, aktiv.id, neueId)
        setzePflanzen(neu)
        setMeldung(`${neu.length} × ${aktiv.kuerzel} in ${b.name} gesetzt.`)
        break
      }
      case 'messen':
      case 'kalibrieren':
        if (!punkte.length) setPunkte([p])
        else {
          const m: [Punkt, Punkt] = [punkte[0], p]
          setPunkte([])
          if (werkzeug === 'messen') setMessung(m)
          else kalibrieren(m)
        }
        break
      case 'auswahl': {
        const tref = trefferPflanze(pt)
        if (tref) {
          const s = new Set(e.shiftKey ? auswahl.pflanzen : [])
          if (s.has(tref.id) && e.shiftKey) s.delete(tref.id)
          else s.add(tref.id)
          setAuswahl({ pflanzen: s })
          return
        }
        const b = [...plan.beete].reverse().find((x) => imPolygon(pt, x.punkte))
        setAuswahl({ pflanzen: new Set(), beet: b?.id })
        break
      }
    }
  }

  function kalibrieren([a, b]: [Punkt, Punkt]) {
    if (!plan.hintergrund) return setMeldung('Zuerst eine Planunterlage laden.')
    setKalib({ a, b, laenge: '' })
  }

  function kalibrierenAnwenden() {
    if (!kalib) return
    const h = plan.hintergrund
    const { a, b } = kalib
    const ist = abstand(a, b)
    const soll = Number(kalib.laenge.replace(',', '.'))
    setKalib(undefined)
    if (!h || !soll || !Number.isFinite(soll) || ist === 0) return
    const f = soll / ist
    // um Punkt a skalieren
    aendere((p) => ({ ...p, hintergrund: { ...h, x: a[0] + (h.x - a[0]) * f, y: a[1] + (h.y - a[1]) * f, breite: h.breite * f } }))
    setMeldung(`Unterlage eingepasst (Faktor ${f.toFixed(3)}).`)
  }

  function trefferPflanze(pt: Punkt): PlanPflanze | undefined {
    for (let i = plan.pflanzen.length - 1; i >= 0; i--) {
      const q = plan.pflanzen[i]
      const pos = posMap.get(q.posId)
      const r = pos ? dVon(pos) / 2 : 0.2
      if (Math.hypot(q.x - pt[0], q.y - pt[1]) <= Math.max(r, 5 / ansicht.s)) return q
    }
  }

  // Tastatur
  useEffect(() => {
    const unten = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShift(true)
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return
      if (e.key === ' ') {
        leertaste.current = true
        e.preventDefault()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        return e.shiftKey ? wiederholen() : rueckgaengig()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        return wiederholen()
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (/^[0-9.,x]$/i.test(e.key) && (punkte.length || werkzeug === 'rechteck')) {
        setEingabe((s) => s + e.key.replace(',', '.'))
        e.preventDefault()
        return
      }
      if (e.key === 'Backspace') {
        if (eingabe) setEingabe((s) => s.slice(0, -1))
        else if (punkte.length) setPunkte((p) => p.slice(0, -1))
        e.preventDefault()
        return
      }
      if (e.key === 'Escape') {
        setPunkte([])
        setEingabe('')
        setMessung(undefined)
        setAuswahl({ pflanzen: new Set() })
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        return enter()
      }
      if (e.key === 'Delete' || e.key === 'Entf') {
        if (auswahl.pflanzen.size) {
          aendere((p) => ({ ...p, pflanzen: p.pflanzen.filter((q) => !auswahl.pflanzen.has(q.id)) }))
          setAuswahl({ pflanzen: new Set() })
        } else if (auswahl.beet) {
          aendere((p) => ({ ...p, beete: p.beete.filter((b) => b.id !== auswahl.beet) }))
          setAuswahl({ pflanzen: new Set() })
        }
        return
      }
      const w = WERKZEUGE.find((x) => x.taste.toLowerCase() === e.key.toLowerCase())
      if (w) {
        setWerkzeug(w.k)
        setPunkte([])
        setEingabe('')
      }
    }
    const oben = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShift(false)
      if (e.key === ' ') leertaste.current = false
    }
    window.addEventListener('keydown', unten)
    window.addEventListener('keyup', oben)
    return () => {
      window.removeEventListener('keydown', unten)
      window.removeEventListener('keyup', oben)
    }
  })

  function enter() {
    const n = eingabe.trim()
    setEingabe('')
    const letzter = punkte.at(-1)
    if (werkzeug === 'rechteck' && letzter && /^\d+(\.\d+)?x\d+(\.\d+)?$/i.test(n)) {
      const [b, h] = n.toLowerCase().split('x').map(Number)
      const sx = maus && maus[0] < letzter[0] ? -1 : 1
      const sy = maus && maus[1] < letzter[1] ? -1 : 1
      return rechteck(letzter, [letzter[0] + sx * b, letzter[1] + sy * h])
    }
    const l = Number(n)
    if (n && letzter && maus && l > 0) {
      const ziel = shift ? ortho(letzter, maus) : maus
      const p = inRichtung(letzter, ziel, l)
      const gerundet: Punkt = [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]
      if (werkzeug === 'beet') setPunkte([...punkte, gerundet])
      else if (werkzeug === 'reihe' && aktiv) {
        setzePflanzen(reihe(letzter, gerundet, dVon(aktiv), aktiv.id, neueId))
        setPunkte([])
      } else if (werkzeug === 'messen') {
        setMessung([letzter, gerundet])
        setPunkte([])
      }
      return
    }
    if (werkzeug === 'beet' && punkte.length >= 3) beetAbschliessen(punkte)
  }

  // Maus
  function mausRunter(e: React.MouseEvent) {
    const pt = evPunkt(e)
    if (e.button === 1 || e.button === 2 || leertaste.current) {
      e.preventDefault()
      ziehen.current = { art: 'pan', x: e.clientX, y: e.clientY, ox: ansicht.ox, oy: ansicht.oy }
      return
    }
    if (werkzeug !== 'auswahl') return
    // Eckpunkt des gewählten Beets?
    const b = plan.beete.find((x) => x.id === auswahl.beet)
    if (b) {
      const i = b.punkte.findIndex((q) => abstand(q, pt) < 8 / ansicht.s)
      if (i >= 0) {
        ziehen.current = { art: 'ecke', beet: b.id, i, plan }
        return
      }
    }
    const tref = trefferPflanze(pt)
    if (tref && (auswahl.pflanzen.has(tref.id) || !e.shiftKey)) {
      if (!auswahl.pflanzen.has(tref.id)) setAuswahl({ pflanzen: new Set([tref.id]) })
      ziehen.current = { art: 'verschieben', start: pt, plan }
      return
    }
    if (b && imPolygon(pt, b.punkte)) {
      ziehen.current = { art: 'verschieben', start: pt, plan }
      return
    }
    ziehen.current = { art: 'rahmen', start: pt }
  }

  function mausBewegt(e: React.MouseEvent) {
    const pt = evPunkt(e)
    setMaus(pt)
    const z = ziehen.current
    if (!z) return
    if (z.art === 'pan') {
      setAnsicht((a) => ({ ...a, ox: z.ox + e.clientX - z.x, oy: z.oy + e.clientY - z.y }))
    } else if (z.art === 'verschieben') {
      const dx = aufRaster(pt[0] - z.start[0], plan.raster)
      const dy = aufRaster(pt[1] - z.start[1], plan.raster)
      const sel = auswahl.pflanzen
      aendere(
        () => ({
          ...z.plan,
          pflanzen: z.plan.pflanzen.map((q) => (sel.has(q.id) ? { ...q, x: q.x + dx, y: q.y + dy } : q)),
          beete: z.plan.beete.map((b) => (b.id === auswahl.beet && sel.size === 0 ? { ...b, punkte: b.punkte.map(([x, y]) => [x + dx, y + dy] as Punkt) } : b)),
        }),
        false,
      )
    } else if (z.art === 'ecke') {
      const p = fange(pt, false)
      aendere(() => ({ ...z.plan, beete: z.plan.beete.map((b) => (b.id === z.beet ? { ...b, punkte: b.punkte.map((q, i) => (i === z.i ? p : q)) } : b)) }), false)
    } else if (z.art === 'rahmen') {
      setRahmen([z.start, pt])
    }
  }

  function mausHoch(e: React.MouseEvent) {
    const z = ziehen.current
    ziehen.current = undefined
    if (!z) return
    if (z.art === 'verschieben' || z.art === 'ecke') {
      if (projekt.plan !== z.plan) {
        verlauf.current.zurueck.push(z.plan)
        verlauf.current.vor = []
      }
      return
    }
    if (z.art === 'rahmen') {
      const ende = evPunkt(e)
      setRahmen(undefined)
      if (abstand(z.start, ende) * ansicht.s < 4) return klick(ende, e)
      const [x1, x2] = [Math.min(z.start[0], ende[0]), Math.max(z.start[0], ende[0])]
      const [y1, y2] = [Math.min(z.start[1], ende[1]), Math.max(z.start[1], ende[1])]
      const s = new Set(e.shiftKey ? auswahl.pflanzen : [])
      for (const q of plan.pflanzen) if (q.x >= x1 && q.x <= x2 && q.y >= y1 && q.y <= y2) s.add(q.id)
      setAuswahl({ pflanzen: s })
    }
  }

  function mausKlick(e: React.MouseEvent) {
    if (e.button !== 0 || leertaste.current || werkzeug === 'auswahl') return
    klick(evPunkt(e), e)
  }

  function rad(e: React.WheelEvent) {
    const r = svg.current!.getBoundingClientRect()
    const sx = e.clientX - r.left
    const sy = e.clientY - r.top
    const f = Math.exp(-e.deltaY * 0.0015)
    setAnsicht((a) => {
      const s = Math.min(2000, Math.max(2, a.s * f))
      const k = s / a.s
      return { s, ox: sx - (sx - a.ox) * k, oy: sy - (sy - a.oy) * k }
    })
  }

  // Rad ohne Seiten-Scrollen
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const h = (e: WheelEvent) => e.preventDefault()
    el.addEventListener('wheel', h, { passive: false })
    return () => el.removeEventListener('wheel', h)
  }, [])

  const [einpassenBald, setEinpassenBald] = useState(false)
  useEffect(() => {
    if (!einpassenBald) return
    setEinpassenBald(false)
    einpassen()
  })
  function einpassen() {
    const pts: Punkt[] = [...plan.beete.flatMap((b) => b.punkte), ...plan.pflanzen.map((q) => [q.x, q.y] as Punkt)]
    if (plan.hintergrund) {
      const h = plan.hintergrund
      pts.push([h.x, h.y], [h.x + h.breite, h.y - h.breite * (h.hoeheVerhaeltnis ?? 0.7)])
    }
    if (dxfRahmen) pts.push(...dxfRahmen)
    if (!pts.length) return setAnsicht({ s: 40, ox: 60, oy: groesse.h - 60 })
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const s = Math.min(2000, Math.max(2, Math.min((groesse.w - 80) / Math.max(0.5, maxX - minX), (groesse.h - 80) / Math.max(0.5, maxY - minY))))
    setAnsicht({ s, ox: 40 - minX * s + (groesse.w - 80 - (maxX - minX) * s) / 2, oy: 40 + maxY * s + (groesse.h - 80 - (maxY - minY) * s) / 2 })
  }

  // Planunterlage laden
  const datei = useRef<HTMLInputElement>(null)
  function unterlageLaden(f: File) {
    const r = new FileReader()
    r.onload = () => {
      const url = String(r.result)
      const img = new Image()
      img.onload = () => {
        const breite = 20
        aendere((p) => ({ ...p, hintergrund: { bild: url, x: 0, y: breite * (img.height / img.width), breite, deckkraft: 0.5, hoeheVerhaeltnis: img.height / img.width } }))
        setWerkzeug('kalibrieren')
        setMeldung('Unterlage geladen (20 m breit angenommen). Jetzt zwei Punkte mit bekanntem Abstand klicken, um sie einzupassen.')
      }
      img.src = url
    }
    r.readAsDataURL(f)
  }

  // DXF als Unterlage laden
  const dxfDatei = useRef<HTMLInputElement>(null)
  async function dxfLaden(f: File) {
    setMeldung('')
    try {
      if (f.size > MAX_DATEI_MB * 1024 * 1024) throw new DxfFehler(`Das DXF ist ${(f.size / 1024 / 1024).toFixed(1)} MB gross (höchstens ${MAX_DATEI_MB} MB). Bitte im CAD reduzieren: nur die nötigen Ebenen exportieren, Schraffuren und Bilder weglassen.`)
      const d = leseDxf(dxfDekodieren(await f.arrayBuffer()))
      if (!d.linien.length && !d.texte.length) throw new DxfFehler('Im DXF wurden keine Linien oder Texte gefunden.')
      setDxfImport({ name: f.name, d, ebenen: new Set(d.ebenen.filter((e) => !e.aus).map((e) => e.name)), faktor: d.einheitVermutet })
    } catch (e) {
      setMeldung(e instanceof DxfFehler ? e.message : `DXF konnte nicht gelesen werden: ${(e as Error).message}`)
    }
  }

  function dxfUebernehmen() {
    if (!dxfImport) return
    try {
      const { unterlage: u, ursprung } = zuUnterlage(dxfImport.d, { faktor: dxfImport.faktor, ebenen: dxfImport.ebenen, ursprung: plan.beete.length || plan.pflanzen.length ? plan.ursprung : undefined, name: dxfImport.name })
      aendere((p) => ({ ...p, unterlageDxf: u, ursprung }))
      setDxfImport(undefined)
      setDxfOffen(true)
      setMeldung(
        `DXF geladen: ${u.linien.length} Linien, ${u.texte.length} Texte.` +
          (ursprung[0] || ursprung[1] ? ` Koordinaten um ${ursprung[0].toLocaleString('de-CH')} / ${ursprung[1].toLocaleString('de-CH')} m verschoben; der DXF-Export setzt sie wieder auf die Originallage.` : ''),
      )
      setEinpassenBald(true)
    } catch (e) {
      setMeldung(e instanceof DxfFehler ? e.message : String(e))
    }
  }

  function ebeneAlsBeete(e: number) {
    if (!unterlage) return
    const formen = geschlosseneFormen(unterlage, e)
    if (!formen.length) return setMeldung(`Auf der Ebene «${unterlage.ebenen[e].name}» gibt es keine geschlossenen Formen.`)
    const schon = new Set(plan.beete.map((b) => b.punkte.map((q) => q.join(',')).join(';')))
    const neu = formen.filter((f) => !schon.has(f.punkte.map((q) => q.join(',')).join(';')))
    aendere((p) => ({ ...p, beete: [...p.beete, ...neu.map((f, i) => ({ id: neueId(), name: `Beet ${p.beete.length + i + 1}`, punkte: f.punkte }))] }))
    setMeldung(`${neu.length} Beete von der Ebene «${unterlage.ebenen[e].name}» übernommen.`)
  }

  // Exporte
  const dxfPositionen: DxfPosition[] = projekt.positionen.map((pos) => ({ posId: pos.id, kuerzel: pos.kuerzel, name: pflanzen.get(pos.plantId)?.vollname ?? '', d: dVon(pos) }))
  const dateiName = projekt.name.replace(/[^\p{L}\p{N}]+/gu, '_') || 'Pflanzplan'

  function svgExport() {
    const el = svg.current
    if (!el) return
    const kopie = el.cloneNode(true) as SVGSVGElement
    kopie.querySelectorAll('[data-hilfe]').forEach((n) => n.remove())
    kopie.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    herunterladen(new XMLSerializer().serializeToString(kopie), `Pflanzplan_${dateiName}.svg`, 'image/svg+xml')
  }

  function stueckzahlenUebernehmen() {
    onProjekt((p) => ({
      ...p,
      positionen: p.positionen.map((pos) => {
        const n = anzahl.get(pos.id)
        return n ? { ...pos, mengenmodus: 'stueck', stueckDirekt: n } : pos
      }),
    }))
    setMeldung('Stückzahlen aus dem Plan in die Liste übernommen (Modus «Stück»).')
  }

  // ---------- Darstellung ----------
  const rasterLinien = useMemo(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; stark: boolean }[] = []
    let schritt = 0.1
    while (schritt * ansicht.s < 12) schritt *= schritt === 0.1 || schritt === 1 || schritt === 10 ? 5 : 2
    const [x0, y1] = zuWelt(0, 0)
    const [x1, y0] = zuWelt(groesse.w, groesse.h)
    const stark = schritt * 5
    if ((x1 - x0) / schritt > 400) return out
    for (let x = Math.floor(x0 / schritt) * schritt; x <= x1; x += schritt) out.push({ x1: X(x), y1: 0, x2: X(x), y2: groesse.h, stark: Math.abs(x / stark - Math.round(x / stark)) < 1e-6 })
    for (let y = Math.floor(y0 / schritt) * schritt; y <= y1; y += schritt) out.push({ x1: 0, y1: Y(y), x2: groesse.w, y2: Y(y), stark: Math.abs(y / stark - Math.round(y / stark)) < 1e-6 })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ansicht, groesse])

  const fang = maus ? fange(maus) : undefined
  const vorschau: Punkt[] = fang && punkte.length ? [...punkte, fang] : punkte
  const hilfe = WERKZEUGE.find((w) => w.k === werkzeug)!.hilfe
  const massstab = (() => {
    const ziel = 120 / ansicht.s
    const stufen = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500]
    return stufen.find((s) => s >= ziel) ?? 500
  })()
  const gewaehltesBeet = plan.beete.find((b) => b.id === auswahl.beet)

  return (
    <section className="grid grid-cols-1 gap-3 lg:grid-cols-[250px_1fr]">
      {/* Werkzeuge und Pflanzen */}
      <div className="space-y-3 text-xs">
        <div className="karte p-2">
          <div className="mb-1 font-semibold">Werkzeuge</div>
          <div className="grid grid-cols-2 gap-1">
            {WERKZEUGE.map((w) => (
              <button
                key={w.k}
                title={w.hilfe}
                onClick={() => {
                  setWerkzeug(w.k)
                  setPunkte([])
                  setEingabe('')
                }}
                className={`rounded border px-1.5 py-1 text-left ${werkzeug === w.k ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-stone-300 hover:bg-stone-100'}`}
              >
                {w.t} <span className="opacity-60">{w.taste}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <button className="knopf px-2 py-0.5 text-xs" onClick={rueckgaengig} title="Strg+Z">
              ↶ Zurück
            </button>
            <button className="knopf px-2 py-0.5 text-xs" onClick={wiederholen} title="Strg+Y">
              ↷ Vor
            </button>
            <button className="knopf px-2 py-0.5 text-xs" onClick={einpassen}>
              Alles zeigen
            </button>
          </div>
          <label className="mt-2 flex items-center gap-1">
            Fangraster
            <select className="feld py-0.5 text-xs" value={plan.raster} onChange={(e) => aendere((p) => ({ ...p, raster: Number(e.target.value) }), false)}>
              {[0, 0.01, 0.05, 0.1, 0.25, 0.5, 1].map((r) => (
                <option key={r} value={r}>
                  {r ? `${r * 100} cm` : 'aus'}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="karte p-2">
          <div className="mb-1 font-semibold">Pflanzen ({plan.pflanzen.length} gesetzt)</div>
          {projekt.positionen.length === 0 && <p className="text-stone-500">Die Liste ist leer.</p>}
          <ul className="max-h-72 space-y-0.5 overflow-y-auto">
            {projekt.positionen.map((pos) => {
              const p = pflanzen.get(pos.plantId)
              const f = p ? bluetenFarbe(p.bluetenfarben, pos.farbe) : undefined
              return (
                <li key={pos.id}>
                  <div
                    className={`flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 ${aktivPos === pos.id ? 'bg-emerald-50 ring-1 ring-emerald-700' : 'hover:bg-stone-50'}`}
                    onClick={() => {
                      setAktivPos(pos.id)
                      if (!['pflanze', 'reihe', 'flaeche'].includes(werkzeug)) setWerkzeug('pflanze')
                    }}
                  >
                    <span className="inline-block h-3 w-3 shrink-0 rounded-full border border-stone-500" style={{ background: f ? `#${f.hex}` : '#ddd' }} />
                    <span className="w-12 shrink-0 font-mono">{pos.kuerzel}</span>
                    <span className="min-w-0 flex-1 truncate italic">{p?.botanisch}</span>
                    <span className="tabular-nums text-stone-500">{anzahl.get(pos.id) ?? 0}</span>
                  </div>
                  {aktivPos === pos.id && (
                    <label className="ml-5 flex items-center gap-1 text-stone-600">
                      Ø
                      <ZahlFeld className="w-14 py-0" wert={dVon(pos)} onWert={(n) => aendere((pl) => ({ ...pl, durchmesser: { ...pl.durchmesser, [pos.id]: n && n > 0 ? n : 0 } }), false)} />m
                      <span className="text-stone-400">{p?.pflanzabstandCm ? `(Abstand ${p.pflanzabstandCm} cm)` : ''}</span>
                    </label>
                  )}
                </li>
              )
            })}
          </ul>
          <button className="knopf mt-2 w-full justify-center py-0.5 text-xs" disabled={!plan.pflanzen.length} onClick={stueckzahlenUebernehmen}>
            Stückzahlen in die Liste übernehmen
          </button>
        </div>

        <div className="karte p-2">
          <div className="mb-1 font-semibold">Beete</div>
          {plan.beete.length === 0 && <p className="text-stone-500">Noch kein Beet. Werkzeug «Beet» wählen und Eckpunkte klicken.</p>}
          {plan.beete.map((b) => (
            <BeetZeile
              key={b.id}
              beet={b}
              gewaehlt={auswahl.beet === b.id}
              onWahl={() => setAuswahl({ pflanzen: new Set(), beet: b.id })}
              onName={(name) => aendere((p) => ({ ...p, beete: p.beete.map((x) => (x.id === b.id ? { ...x, name } : x)) }), false)}
              onLoeschen={() => aendere((p) => ({ ...p, beete: p.beete.filter((x) => x.id !== b.id) }))}
            />
          ))}
        </div>

        <div className="karte p-2">
          <div className="mb-1 font-semibold">Planunterlage</div>
          <input ref={datei} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && unterlageLaden(e.target.files[0])} />
          <input
            ref={dxfDatei}
            type="file"
            accept=".dxf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) dxfLaden(f)
            }}
          />
          <div className="flex flex-wrap gap-1">
            <button className="knopf px-2 py-0.5 text-xs" onClick={() => datei.current?.click()}>
              Bild laden
            </button>
            <button className="knopf px-2 py-0.5 text-xs" onClick={() => dxfDatei.current?.click()} title={`ASCII-DXF bis ${MAX_DATEI_MB} MB`}>
              DXF laden
            </button>
            {plan.hintergrund && (
              <button className="knopf px-2 py-0.5 text-xs" onClick={() => aendere((p) => ({ ...p, hintergrund: undefined }))}>
                Bild entfernen
              </button>
            )}
          </div>
          {unterlage && (
            <div className="mt-2 rounded border border-stone-200 p-1.5">
              <div className="flex items-center gap-1">
                <button className="min-w-0 flex-1 truncate text-left font-medium" onClick={() => setDxfOffen(!dxfOffen)} title={unterlage.name}>
                  {dxfOffen ? '▾' : '▸'} DXF: {unterlage.name}
                </button>
                <button
                  className="px-1 text-stone-400 hover:text-red-700"
                  title="DXF-Unterlage entfernen (Beete und Pflanzen bleiben)"
                  onClick={() => aendere((p) => ({ ...p, unterlageDxf: undefined, ursprung: p.beete.length || p.pflanzen.length ? p.ursprung : undefined }))}
                >
                  ✕
                </button>
              </div>
              {dxfOffen && (
                <>
                  <ul className="mt-1 max-h-48 space-y-0.5 overflow-y-auto">
                    {unterlage.ebenen.map((eb, i) => (
                      <li key={eb.name} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={eb.sichtbar}
                          onChange={() => aendere((p) => ({ ...p, unterlageDxf: { ...p.unterlageDxf!, ebenen: p.unterlageDxf!.ebenen.map((x, j) => (j === i ? { ...x, sichtbar: !x.sichtbar } : x)) } }), false)}
                        />
                        <span className="inline-block h-0.5 w-3 shrink-0" style={{ background: eb.farbe }} />
                        <span className="min-w-0 flex-1 truncate" title={eb.name}>
                          {eb.name}
                        </span>
                        <button className="shrink-0 text-emerald-800 hover:underline" title="Alle geschlossenen Formen dieser Ebene als Beete übernehmen" onClick={() => ebeneAlsBeete(i)}>
                          → Beete
                        </button>
                      </li>
                    ))}
                  </ul>
                  <label className="mt-1 flex items-center gap-1">
                    Deckkraft
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={unterlage.deckkraft}
                      onChange={(e) => aendere((p) => ({ ...p, unterlageDxf: { ...p.unterlageDxf!, deckkraft: Number(e.target.value) } }), false)}
                    />
                  </label>
                </>
              )}
            </div>
          )}
          {plan.hintergrund && (
            <label className="mt-1 flex items-center gap-1">
              Deckkraft
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={plan.hintergrund.deckkraft}
                onChange={(e) => aendere((p) => ({ ...p, hintergrund: { ...p.hintergrund!, deckkraft: Number(e.target.value) } }), false)}
              />
            </label>
          )}
          <p className="mt-1 text-stone-500">
            Bild: Ausschnitt als PNG/JPG, dann mit «Unterlage einpassen» skalieren. DXF: massstäblich, Eckpunkte werden gefangen, geschlossene Formen mit «Beet aus DXF» (U) übernehmen.
          </p>
        </div>

        <div className="karte p-2">
          <div className="mb-1 font-semibold">Export</div>
          <div className="flex flex-wrap gap-1">
            <button className="knopf-primaer px-2 py-1 text-xs" onClick={() => herunterladen(erzeugeDxf(plan, dxfPositionen), `Pflanzplan_${dateiName}.dxf`, 'application/dxf')}>
              DXF (Vectorworks)
            </button>
            <button className="knopf px-2 py-1 text-xs" onClick={() => herunterladen(koordinatenCsv(plan, dxfPositionen), `Pflanzplan_${dateiName}_Koordinaten.csv`, 'text/csv;charset=utf-8')}>
              Koordinaten (CSV)
            </button>
            <button className="knopf px-2 py-1 text-xs" onClick={svgExport}>
              Bild (SVG)
            </button>
          </div>
          <p className="mt-1 text-stone-500">DXF in Meter. In Vectorworks: Datei › Import › DXF/DWG, Einheit «Meter». Jede Pflanze liegt auf einer eigenen Ebene «Pfl_Kürzel».</p>
        </div>
      </div>

      {/* Zeichenfläche */}
      <div className="flex min-w-0 flex-col">
        <div ref={huelle} className="relative h-[calc(100vh-15rem)] min-h-[420px] overflow-hidden rounded border border-stone-300 bg-white">
          <svg
            ref={svg}
            width={groesse.w}
            height={groesse.h}
            className={`block touch-none select-none ${werkzeug === 'auswahl' ? 'cursor-default' : 'cursor-crosshair'}`}
            onPointerDown={(e) => {
              // Zeiger festhalten: Ziehen läuft weiter, auch wenn man über den Rand hinaus fährt
              e.currentTarget.setPointerCapture(e.pointerId)
              mausRunter(e)
            }}
            onPointerMove={mausBewegt}
            onPointerUp={mausHoch}
            onPointerCancel={mausHoch}
            onMouseDown={(e) => e.button === 1 && e.preventDefault()}
            onMouseLeave={() => setMaus(undefined)}
            onClick={mausKlick}
            onDoubleClick={() => werkzeug === 'beet' && beetAbschliessen(punkte.slice(0, -1).length >= 3 ? punkte.slice(0, -1) : punkte)}
            onWheel={rad}
            onContextMenu={(e) => e.preventDefault()}
            fontFamily="Arial, sans-serif"
          >
            <rect width={groesse.w} height={groesse.h} fill="var(--color-white)" />
            {plan.hintergrund && (
              <image
                href={plan.hintergrund.bild}
                x={X(plan.hintergrund.x)}
                y={Y(plan.hintergrund.y)}
                width={plan.hintergrund.breite * ansicht.s}
                opacity={plan.hintergrund.deckkraft}
                preserveAspectRatio="xMinYMin"
              />
            )}
            {unterlage && (
              <g className="dxf-unterlage" transform={`matrix(${ansicht.s} 0 0 ${-ansicht.s} ${ansicht.ox} ${ansicht.oy})`} opacity={unterlage.deckkraft} pointerEvents="none">
                {unterlage.ebenen.map((eb, i) =>
                  eb.sichtbar && dxfPfade[i] ? <path key={i} d={dxfPfade[i]} fill="none" stroke={eb.farbe} strokeWidth={0.8} vectorEffect="non-scaling-stroke" strokeLinejoin="round" /> : null,
                )}
                {unterlage.texte.map((t, i) =>
                  unterlage.ebenen[t.e]?.sichtbar && t.h * ansicht.s >= 4 ? (
                    <text
                      key={i}
                      transform={`translate(${t.x} ${t.y}) rotate(${t.r}) scale(1 -1)`}
                      fontSize={t.h}
                      fill={unterlage.ebenen[t.e].farbe}
                      textAnchor={(['start', 'middle', 'end'] as const)[t.ah] ?? 'start'}
                      dominantBaseline={(['alphabetic', 'text-after-edge', 'central', 'text-before-edge'] as const)[t.av] ?? 'alphabetic'}
                    >
                      {t.t}
                    </text>
                  ) : null,
                )}
              </g>
            )}
            <g data-hilfe>
              {rasterLinien.map((l, i) => (
                <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="var(--color-stone-300)" strokeWidth={l.stark ? 0.8 : 0.3} />
              ))}
              <line x1={X(0)} y1={0} x2={X(0)} y2={groesse.h} stroke="var(--color-stone-400)" strokeWidth={1} />
              <line x1={0} y1={Y(0)} x2={groesse.w} y2={Y(0)} stroke="var(--color-stone-400)" strokeWidth={1} />
            </g>

            {plan.beete.map((b) => {
              const g = b.id === auswahl.beet
              return (
                <g key={b.id}>
                  <polygon points={b.punkte.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')} fill="#9bc47f" fillOpacity={0.18} stroke={g ? '#047857' : '#3f6212'} strokeWidth={g ? 2.5 : 1.5} />
                  {g &&
                    b.punkte.map((p, i) => {
                      const q = b.punkte[(i + 1) % b.punkte.length]
                      return (
                        <g key={i} data-hilfe>
                          <rect x={X(p[0]) - 4} y={Y(p[1]) - 4} width={8} height={8} fill="white" stroke="#047857" strokeWidth={1.5} />
                          <text x={(X(p[0]) + X(q[0])) / 2} y={(Y(p[1]) + Y(q[1])) / 2 - 4} textAnchor="middle" fontSize={11} fill="#047857">
                            {abstand(p, q).toFixed(2)}
                          </text>
                        </g>
                      )
                    })}
                </g>
              )
            })}

            {plan.pflanzen.map((q) => {
              const pos = posMap.get(q.posId)
              if (!pos) return null
              const p = pflanzen.get(pos.plantId)
              const f = p ? bluetenFarbe(p.bluetenfarben, pos.farbe) : undefined
              const r = (dVon(pos) / 2) * ansicht.s
              const g = auswahl.pflanzen.has(q.id)
              const schrift = Math.min(14, r * 0.7)
              return (
                <g key={q.id}>
                  <circle cx={X(q.x)} cy={Y(q.y)} r={r} fill={f ? `#${f.hex}` : '#ccc'} fillOpacity={0.55} stroke={g ? '#dc2626' : '#44403c'} strokeWidth={g ? 2 : 0.8} />
                  {schrift >= 5 && (
                    <text x={X(q.x)} y={Y(q.y)} textAnchor="middle" dominantBaseline="central" fontSize={schrift} fill="#1c1917">
                      {pos.kuerzel}
                    </text>
                  )}
                  {schrift < 5 && <circle cx={X(q.x)} cy={Y(q.y)} r={1} fill="#1c1917" />}
                </g>
              )
            })}

            {/* Beschriftung der Beete über den Pflanzen */}
            {plan.beete.map((b) => {
              const [cx, cy] = schwerpunkt(b.punkte)
              return (
                <g key={b.id} style={{ paintOrder: 'stroke' }} stroke="white" strokeWidth={3} strokeLinejoin="round">
                  <text x={X(cx)} y={Y(cy)} textAnchor="middle" fontSize={12} fill="#3f6212" fontWeight="bold">
                    {b.name}
                  </text>
                  <text x={X(cx)} y={Y(cy) + 14} textAnchor="middle" fontSize={11} fill="#3f6212">
                    {flaeche(b.punkte).toFixed(2)} m²
                  </text>
                </g>
              )
            })}

            {/* laufende Eingabe */}
            <g data-hilfe>
              {vorschau.length > 1 && werkzeug !== 'rechteck' && (
                <polyline points={vorschau.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')} fill="none" stroke="#2563eb" strokeWidth={1.5} strokeDasharray="5 3" />
              )}
              {werkzeug === 'rechteck' && punkte.length === 1 && fang && (
                <rect
                  x={Math.min(X(punkte[0][0]), X(fang[0]))}
                  y={Math.min(Y(punkte[0][1]), Y(fang[1]))}
                  width={Math.abs(X(fang[0]) - X(punkte[0][0]))}
                  height={Math.abs(Y(fang[1]) - Y(punkte[0][1]))}
                  fill="none"
                  stroke="#2563eb"
                  strokeDasharray="5 3"
                />
              )}
              {werkzeug === 'reihe' && punkte.length === 1 && fang && aktiv && (
                <>
                  {reihe(punkte[0], fang, dVon(aktiv), '', () => '').map((q, i) => (
                    <circle key={i} cx={X(q.x)} cy={Y(q.y)} r={(dVon(aktiv) / 2) * ansicht.s} fill="none" stroke="#2563eb" strokeDasharray="3 2" />
                  ))}
                </>
              )}
              {werkzeug === 'pflanze' && fang && aktiv && <circle cx={X(fang[0])} cy={Y(fang[1])} r={(dVon(aktiv) / 2) * ansicht.s} fill="none" stroke="#2563eb" strokeDasharray="3 2" />}
              {punkte.map(([x, y], i) => (
                <circle key={i} cx={X(x)} cy={Y(y)} r={i === 0 && werkzeug === 'beet' && punkte.length >= 3 ? 6 : 3} fill={i === 0 ? '#2563eb' : 'white'} stroke="#2563eb" />
              ))}
              {fang && punkte.length > 0 && (
                <text x={X(fang[0]) + 10} y={Y(fang[1]) - 10} fontSize={12} fill="#2563eb">
                  {werkzeug === 'rechteck'
                    ? `${Math.abs(fang[0] - punkte[0][0]).toFixed(2)} × ${Math.abs(fang[1] - punkte[0][1]).toFixed(2)} m`
                    : `${abstand(punkte.at(-1)!, fang).toFixed(2)} m`}
                </text>
              )}
              {fang && werkzeug !== 'auswahl' && (
                <g>
                  <line x1={X(fang[0]) - 8} y1={Y(fang[1])} x2={X(fang[0]) + 8} y2={Y(fang[1])} stroke="#2563eb" />
                  <line x1={X(fang[0])} y1={Y(fang[1]) - 8} x2={X(fang[0])} y2={Y(fang[1]) + 8} stroke="#2563eb" />
                </g>
              )}
              {messung && (
                <g>
                  <line x1={X(messung[0][0])} y1={Y(messung[0][1])} x2={X(messung[1][0])} y2={Y(messung[1][1])} stroke="#dc2626" strokeWidth={1.5} />
                  <text x={(X(messung[0][0]) + X(messung[1][0])) / 2 + 6} y={(Y(messung[0][1]) + Y(messung[1][1])) / 2 - 6} fontSize={13} fill="#dc2626" fontWeight="bold">
                    {abstand(messung[0], messung[1]).toFixed(3)} m
                  </text>
                </g>
              )}
              {rahmen && (
                <rect
                  x={Math.min(X(rahmen[0][0]), X(rahmen[1][0]))}
                  y={Math.min(Y(rahmen[0][1]), Y(rahmen[1][1]))}
                  width={Math.abs(X(rahmen[1][0]) - X(rahmen[0][0]))}
                  height={Math.abs(Y(rahmen[1][1]) - Y(rahmen[0][1]))}
                  fill="#2563eb"
                  fillOpacity={0.08}
                  stroke="#2563eb"
                  strokeDasharray="4 2"
                />
              )}
            </g>

            {/* Massstab */}
            <g transform={`translate(16 ${groesse.h - 20})`}>
              <rect x={0} y={-6} width={massstab * ansicht.s} height={6} fill="#44403c" />
              <rect x={0} y={-6} width={(massstab * ansicht.s) / 2} height={6} fill="white" stroke="#44403c" />
              <text x={massstab * ansicht.s + 6} y={0} fontSize={11} fill="#44403c">
                {massstab >= 1 ? `${massstab} m` : `${massstab * 100} cm`}
              </text>
            </g>
          </svg>
          {eingabe && (
            <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded bg-blue-600 px-3 py-1 font-mono text-sm text-white shadow">
              {eingabe} {werkzeug === 'rechteck' ? '(Breite x Höhe in m)' : 'm'} ↵
            </div>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600">
          <span className="tabular-nums">{maus ? `X ${maus[0].toFixed(2)}  Y ${maus[1].toFixed(2)} m` : ' '}</span>
          <span className="min-w-0 flex-1">{hilfe}</span>
          <span className="text-stone-400">Zoom: Mausrad · Verschieben: rechte Maustaste oder Leertaste + Ziehen</span>
        </div>
        {kalib && (
          <div className="mt-1 flex flex-wrap items-center gap-2 rounded bg-blue-50 p-2 text-xs">
            Gemessen auf der Unterlage: {abstand(kalib.a, kalib.b).toFixed(3)} m. Echte Länge:
            <input
              autoFocus
              className="feld w-20 py-0.5"
              value={kalib.laenge}
              onChange={(e) => setKalib({ ...kalib, laenge: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && kalibrierenAnwenden()}
            />
            m
            <button className="knopf-primaer px-2 py-0.5 text-xs" onClick={kalibrierenAnwenden}>
              Einpassen
            </button>
            <button className="text-stone-500 underline" onClick={() => setKalib(undefined)}>
              Abbrechen
            </button>
          </div>
        )}
        {(meldung || gewaehltesBeet) && (
          <div className="mt-1 text-xs text-emerald-800">
            {gewaehltesBeet && `${gewaehltesBeet.name}: ${flaeche(gewaehltesBeet.punkte).toFixed(2)} m², Umfang ${umfang(gewaehltesBeet.punkte).toFixed(2)} m. `}
            {meldung}
          </div>
        )}
      </div>
      {dxfImport && <DxfDialog imp={dxfImport} setImp={setDxfImport} onOk={dxfUebernehmen} hatUrsprung={!!plan.ursprung && !!(plan.beete.length || plan.pflanzen.length)} />}
    </section>
  )
}

function DxfDialog({
  imp,
  setImp,
  onOk,
  hatUrsprung,
}: {
  imp: { name: string; d: DxfGelesen; ebenen: Set<string>; faktor: number }
  setImp: (i: typeof imp | undefined) => void
  onOk: () => void
  hatUrsprung: boolean
}) {
  const { d } = imp
  const punkte = d.ebenen.filter((e) => imp.ebenen.has(e.name)).reduce((s, e) => s + e.punkte, 0)
  const zuViel = punkte > MAX_PUNKTE
  const weg = Object.entries(d.uebersprungen).sort((a, b) => b[1] - a[1])
  const einheitAusDatei = EINHEITEN.find((x) => x.code === d.einheitCode)
  const umschalten = (n: string) => {
    const s = new Set(imp.ebenen)
    if (s.has(n)) s.delete(n)
    else s.add(n)
    setImp({ ...imp, ebenen: s })
  }
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,.35)' }} onMouseDown={(e) => e.target === e.currentTarget && setImp(undefined)}>
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded border border-stone-300 bg-white p-3 text-xs shadow-lg">
        <div className="mb-2 text-sm font-semibold">DXF als Unterlage: {imp.name}</div>
        <label className="mb-2 flex items-center gap-2">
          Einheit der Zeichnung
          <select className="feld py-0.5 text-xs" value={imp.faktor} onChange={(e) => setImp({ ...imp, faktor: Number(e.target.value) })}>
            {EINHEITEN.map((x) => (
              <option key={x.code} value={x.faktor}>
                {x.name}
              </option>
            ))}
          </select>
          <span className="text-stone-500">{einheitAusDatei ? '(aus der Datei)' : '(geschätzt, bitte prüfen)'}</span>
        </label>
        <div className="mb-1 flex items-center justify-between">
          <span className="font-medium">Ebenen ({d.ebenen.length})</span>
          <span className="space-x-2">
            <button className="text-emerald-800 hover:underline" onClick={() => setImp({ ...imp, ebenen: new Set(d.ebenen.map((e) => e.name)) })}>
              alle
            </button>
            <button className="text-emerald-800 hover:underline" onClick={() => setImp({ ...imp, ebenen: new Set() })}>
              keine
            </button>
          </span>
        </div>
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto rounded border border-stone-200 p-1">
          {d.ebenen.map((e) => (
            <li key={e.name}>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={imp.ebenen.has(e.name)} onChange={() => umschalten(e.name)} />
                <span className="min-w-0 flex-1 truncate">
                  {e.name}
                  {e.aus && <span className="text-stone-400"> (in der Datei ausgeblendet)</span>}
                </span>
                <span className="tabular-nums text-stone-500">
                  {e.linien ? `${e.linien} Linien` : ''}
                  {e.linien && e.texte ? ', ' : ''}
                  {e.texte ? `${e.texte} Texte` : ''}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <p className={`mt-2 ${zuViel ? 'font-semibold text-red-700' : 'text-stone-600'}`}>
          {punkte.toLocaleString('de-CH')} Punkte gewählt (höchstens {MAX_PUNKTE.toLocaleString('de-CH')}).
          {zuViel && ' Bitte Ebenen abwählen, z. B. Vermessung, Bestand oder Schraffuren.'}
        </p>
        {d.zuGross && <p className="mt-1 text-red-700">Die Datei ist sehr gross: es wurde nur ein Teil gelesen. Am besten im CAD nur die nötigen Ebenen als DXF exportieren.</p>}
        {weg.length > 0 && <p className="mt-1 text-stone-500">Nicht übernommen: {weg.map(([t, n]) => `${n} × ${t}`).join(', ')} (Schraffuren, Bilder usw. braucht es für den Pflanzplan nicht).</p>}
        {hatUrsprung && <p className="mt-1 text-stone-500">Beete und Pflanzen sind schon gezeichnet: das DXF wird in dieselbe Lage gesetzt wie die bisherige Unterlage.</p>}
        <div className="mt-3 flex justify-end gap-2">
          <button className="knopf px-3 py-1 text-xs" onClick={() => setImp(undefined)}>
            Abbrechen
          </button>
          <button className="knopf-primaer px-3 py-1 text-xs" disabled={!imp.ebenen.size || zuViel} onClick={onOk}>
            Übernehmen
          </button>
        </div>
      </div>
    </div>
  )
}

function BeetZeile({ beet, gewaehlt, onWahl, onName, onLoeschen }: { beet: Beet; gewaehlt: boolean; onWahl: () => void; onName: (n: string) => void; onLoeschen: () => void }) {
  return (
    <div className={`flex items-center gap-1 rounded px-1 py-0.5 ${gewaehlt ? 'bg-emerald-50 ring-1 ring-emerald-700' : ''}`} onClick={onWahl}>
      <input className="feld w-24 px-1 py-0 text-xs" value={beet.name} onChange={(e) => onName(e.target.value)} />
      <span className="flex-1 text-right tabular-nums">{flaeche(beet.punkte).toFixed(2)} m²</span>
      <button className="px-1 text-stone-400 hover:text-red-700" title="Beet löschen" onClick={onLoeschen}>
        ✕
      </button>
    </div>
  )
}
