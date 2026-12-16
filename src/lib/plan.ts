// Geometrie und Export für den Pflanzplan (CAD). Alle Masse in Metern, y nach oben.
import type { Pflanze } from './igarten'
import type { Beet, Plan, PlanPflanze, Position } from './model'

export type Punkt = [number, number]

export const LEERER_PLAN: Plan = { beete: [], pflanzen: [], raster: 0.1, durchmesser: {} }

export function flaeche(p: Punkt[]): number {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]
    const [x2, y2] = p[(i + 1) % p.length]
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a) / 2
}

export function umfang(p: Punkt[]): number {
  let u = 0
  for (let i = 0; i < p.length; i++) u += abstand(p[i], p[(i + 1) % p.length])
  return u
}

export function schwerpunkt(p: Punkt[]): Punkt {
  let a = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]
    const [x2, y2] = p[(i + 1) % p.length]
    const f = x1 * y2 - x2 * y1
    a += f
    cx += (x1 + x2) * f
    cy += (y1 + y2) * f
  }
  if (Math.abs(a) < 1e-9) return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]
  return [cx / (3 * a), cy / (3 * a)]
}

export function abstand(a: Punkt, b: Punkt): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

export function imPolygon(pt: Punkt, poly: Punkt[]): boolean {
  let drin = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) drin = !drin
  }
  return drin
}

/** Kürzester Abstand eines Punkts zum Rand des Polygons. */
export function randAbstand(pt: Punkt, poly: Punkt[]): number {
  let min = Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l2 = dx * dx + dy * dy
    const t = l2 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / l2)) : 0
    min = Math.min(min, Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy)))
  }
  return min
}

export function aufRaster(v: number, r: number): number {
  return r > 0 ? Math.round(v / r) * r : v
}

/** Winkel auf 45°-Schritte einschränken (Ortho-Modus), Länge bleibt. */
export function ortho(von: Punkt, nach: Punkt): Punkt {
  const dx = nach[0] - von[0]
  const dy = nach[1] - von[1]
  const l = Math.hypot(dx, dy)
  const w = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
  return [von[0] + Math.cos(w) * l, von[1] + Math.sin(w) * l]
}

/** Punkt in Richtung «nach» im Abstand «laenge» von «von». */
export function inRichtung(von: Punkt, nach: Punkt, laenge: number): Punkt {
  const dx = nach[0] - von[0]
  const dy = nach[1] - von[1]
  const l = Math.hypot(dx, dy) || 1
  return [von[0] + (dx / l) * laenge, von[1] + (dy / l) * laenge]
}

/** Symboldurchmesser einer Position in m. */
export function durchmesser(plan: Plan, pos: Position, p: Pflanze | undefined): number {
  const d = plan.durchmesser[pos.id]
  if (d) return d
  if (pos.gruppe === 'Bäume') return 5
  if (pos.gruppe === 'Sträucher/Hecke') return 1.5
  if (p?.pflanzabstandCm) return p.pflanzabstandCm / 100
  if (pos.stkProM2) return Math.round(Math.sqrt(1 / pos.stkProM2) * 100) / 100
  return 0.4
}

/**
 * Beet mit einer Pflanze im Dreiecksverband füllen (Abstand d).
 * Bestehende Pflanzen werden ausgespart; Pflanzen bleiben mindestens d/2 vom Rand entfernt.
 */
export function fuelleBeet(poly: Punkt[], d: number, bestehend: { x: number; y: number; d: number }[], posId: string, id: () => string): PlanPflanze[] {
  const xs = poly.map((p) => p[0])
  const ys = poly.map((p) => p[1])
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const dy = (d * Math.sqrt(3)) / 2
  const out: PlanPflanze[] = []
  const max = 5000
  let reihe = 0
  for (let y = minY + d / 2; y <= maxY; y += dy, reihe++) {
    for (let x = minX + d / 2 + (reihe % 2 ? d / 2 : 0); x <= maxX; x += d) {
      const pt: Punkt = [x, y]
      if (!imPolygon(pt, poly) || randAbstand(pt, poly) < d / 2 - 1e-6) continue
      if (bestehend.some((b) => Math.hypot(b.x - x, b.y - y) < (b.d + d) / 2 - 1e-6)) continue
      out.push({ id: id(), posId, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 })
      if (out.length >= max) return out
    }
  }
  return out
}

/** Pflanzen in einer Reihe von a nach b im Abstand d (inkl. Anfang und Ende). */
export function reihe(a: Punkt, b: Punkt, d: number, posId: string, id: () => string): PlanPflanze[] {
  const l = abstand(a, b)
  const n = Math.max(1, Math.floor(l / d + 1e-6) + 1)
  const out: PlanPflanze[] = []
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (i * d) / l
    out.push({ id: id(), posId, x: Math.round((a[0] + (b[0] - a[0]) * t) * 1000) / 1000, y: Math.round((a[1] + (b[1] - a[1]) * t) * 1000) / 1000 })
  }
  return out
}

export function zaehleProPosition(plan: Plan): Map<string, number> {
  const m = new Map<string, number>()
  for (const p of plan.pflanzen) m.set(p.posId, (m.get(p.posId) ?? 0) + 1)
  return m
}

/** Welche Pflanzen liegen in welchem Beet (Mittelpunkt im Polygon). */
export function pflanzenImBeet(plan: Plan, beet: Beet): PlanPflanze[] {
  return plan.pflanzen.filter((p) => imPolygon([p.x, p.y], beet.punkte))
}

// ---------- DXF (AutoCAD R12, ASCII) für Vectorworks ----------

/** Beete und Pflanzen auf die Originalkoordinaten des importierten DXF zurückschieben. */
export function aufOriginal(plan: Plan): Plan {
  const [ux, uy] = plan.ursprung ?? [0, 0]
  if (!ux && !uy) return plan
  const r = (v: number) => Math.round(v * 1000) / 1000
  return {
    ...plan,
    beete: plan.beete.map((b) => ({ ...b, punkte: b.punkte.map(([x, y]) => [r(x + ux), r(y + uy)] as Punkt) })),
    pflanzen: plan.pflanzen.map((p) => ({ ...p, x: r(p.x + ux), y: r(p.y + uy) })),
  }
}

function dxfText(s: string): string {
  // R12 kennt kein UTF-8: Umlaute ersetzen
  return s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss').replace(/[^\x20-\x7e]/g, '_')
}

function layerName(s: string): string {
  return dxfText(s).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 31)
}

export interface DxfPosition {
  posId: string
  kuerzel: string
  name: string
  d: number
}

/** DXF-Datei: Beete als geschlossene Polylinien, Pflanzen als Kreise mit Kürzel, eine Ebene pro Pflanze. */
export function erzeugeDxf(planInApp: Plan, positionen: DxfPosition[]): string {
  const plan = aufOriginal(planInApp)
  const g: string[] = []
  const add = (code: number, wert: string | number) => g.push(String(code), typeof wert === 'number' ? fmt(wert) : wert)
  const fmt = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(Math.round(n * 10000) / 10000))
  const posMap = new Map(positionen.map((p) => [p.posId, p]))
  const layer = (p: DxfPosition) => layerName(`Pfl_${p.kuerzel}`)
  const layers = [
    { name: 'Beete', farbe: 3 },
    { name: 'Kuerzel', farbe: 7 },
    ...positionen.map((p, i) => ({ name: layer(p), farbe: 10 + ((i * 20) % 240) })),
  ]

  add(0, 'SECTION')
  add(2, 'HEADER')
  add(9, '$ACADVER')
  add(1, 'AC1009')
  add(0, 'ENDSEC')

  add(0, 'SECTION')
  add(2, 'TABLES')
  add(0, 'TABLE')
  add(2, 'LAYER')
  add(70, String(layers.length))
  for (const l of layers) {
    add(0, 'LAYER')
    add(2, l.name)
    add(70, '0')
    add(62, String(l.farbe))
    add(6, 'CONTINUOUS')
  }
  add(0, 'ENDTAB')
  add(0, 'ENDSEC')

  add(0, 'SECTION')
  add(2, 'ENTITIES')
  for (const b of plan.beete) {
    add(0, 'POLYLINE')
    add(8, 'Beete')
    add(66, '1')
    add(70, '1')
    add(10, 0)
    add(20, 0)
    add(30, 0)
    for (const [x, y] of b.punkte) {
      add(0, 'VERTEX')
      add(8, 'Beete')
      add(10, x)
      add(20, y)
      add(30, 0)
    }
    add(0, 'SEQEND')
    add(8, 'Beete')
    const [cx, cy] = schwerpunkt(b.punkte)
    add(0, 'TEXT')
    add(8, 'Beete')
    add(10, cx)
    add(20, cy)
    add(30, 0)
    add(40, 0.3)
    add(1, dxfText(`${b.name} ${flaeche(b.punkte).toFixed(1)} m2`))
  }
  for (const p of plan.pflanzen) {
    const pos = posMap.get(p.posId)
    if (!pos) continue
    add(0, 'CIRCLE')
    add(8, layer(pos))
    add(10, p.x)
    add(20, p.y)
    add(30, 0)
    add(40, pos.d / 2)
    add(0, 'TEXT')
    add(8, 'Kuerzel')
    add(10, p.x)
    add(20, p.y)
    add(30, 0)
    add(40, Math.max(0.05, Math.min(0.5, pos.d / 4)))
    add(1, dxfText(pos.kuerzel))
    add(72, '1') // horizontal zentriert
    add(73, '2') // vertikal Mitte
    add(11, p.x)
    add(21, p.y)
    add(31, 0)
  }
  add(0, 'ENDSEC')
  add(0, 'EOF')
  return g.join('\r\n') + '\r\n'
}

/** CSV mit Koordinaten jeder Pflanze (für Absteckung oder andere CAD-Programme). */
export function koordinatenCsv(planInApp: Plan, positionen: DxfPosition[]): string {
  const plan = aufOriginal(planInApp)
  const m = new Map(positionen.map((p) => [p.posId, p]))
  const zeilen = ['Kuerzel;Pflanze;X (m);Y (m);Durchmesser (m)']
  for (const p of plan.pflanzen) {
    const pos = m.get(p.posId)
    if (!pos) continue
    zeilen.push([pos.kuerzel, pos.name, p.x.toFixed(3), p.y.toFixed(3), pos.d.toFixed(2)].join(';'))
  }
  return '﻿' + zeilen.join('\r\n')
}
