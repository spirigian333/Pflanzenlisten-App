import { useMemo, useState } from 'react'
import { ASSISTENT_GRUPPEN, vorschlaege, type Vorschlag } from '../lib/assistent'
import { bluetenFarbe } from '../lib/farben'
import { FEUCHTE, formatBluetezeit, formatHoehe, LICHT, type Codes, type Pflanze } from '../lib/igarten'
import { LEERER_STANDORT, type Gruppe, type Projekt, type Standort } from '../lib/model'
import { ZahlFeld } from './Felder'

function Chip({ aktiv, onClick, children, title }: { aktiv: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={`rounded-full border px-2 py-0.5 text-xs ${aktiv ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-stone-300 bg-white hover:bg-stone-100'}`}
    >
      {children}
    </button>
  )
}

const PH: [number, string][] = [
  [1, 'sauer'],
  [2, 'neutral'],
  [4, 'kalkhaltig'],
]
const NAEHRSTOFFE: [number, string][] = [
  [1, 'sehr arm'],
  [2, 'arm'],
  [4, 'mittel'],
  [8, 'reich'],
  [16, 'sehr reich'],
]

function auswahl(codes: Codes, feld: string, standard: [number, string][]): [number, string][] {
  const sel = codes[feld]?.selections
  if (!sel || !Object.keys(sel).length) return standard
  return Object.entries(sel).map(([b, t]) => [Number(b), t])
}

/** Standort-Assistent: Situation beschreiben, Vorschläge pro Gruppe erhalten. */
export default function Assistent({
  projekt,
  alle,
  pflanzen,
  codes,
  onStandort,
  onHinzufuegen,
}: {
  projekt: Projekt
  alle: Pflanze[]
  pflanzen: Map<number, Pflanze>
  codes: Codes
  onStandort: (s: Standort) => void
  onHinzufuegen: (p: Pflanze, gruppe: Gruppe) => void
}) {
  const s = projekt.standort ?? LEERER_STANDORT
  const set = (x: Partial<Standort>) => onStandort({ ...s, ...x })
  const toggle = (feld: 'licht' | 'feuchte' | 'lebensbereich' | 'ph' | 'naehrstoffe', bit: number) => set({ [feld]: s[feld] ^ bit })
  const [mehr, setMehr] = useState(false)
  const [anzahl, setAnzahl] = useState(6)

  const bereit = s.licht !== 0 && s.feuchte !== 0
  const liste = useMemo(
    () => (bereit ? vorschlaege(alle, s, projekt, pflanzen, codes, anzahl) : new Map<Gruppe, Vorschlag[]>()),
    [bereit, alle, s, projekt, pflanzen, codes, anzahl],
  )
  const lebensbereiche = Object.entries(codes.lebensbereich1?.selections ?? {}).map(([b, t]) => [Number(b), t] as const)
  const ph = auswahl(codes, 'saeuregehalt', PH)
  const naehr = auswahl(codes, 'naehrstoffe', NAEHRSTOFFE)

  return (
    <section className="flex h-full flex-col text-xs">
      <div className="space-y-2 rounded border border-stone-200 bg-white p-2">
        <div>
          <div className="mb-1 font-medium">Licht</div>
          <div className="flex flex-wrap gap-1">
            {Object.entries(LICHT).map(([t, b]) => (
              <Chip key={t} aktiv={!!(s.licht & b)} onClick={() => toggle('licht', b)}>
                {t}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 font-medium">Bodenfeuchte</div>
          <div className="flex flex-wrap gap-1">
            {Object.entries(FEUCHTE).map(([t, b]) => (
              <Chip key={t} aktiv={!!(s.feuchte & b)} onClick={() => toggle('feuchte', b)}>
                {t}
              </Chip>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1" title="Gilt für Stauden und Gräser, nicht für Gehölze">
            max. Höhe
            <ZahlFeld className="w-14 py-0.5" wert={s.maxHoehe} onWert={(n) => set({ maxHoehe: n })} placeholder="m" />m
          </label>
          <label className="flex items-center gap-1" title="Winterhärtezone: Mittelland etwa 7, Bergregionen 5–6">
            Winterhärtezone
            <ZahlFeld className="w-10 py-0.5" wert={s.zone} onWert={(n) => set({ zone: n })} />
          </label>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={s.oeffentlich} onChange={(e) => set({ oeffentlich: e.target.checked })} /> öffentlich / Kinder (ohne giftige)
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={s.nurHeimisch} onChange={(e) => set({ nurHeimisch: e.target.checked })} /> nur einheimisch
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={s.immergruen} onChange={(e) => set({ immergruen: e.target.checked })} /> Winteraspekt (immergrün bevorzugen)
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={s.salz} onChange={(e) => set({ salz: e.target.checked })} /> Streusalz (Strassenrand)
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={s.mitGehoelzen} onChange={(e) => set({ mitGehoelzen: e.target.checked })} /> auch Gehölze vorschlagen
          </label>
        </div>
        <button className="text-emerald-800 underline" onClick={() => setMehr(!mehr)}>
          {mehr ? 'Weniger' : 'Boden und Lebensbereich'}
          {s.lebensbereich || s.ph || s.naehrstoffe ? ' (aktiv)' : ''}
        </button>
        {mehr && (
          <div className="space-y-2">
            <div>
              <div className="mb-1 font-medium">Lebensbereich (nach Hansen/Stahl)</div>
              <div className="flex flex-wrap gap-1">
                {lebensbereiche.map(([b, t]) => (
                  <Chip key={b} aktiv={!!(s.lebensbereich & b)} onClick={() => toggle('lebensbereich', b)}>
                    {t}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 font-medium">Boden-pH</div>
              <div className="flex flex-wrap gap-1">
                {ph.map(([b, t]) => (
                  <Chip key={b} aktiv={!!(s.ph & b)} onClick={() => toggle('ph', b)}>
                    {t}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 font-medium">Nährstoffe</div>
              <div className="flex flex-wrap gap-1">
                {naehr.map(([b, t]) => (
                  <Chip key={b} aktiv={!!(s.naehrstoffe & b)} onClick={() => toggle('naehrstoffe', b)}>
                    {t}
                  </Chip>
                ))}
              </div>
            </div>
          </div>
        )}
        <button className="text-stone-500 underline" onClick={() => onStandort({ ...LEERER_STANDORT })}>
          Standort zurücksetzen
        </button>
      </div>

      <div className="mt-2 flex-1 overflow-y-auto rounded border border-stone-200 bg-white">
        {!bereit && <p className="p-3 text-stone-500">Wähle mindestens Licht und Bodenfeuchte, dann erscheinen hier Vorschläge für jede Gruppe.</p>}
        {bereit && liste.size === 0 && <p className="p-3 text-stone-500">Keine passenden Pflanzen. Lockere eine Bedingung (z. B. max. Höhe oder Farbkonzept).</p>}
        {bereit && projekt.farbkonzept && (
          <p className="border-b border-stone-100 bg-stone-50 px-2 py-1 text-stone-600">Nur Pflanzen im Farbkonzept «{projekt.farbkonzept.vorlage}».</p>
        )}
        {ASSISTENT_GRUPPEN.filter((g) => liste.has(g)).map((g) => (
          <div key={g}>
            <div className="sticky top-0 border-y border-stone-200 bg-stone-100 px-2 py-1 font-semibold">{g}</div>
            <ul className="divide-y divide-stone-100">
              {liste.get(g)!.map((v: Vorschlag) => {
                const f = bluetenFarbe(v.pflanze.bluetenfarben)
                return (
                  <li key={v.pflanze.id} className="flex items-start gap-2 px-2 py-1.5">
                    <span className="mt-1 inline-block h-3 w-3 shrink-0 rounded-full border border-stone-300" style={{ background: f ? `#${f.hex}` : 'transparent' }} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm">
                        <i>{v.pflanze.botanisch}</i> {v.pflanze.sorte}
                      </div>
                      <div className="truncate text-stone-500">
                        {[v.pflanze.deutsch, formatHoehe(v.pflanze.hoeheVon, v.pflanze.hoeheBis), formatBluetezeit(v.pflanze.bluete)].filter(Boolean).join(' · ')}
                      </div>
                      <div className="text-emerald-800">{v.gruende.join(' · ')}</div>
                    </div>
                    <button className="shrink-0 rounded px-2 text-lg leading-6 text-emerald-700 hover:bg-emerald-50" title={`Als ${g} hinzufügen`} onClick={() => onHinzufuegen(v.pflanze, g)}>
                      +
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
        {bereit && liste.size > 0 && (
          <button className="m-2 text-emerald-800 underline" onClick={() => setAnzahl(anzahl + 6)}>
            Mehr Vorschläge
          </button>
        )}
      </div>
    </section>
  )
}
