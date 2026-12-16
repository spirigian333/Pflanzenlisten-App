// DXF als Planunterlage einlesen (ASCII-DXF, R12 bis 2018). Läuft ganz im Browser.
// Unterstützt: LINE, LWPOLYLINE, POLYLINE (2D/3D), CIRCLE, ARC, ELLIPSE, SPLINE, TEXT, MTEXT,
// INSERT (Blöcke, auch verschachtelt) und DIMENSION (als Linien aus dem Bemassungsblock).
// Schraffuren, Bilder, 3D-Körper usw. werden übersprungen: das hält die Unterlage klein.
import type { DxfUnterlage } from './model'

export const MAX_DATEI_MB = 20
export const MAX_PUNKTE = 250_000
export const MAX_TEXTE = 3000

type Paar = [number, string]
interface Roh {
  typ: string
  g: Paar[]
  vertices?: Paar[][]
}
interface Block {
  basis: [number, number]
  ents: Roh[]
}

export interface DxfLinie {
  ebene: string
  p: number[] // x0,y0,x1,y1,… in Zeichnungseinheiten
  zu: boolean
}
export interface DxfText {
  ebene: string
  x: number
  y: number
  h: number
  t: string
  r: number // Grad, gegen Uhrzeigersinn
  ah: number // 0 links, 1 Mitte, 2 rechts
  av: number // 0 Grundlinie, 1 unten, 2 Mitte, 3 oben
}
export interface DxfEbene {
  name: string
  farbe: number // ACI
  aus: boolean // in der Datei ausgeschaltet oder gefroren
  linien: number
  punkte: number
  texte: number
}
export interface DxfGelesen {
  einheitCode: number // $INSUNITS
  einheitVermutet: number // Faktor zu Metern
  ebenen: DxfEbene[]
  linien: DxfLinie[]
  texte: DxfText[]
  uebersprungen: Record<string, number>
  zuGross: boolean
  punkte: number
}

/** $INSUNITS → Meter. */
export const EINHEITEN: { code: number; name: string; faktor: number }[] = [
  { code: 4, name: 'Millimeter', faktor: 0.001 },
  { code: 5, name: 'Zentimeter', faktor: 0.01 },
  { code: 6, name: 'Meter', faktor: 1 },
  { code: 1, name: 'Zoll', faktor: 0.0254 },
  { code: 2, name: 'Fuss', faktor: 0.3048 },
]

export class DxfFehler extends Error {}

/** Bytes → Text. Ältere DXF sind ANSI (Windows-1252), neuere UTF-8. */
export function dxfDekodieren(buf: ArrayBuffer): string {
  const kopf = new TextDecoder('latin1').decode(buf.slice(0, 22))
  if (kopf.startsWith('AutoCAD Binary DXF')) throw new DxfFehler('Binäres DXF wird nicht unterstützt. Bitte als ASCII-DXF (Text) exportieren.')
  if (kopf.startsWith('AC10')) throw new DxfFehler('Das ist eine DWG-Datei. Bitte in Vectorworks oder AutoCAD als DXF exportieren.')
  const utf8 = new TextDecoder('utf-8').decode(buf)
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buf) : utf8
}

function paare(text: string): Paar[] {
  const z = text.split(/\r\n|\r|\n/)
  const out: Paar[] = []
  for (let i = 0; i + 1 < z.length; i += 2) {
    const code = parseInt(z[i].trim(), 10)
    if (Number.isNaN(code)) throw new DxfFehler('Die Datei sieht nicht wie ein DXF aus.')
    out.push([code, z[i + 1].trim()])
  }
  return out
}

const zahl = (g: Paar[], code: number, std = 0) => {
  const f = g.find((p) => p[0] === code)
  const n = f ? parseFloat(f[1]) : NaN
  return Number.isFinite(n) ? n : std
}
const wert = (g: Paar[], code: number, std = '') => g.find((p) => p[0] === code)?.[1] ?? std

/** Entitäten von i bis zum Endmarker (ENDSEC/ENDBLK) lesen. POLYLINE sammelt ihre VERTEX bis SEQEND. */
function leseEntitaeten(ps: Paar[], i: number, ende: string): { ents: Roh[]; i: number } {
  const ents: Roh[] = []
  let akt: Roh | undefined
  let poly: Roh | undefined
  while (i < ps.length) {
    const [c, v] = ps[i]
    if (c === 0) {
      if (v === ende) break
      if (v === 'VERTEX' && poly) {
        akt = { typ: v, g: [] }
        poly.vertices!.push(akt.g)
      } else if (v === 'SEQEND') {
        poly = undefined
        akt = { typ: v, g: [] }
      } else {
        akt = { typ: v, g: [] }
        if (v === 'POLYLINE') {
          akt.vertices = []
          poly = akt
        } else poly = undefined
        ents.push(akt)
      }
    } else akt?.g.push([c, v])
    i++
  }
  return { ents, i }
}

export function leseDxf(text: string): DxfGelesen {
  const ps = paare(text)
  let einheitCode = 0
  const ebenenInfo = new Map<string, { farbe: number; aus: boolean }>()
  const bloecke = new Map<string, Block>()
  let ents: Roh[] = []

  for (let i = 0; i < ps.length; i++) {
    if (!(ps[i][0] === 0 && ps[i][1] === 'SECTION')) continue
    const name = ps[i + 1]?.[1]
    i += 2
    if (name === 'HEADER') {
      for (; i < ps.length && !(ps[i][0] === 0 && ps[i][1] === 'ENDSEC'); i++) {
        if (ps[i][0] === 9 && ps[i][1] === '$INSUNITS' && ps[i + 1]?.[0] === 70) einheitCode = parseInt(ps[i + 1][1], 10) || 0
      }
    } else if (name === 'TABLES') {
      let inLayer = false
      let l: { name: string; farbe: number; flags: number } | undefined
      const fertig = () => {
        if (l?.name) ebenenInfo.set(l.name, { farbe: Math.abs(l.farbe) || 7, aus: l.farbe < 0 || (l.flags & 1) === 1 })
        l = undefined
      }
      for (; i < ps.length && !(ps[i][0] === 0 && ps[i][1] === 'ENDSEC'); i++) {
        const [c, v] = ps[i]
        if (c === 0) {
          fertig()
          if (v === 'TABLE') inLayer = ps[i + 1]?.[0] === 2 && ps[i + 1][1] === 'LAYER'
          else if (v === 'LAYER' && inLayer) l = { name: '', farbe: 7, flags: 0 }
        } else if (l) {
          if (c === 2) l.name = v
          else if (c === 62) l.farbe = parseInt(v, 10) || 7
          else if (c === 70) l.flags = parseInt(v, 10) || 0
        }
      }
      fertig()
    } else if (name === 'BLOCKS') {
      while (i < ps.length && !(ps[i][0] === 0 && ps[i][1] === 'ENDSEC')) {
        if (ps[i][0] === 0 && ps[i][1] === 'BLOCK') {
          const kopf: Paar[] = []
          i++
          while (i < ps.length && ps[i][0] !== 0) kopf.push(ps[i++])
          const r = leseEntitaeten(ps, i, 'ENDBLK')
          i = r.i
          bloecke.set(wert(kopf, 2), { basis: [zahl(kopf, 10), zahl(kopf, 20)], ents: r.ents })
        } else i++
      }
    } else if (name === 'ENTITIES') {
      const r = leseEntitaeten(ps, i, 'ENDSEC')
      ents = r.ents
      i = r.i
    }
  }

  const geo = new Geometrie(bloecke)
  for (const e of ents) {
    if (geo.voll) break
    geo.entitaet(e, IDENT, '0', 0)
  }

  // Ebenen zusammenstellen
  const zaehler = new Map<string, DxfEbene>()
  const ebene = (n: string) => {
    let e = zaehler.get(n)
    if (!e) {
      const info = ebenenInfo.get(n)
      e = { name: n, farbe: info?.farbe ?? 7, aus: info?.aus ?? false, linien: 0, punkte: 0, texte: 0 }
      zaehler.set(n, e)
    }
    return e
  }
  for (const l of geo.linien) {
    const e = ebene(l.ebene)
    e.linien++
    e.punkte += l.p.length / 2
  }
  for (const t of geo.texte) ebene(t.ebene).texte++

  // Einheit: aus der Datei, sonst aus der Ausdehnung schätzen
  let einheitVermutet = EINHEITEN.find((x) => x.code === einheitCode)?.faktor ?? 0
  if (!einheitVermutet) {
    const b = umgrenzung(geo.linien)
    const breite = b ? Math.max(b[2] - b[0], b[3] - b[1]) : 0
    einheitVermutet = breite > 2000 ? 0.001 : 1
  }

  return {
    einheitCode,
    einheitVermutet,
    ebenen: [...zaehler.values()].sort((a, b) => a.name.localeCompare(b.name)),
    linien: geo.linien,
    texte: geo.texte,
    uebersprungen: geo.uebersprungen,
    zuGross: geo.voll,
    punkte: geo.punkte,
  }
}

// ---------- Geometrie ----------

/** Affine Matrix [a b c d e f]: x' = a x + c y + e, y' = b x + d y + f */
type M = [number, number, number, number, number, number]
const IDENT: M = [1, 0, 0, 1, 0, 0]
function mal(m: M, n: M): M {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
}
const anw = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
const SPIEGEL_X: M = [-1, 0, 0, 1, 0, 0]

class Geometrie {
  linien: DxfLinie[] = []
  texte: DxfText[] = []
  uebersprungen: Record<string, number> = {}
  punkte = 0
  voll = false
  constructor(private bloecke: Map<string, Block>) {}

  private weg(typ: string) {
    this.uebersprungen[typ] = (this.uebersprungen[typ] ?? 0) + 1
  }

  private linie(m: M, ebene: string, pts: number[], zu: boolean) {
    if (pts.length < 4 || this.voll) return
    const p: number[] = new Array(pts.length)
    for (let i = 0; i < pts.length; i += 2) {
      const [x, y] = anw(m, pts[i], pts[i + 1])
      p[i] = x
      p[i + 1] = y
    }
    if (p.some((v) => !Number.isFinite(v))) return
    this.linien.push({ ebene, p, zu })
    this.punkte += p.length / 2
    if (this.punkte > MAX_PUNKTE * 2) this.voll = true
  }

  entitaet(e: Roh, m: M, elternEbene: string, tiefe: number) {
    const g = e.g
    if (zahl(g, 67) === 1 || zahl(g, 60) === 1) return // Papierbereich oder unsichtbar
    let ebene = wert(g, 8, '0')
    if (ebene === '0' && tiefe > 0) ebene = elternEbene
    // Objekte mit gespiegelter Extrusion (0,0,-1) liegen im OCS gespiegelt
    const ocs = zahl(g, 230, 1) < 0 ? mal(m, SPIEGEL_X) : m
    switch (e.typ) {
      case 'LINE':
        return this.linie(m, ebene, [zahl(g, 10), zahl(g, 20), zahl(g, 11), zahl(g, 21)], false)
      case 'LWPOLYLINE': {
        const v: { x: number; y: number; b: number }[] = []
        for (const [c, s] of g) {
          if (c === 10) v.push({ x: parseFloat(s), y: 0, b: 0 })
          else if (c === 20 && v.length) v[v.length - 1].y = parseFloat(s)
          else if (c === 42 && v.length) v[v.length - 1].b = parseFloat(s)
        }
        const zu = (zahl(g, 70) & 1) === 1
        return this.linie(ocs, ebene, mitBoegen(v, zu), zu)
      }
      case 'POLYLINE': {
        const flags = zahl(g, 70)
        if (flags & (16 | 64)) return this.weg('Netz')
        const v = (e.vertices ?? []).filter((vg) => !(zahl(vg, 70) & 16)).map((vg) => ({ x: zahl(vg, 10), y: zahl(vg, 20), b: zahl(vg, 42) }))
        const zu = (flags & 1) === 1
        return this.linie(flags & 8 ? m : ocs, ebene, mitBoegen(v, zu), zu)
      }
      case 'CIRCLE':
        return this.linie(ocs, ebene, bogen(zahl(g, 10), zahl(g, 20), zahl(g, 40), 0, Math.PI * 2, true), true)
      case 'ARC': {
        const a1 = (zahl(g, 50) * Math.PI) / 180
        let a2 = (zahl(g, 51) * Math.PI) / 180
        if (a2 <= a1) a2 += Math.PI * 2
        return this.linie(ocs, ebene, bogen(zahl(g, 10), zahl(g, 20), zahl(g, 40), a1, a2, false), false)
      }
      case 'ELLIPSE': {
        const [cx, cy, mx, my, r] = [zahl(g, 10), zahl(g, 20), zahl(g, 11), zahl(g, 21), zahl(g, 40, 1)]
        const t0 = zahl(g, 41, 0)
        let t1 = zahl(g, 42, Math.PI * 2)
        if (t1 <= t0) t1 += Math.PI * 2
        const voll = Math.abs(t1 - t0 - Math.PI * 2) < 1e-6
        const n = Math.max(8, Math.ceil(((t1 - t0) / (Math.PI * 2)) * 64))
        const pts: number[] = []
        for (let i = 0; i <= (voll ? n - 1 : n); i++) {
          const t = t0 + ((t1 - t0) * i) / n
          pts.push(cx + mx * Math.cos(t) - r * my * Math.sin(t), cy + my * Math.cos(t) + r * mx * Math.sin(t))
        }
        return this.linie(m, ebene, pts, voll)
      }
      case 'SPLINE': {
        const zu = (zahl(g, 70) & 1) === 1
        return this.linie(m, ebene, spline(g), zu)
      }
      case 'TEXT':
      case 'ATTRIB':
      case 'MTEXT': {
        if (this.texte.length >= MAX_TEXTE) return
        if (e.typ === 'ATTRIB' && zahl(g, 70) & 1) return // unsichtbares Attribut
        const t = e.typ === 'MTEXT' ? mtextSauber(g.filter((p) => p[0] === 3 || p[0] === 1).map((p) => p[1]).join('')) : textSauber(wert(g, 1))
        if (!t.trim()) return
        let x = zahl(g, 10)
        let y = zahl(g, 20)
        let ah = 0
        let av = 0
        let r = zahl(g, 50)
        if (e.typ === 'MTEXT') {
          const a = zahl(g, 71, 1) - 1
          ah = a % 3
          av = 3 - Math.floor(a / 3) // 1–3 oben, 4–6 Mitte, 7–9 unten
          const dx = zahl(g, 11, NaN)
          if (Number.isFinite(dx)) r = (Math.atan2(zahl(g, 21), dx) * 180) / Math.PI
        } else {
          ah = Math.min(2, zahl(g, 72))
          av = zahl(g, 73 + (e.typ === 'ATTRIB' ? 1 : 0))
          if ((ah || av) && g.some((p) => p[0] === 11)) {
            x = zahl(g, 11)
            y = zahl(g, 21)
          }
          if (zahl(g, 72) === 4) av = 2 // «Middle»
        }
        const [px, py] = anw(ocs, x, y)
        const skal = Math.sqrt(Math.abs(ocs[0] * ocs[3] - ocs[1] * ocs[2])) || 1
        const drehung = (Math.atan2(ocs[1], ocs[0]) * 180) / Math.PI
        this.texte.push({ ebene, x: px, y: py, h: zahl(g, 40, 1) * skal, t: t.slice(0, 200), r: r + drehung, ah, av })
        return
      }
      case 'INSERT':
      case 'DIMENSION': {
        if (tiefe > 8) return
        const b = this.bloecke.get(wert(g, 2))
        if (!b) return e.typ === 'INSERT' ? this.weg('Block fehlt') : undefined
        let n: M
        if (e.typ === 'DIMENSION') n = mal(m, [1, 0, 0, 1, -b.basis[0], -b.basis[1]])
        else {
          const [sx, sy, rot] = [zahl(g, 41, 1), zahl(g, 42, 1), (zahl(g, 50) * Math.PI) / 180]
          const [c, s] = [Math.cos(rot), Math.sin(rot)]
          const ins: M = [c * sx, s * sx, -s * sy, c * sy, zahl(g, 10), zahl(g, 20)]
          n = mal(mal(ocs, ins), [1, 0, 0, 1, -b.basis[0], -b.basis[1]])
        }
        for (const k of b.ents) {
          if (this.voll) return
          this.entitaet(k, n, ebene, tiefe + 1)
        }
        // Attribute (ATTRIB) folgen dem INSERT als eigene Entitäten im selben Abschnitt: werden als TEXT gelesen
        return
      }
      case 'SEQEND':
      case 'ATTDEF':
      case 'POINT':
        return
      default:
        return this.weg(e.typ)
    }
  }
}

/** Kreisbogen als Punktliste (64 Segmente pro Vollkreis, mindestens 4). */
function bogen(cx: number, cy: number, r: number, a1: number, a2: number, voll: boolean): number[] {
  const n = Math.max(4, Math.ceil(((a2 - a1) / (Math.PI * 2)) * 64))
  const pts: number[] = []
  for (let i = 0; i <= (voll ? n - 1 : n); i++) {
    const a = a1 + ((a2 - a1) * i) / n
    pts.push(cx + r * Math.cos(a), cy + r * Math.sin(a))
  }
  return pts
}

/** Polylinie mit Ausbuchtungen (bulge) zu Punkten. */
function mitBoegen(v: { x: number; y: number; b: number }[], zu: boolean): number[] {
  const pts: number[] = []
  for (let i = 0; i < v.length; i++) {
    const a = v[i]
    pts.push(a.x, a.y)
    const j = i + 1 < v.length ? i + 1 : zu ? 0 : -1
    if (j < 0 || !a.b) continue
    const b = v[j]
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const k = (1 - a.b * a.b) / (4 * a.b)
    const [cx, cy] = [(a.x + b.x) / 2 - k * dy, (a.y + b.y) / 2 + k * dx]
    const r = Math.hypot(a.x - cx, a.y - cy)
    const a1 = Math.atan2(a.y - cy, a.x - cx)
    const theta = 4 * Math.atan(a.b)
    const n = Math.max(2, Math.ceil((Math.abs(theta) / (Math.PI * 2)) * 64))
    for (let s = 1; s < n; s++) {
      const w = a1 + (theta * s) / n
      pts.push(cx + r * Math.cos(w), cy + r * Math.sin(w))
    }
  }
  return pts
}

/** B-Spline mit de Boor auswerten (Gewichte werden ignoriert); ohne Knoten die Stützpunkte verbinden. */
function spline(g: Paar[]): number[] {
  const grad = zahl(g, 71, 3)
  const knoten = g.filter((p) => p[0] === 40).map((p) => parseFloat(p[1]))
  const ctrl: [number, number][] = []
  const fit: number[] = []
  for (let i = 0; i < g.length; i++) {
    if (g[i][0] === 10) ctrl.push([parseFloat(g[i][1]), zahl(g.slice(i + 1, i + 2), 20)])
    if (g[i][0] === 11) fit.push(parseFloat(g[i][1]), zahl(g.slice(i + 1, i + 2), 21))
  }
  if (ctrl.length > grad && knoten.length === ctrl.length + grad + 1) {
    const n = Math.min(400, Math.max(16, ctrl.length * 8))
    const [u0, u1] = [knoten[grad], knoten[ctrl.length]]
    const pts: number[] = []
    for (let s = 0; s <= n; s++) {
      const u = Math.min(u0 + ((u1 - u0) * s) / n, u1 - 1e-9 * Math.abs(u1 - u0 || 1))
      let k = grad
      while (k < ctrl.length - 1 && knoten[k + 1] <= u) k++
      const d = ctrl.slice(k - grad, k + 1).map((p) => [...p] as [number, number])
      for (let r = 1; r <= grad; r++) {
        for (let j = grad; j >= r; j--) {
          const i = k - grad + j
          const nenner = knoten[i + grad - r + 1] - knoten[i]
          const a = nenner ? (u - knoten[i]) / nenner : 0
          d[j] = [(1 - a) * d[j - 1][0] + a * d[j][0], (1 - a) * d[j - 1][1] + a * d[j][1]]
        }
      }
      pts.push(d[grad][0], d[grad][1])
    }
    return pts
  }
  if (fit.length >= 4) return fit
  return ctrl.flat()
}

function textSauber(s: string): string {
  return s
    .replace(/%%[cC]/g, 'Ø')
    .replace(/%%[dD]/g, '°')
    .replace(/%%[pP]/g, '±')
    .replace(/%%[uUoO]/g, '')
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
}

function mtextSauber(s: string): string {
  return textSauber(s)
    .replace(/\\P/g, ' ')
    .replace(/\\~/g, ' ')
    .replace(/\\[ACcFfHhQTWpLlOoKk][^;\\{}]*;?/g, '')
    .replace(/\\S([^;]*)\^([^;]*);/g, '$1/$2')
    .replace(/\\([\\{}])/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function umgrenzung(linien: { p: number[] }[]): [number, number, number, number] | undefined {
  let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const l of linien)
    for (let i = 0; i < l.p.length; i += 2) {
      const [x, y] = [l.p[i], l.p[i + 1]]
      if (x < a) a = x
      if (y < b) b = y
      if (x > c) c = x
      if (y > d) d = y
    }
  return Number.isFinite(a) ? [a, b, c, d] : undefined
}

// ---------- Farben ----------

/** AutoCAD-Farbindex → Hex, für weissen Hintergrund abgedunkelt (gelb und weiss sonst unsichtbar). */
export function aciFarbe(i: number): string {
  const fest: Record<number, string> = { 1: '#d62828', 2: '#b08900', 3: '#2b9348', 4: '#0891b2', 5: '#1d4ed8', 6: '#a21caf', 7: 'var(--color-stone-800)', 8: '#6b7280', 9: '#9ca3af' }
  if (fest[i]) return fest[i]
  if (i >= 250 && i <= 255) return ['#333', '#4b4b4b', '#666', '#808080', '#999', '#a8a8a8'][i - 250]
  if (i >= 10 && i <= 249) {
    const h = Math.floor((i - 10) / 10) * 15
    const stufe = Math.floor(((i - 10) % 10) / 2)
    const l = [42, 38, 32, 26, 18][stufe]
    const s = (i % 2 ? 45 : 85) - stufe * 5
    return `hsl(${h} ${s}% ${l}%)`
  }
  return 'var(--color-stone-800)'
}

// ---------- in Plan übernehmen ----------

export interface UebernahmeOptionen {
  faktor: number // Zeichnungseinheit → m
  ebenen: Set<string>
  ursprung?: [number, number] // bestehender Ursprung des Plans (m)
  name: string
}

/**
 * Gewählte Ebenen in Meter umrechnen, auf mm runden und so verschieben, dass die Zeichnung nahe 0/0 liegt.
 * Grosse Landeskoordinaten (z. B. LV95 2'600'000 / 1'200'000) bleiben im «ursprung» gespeichert,
 * damit der DXF-Export wieder an der Originallage landet.
 */
export function zuUnterlage(d: DxfGelesen, o: UebernahmeOptionen): { unterlage: DxfUnterlage; ursprung: [number, number] } {
  const f = o.faktor
  const linien = d.linien.filter((l) => o.ebenen.has(l.ebene))
  const texte = d.texte.filter((t) => o.ebenen.has(t.ebene))
  const punkte = linien.reduce((s, l) => s + l.p.length / 2, 0)
  if (!linien.length && !texte.length) throw new DxfFehler('Auf den gewählten Ebenen liegt nichts.')
  if (punkte > MAX_PUNKTE) throw new DxfFehler(`Zu viele Punkte (${punkte.toLocaleString('de-CH')}). Bitte weniger Ebenen wählen oder das DXF reduzieren (höchstens ${MAX_PUNKTE.toLocaleString('de-CH')}).`)

  let ursprung = o.ursprung
  if (!ursprung) {
    const b = umgrenzung([...linien, ...texte.map((t) => ({ p: [t.x, t.y] }))])!
    const [minX, minY] = [b[0] * f, b[1] * f]
    // nur verschieben, wenn die Zeichnung weit weg vom Nullpunkt liegt
    ursprung = Math.abs(minX) > 500 || Math.abs(minY) > 500 ? [Math.floor(minX + 1e-6), Math.floor(minY + 1e-6)] : [0, 0]
  }
  const [ux, uy] = ursprung
  const r = (v: number) => Math.round(v * 1000) / 1000

  const namen = [...new Set([...linien.map((l) => l.ebene), ...texte.map((t) => t.ebene)])].sort((a, b) => a.localeCompare(b))
  const idx = new Map(namen.map((n, i) => [n, i]))
  const info = new Map(d.ebenen.map((e) => [e.name, e]))

  const unterlage: DxfUnterlage = {
    name: o.name,
    deckkraft: 1,
    ebenen: namen.map((n) => ({ name: n, farbe: aciFarbe(info.get(n)?.farbe ?? 7), sichtbar: true })),
    linien: linien.map((l) => {
      const p: number[] = []
      for (let i = 0; i < l.p.length; i += 2) {
        const x = r(l.p[i] * f - ux)
        const y = r(l.p[i + 1] * f - uy)
        // doppelte Punkte (nach dem Runden) weglassen
        if (p.length && p[p.length - 2] === x && p[p.length - 1] === y) continue
        p.push(x, y)
      }
      return l.zu ? { e: idx.get(l.ebene)!, p, z: 1 as const } : { e: idx.get(l.ebene)!, p }
    }).filter((l) => l.p.length >= 4),
    texte: texte.map((t) => ({ e: idx.get(t.ebene)!, x: r(t.x * f - ux), y: r(t.y * f - uy), h: r(t.h * f), t: t.t, r: Math.round(t.r * 10) / 10, ah: t.ah, av: t.av })),
  }
  return { unterlage, ursprung }
}

/** Geschlossene Formen der Unterlage (auch offene, deren Anfang = Ende) als Polygone. */
export function geschlosseneFormen(u: DxfUnterlage, nurEbene?: number): { e: number; punkte: [number, number][] }[] {
  const out: { e: number; punkte: [number, number][] }[] = []
  for (const l of u.linien) {
    if (nurEbene !== undefined && l.e !== nurEbene) continue
    if (nurEbene === undefined && !u.ebenen[l.e]?.sichtbar) continue
    const n = l.p.length
    const zu = l.z || (n >= 8 && Math.hypot(l.p[0] - l.p[n - 2], l.p[1] - l.p[n - 1]) < 0.005)
    if (!zu) continue
    const pts: [number, number][] = []
    for (let i = 0; i < n; i += 2) pts.push([l.p[i], l.p[i + 1]])
    if (pts.length > 1 && Math.hypot(pts[0][0] - pts.at(-1)![0], pts[0][1] - pts.at(-1)![1]) < 0.005) pts.pop()
    if (pts.length >= 3) out.push({ e: l.e, punkte: pts })
  }
  return out
}

/** Fangpunkte (Eck- und Endpunkte) der sichtbaren Ebenen in einem Raster von 1 m für schnelles Suchen. */
export function fangIndex(u: DxfUnterlage): Map<string, [number, number][]> {
  const m = new Map<string, [number, number][]>()
  for (const l of u.linien) {
    if (!u.ebenen[l.e]?.sichtbar) continue
    for (let i = 0; i < l.p.length; i += 2) {
      const k = `${Math.floor(l.p[i])},${Math.floor(l.p[i + 1])}`
      let z = m.get(k)
      if (!z) m.set(k, (z = []))
      z.push([l.p[i], l.p[i + 1]])
    }
  }
  return m
}

export function naechsterFangpunkt(idx: Map<string, [number, number][]>, x: number, y: number, tol: number): [number, number] | undefined {
  if (tol > 3) return undefined
  const r = Math.ceil(tol)
  let best: [number, number] | undefined
  let bd = tol
  for (let i = Math.floor(x) - r; i <= Math.floor(x) + r; i++)
    for (let j = Math.floor(y) - r; j <= Math.floor(y) + r; j++)
      for (const q of idx.get(`${i},${j}`) ?? []) {
        const d = Math.hypot(q[0] - x, q[1] - y)
        if (d < bd) {
          bd = d
          best = q
        }
      }
  return best
}
