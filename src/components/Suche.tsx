import { useMemo, useState } from 'react'
import type MiniSearch from 'minisearch'
import { KLASSE_NAME, KLASSE_ZU_FARBE, farbeNachName } from '../lib/farben'
import { FEUCHTE, LICHT, MONATE, formatBluetezeit, formatHoehe, type Codes, type Kategorie, type Pflanze } from '../lib/igarten'
import type { Farbkonzept } from '../lib/model'
import { LEERER_FILTER, suche, type Filter } from '../lib/suche'
import { ZahlFeld } from './Felder'

const KATEGORIEN: [Kategorie | '', string][] = [
  ['', 'Alle'],
  ['stauden', 'Stauden'],
  ['gehoelze', 'Gehölze'],
  ['graeser', 'Gräser'],
  ['zwiebeln', 'Zwiebeln'],
  ['wasser', 'Wasserpflanzen'],
]

function Chip({ aktiv, onClick, children }: { aktiv: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`chip rounded-full border px-2 py-0.5 text-xs ${aktiv ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-stone-300 bg-white hover:bg-stone-100'}`}
    >
      {children}
    </button>
  )
}

export default function Suche({
  index,
  pflanzen,
  codes,
  imProjekt,
  farbkonzept,
  onHinzufuegen,
}: {
  index: MiniSearch<Pflanze>
  pflanzen: Map<number, Pflanze>
  codes: Codes
  imProjekt: Set<number>
  farbkonzept?: Farbkonzept
  onHinzufuegen: (p: Pflanze) => void
}) {
  const [f, setF] = useState<Filter>(LEERER_FILTER)
  const [mehr, setMehr] = useState(false)
  const [detail, setDetail] = useState<number>()
  const set = (x: Partial<Filter>) => setF((alt) => ({ ...alt, ...x }))
  const toggle = (feld: 'licht' | 'feuchte' | 'lebensbereich', bit: number) => set({ [feld]: f[feld] ^ bit })

  const treffer = useMemo(() => suche(index, pflanzen, f, 80, farbkonzept), [index, pflanzen, f, farbkonzept])
  const lebensbereiche = Object.entries(codes.lebensbereich1?.selections ?? {}).map(([b, t]) => [Number(b), t] as const)
  const aktiveFilter = f.licht || f.feuchte || f.lebensbereich || f.nurHeimisch || f.bluehtIm || f.farbe || f.maxHoehe || f.ohneGiftig

  return (
    <section className="flex h-full flex-col">
      <input
        className="feld w-full"
        placeholder="Suche: botanisch, deutsch oder Synonym"
        value={f.text}
        onChange={(e) => set({ text: e.target.value })}
        autoFocus
      />
      <div className="mt-2 flex flex-wrap gap-1">
        {KATEGORIEN.map(([k, t]) => (
          <Chip key={k} aktiv={(f.kategorie ?? '') === k} onClick={() => set({ kategorie: k || undefined })}>
            {t}
          </Chip>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {Object.entries(LICHT).map(([t, b]) => (
          <Chip key={t} aktiv={!!(f.licht & b)} onClick={() => toggle('licht', b)}>
            {t}
          </Chip>
        ))}
        <span className="mx-1 border-l border-stone-300" />
        {(['trocken', 'frisch', 'feucht', 'nass'] as const).map((t) => (
          <Chip key={t} aktiv={!!(f.feuchte & FEUCHTE[t])} onClick={() => toggle('feuchte', FEUCHTE[t])}>
            {t}
          </Chip>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {farbkonzept ? (
          <Chip aktiv={!!f.passtKonzept} onClick={() => set({ passtKonzept: !f.passtKonzept })}>
            🎨 Passt zum Farbkonzept «{farbkonzept.vorlage}»
          </Chip>
        ) : (
          <span className="text-xs text-stone-400" title="Farbkonzept unter dem Blütenkalender wählen">
            🎨 Passt zum Farbkonzept (zuerst unten ein Farbkonzept wählen)
          </span>
        )}
      </div>
      <button className="mt-2 self-start text-xs text-emerald-800 underline" onClick={() => setMehr(!mehr)}>
        {mehr ? 'Weniger Filter' : 'Weitere Filter'}
        {aktiveFilter ? ' (aktiv)' : ''}
      </button>
      {mehr && (
        <div className="mt-2 space-y-2 rounded border border-stone-200 bg-stone-50 p-2 text-xs">
          <div>
            <div className="mb-1 font-medium">Lebensbereich</div>
            <div className="flex flex-wrap gap-1">
              {lebensbereiche.map(([b, t]) => (
                <Chip key={b} aktiv={!!(f.lebensbereich & b)} onClick={() => toggle('lebensbereich', b)}>
                  {t}
                </Chip>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1">
              Blüht im
              <select className="feld py-0.5" value={f.bluehtIm ?? ''} onChange={(e) => set({ bluehtIm: Number(e.target.value) || undefined })}>
                <option value="">–</option>
                {MONATE.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1">
              Farbe
              <select className="feld py-0.5" value={f.farbe} onChange={(e) => set({ farbe: Number(e.target.value) })}>
                <option value={0}>–</option>
                {Object.entries(KLASSE_NAME).map(([b, t]) => (
                  <option key={b} value={b}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1">
              max. Höhe
              <ZahlFeld className="w-14 py-0.5" wert={f.maxHoehe} onWert={(n) => set({ maxHoehe: n })} placeholder="m" />m
            </label>
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={f.nurHeimisch} onChange={(e) => set({ nurHeimisch: e.target.checked })} /> nur einheimisch (CH)
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={f.ohneGiftig} onChange={(e) => set({ ohneGiftig: e.target.checked })} /> ohne giftige
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={!f.ohneInvasiv} onChange={(e) => set({ ohneInvasiv: !e.target.checked })} /> invasive zeigen
            </label>
          </div>
          <button className="text-emerald-800 underline" onClick={() => setF({ ...LEERER_FILTER, text: f.text })}>
            Filter zurücksetzen
          </button>
        </div>
      )}

      <div className="mt-2 text-xs text-stone-500">{treffer.length >= 80 ? 'Mehr als 80 Treffer, bitte eingrenzen' : `${treffer.length} Treffer`}</div>
      <ul className="mt-1 flex-1 divide-y divide-stone-100 overflow-y-auto karte">
        {treffer.map((p) => {
          const drin = imProjekt.has(p.id)
          const farbe = farbeNachName(KLASSE_ZU_FARBE[p.bluetenfarben.find((b) => b !== 1) ?? p.bluetenfarben[0]])
          return (
            <li key={p.id} className="px-2 py-1.5">
              <div className="flex items-start gap-2">
                <span
                  className="mt-1 inline-block h-3 w-3 shrink-0 rounded-full border border-stone-300"
                  style={{ background: farbe ? `#${farbe.hex}` : 'transparent' }}
                />
                <button className="min-w-0 flex-1 text-left" onClick={() => setDetail(detail === p.id ? undefined : p.id)}>
                  <div className="truncate text-sm">
                    <i>{p.botanisch}</i> {p.sorte}
                  </div>
                  <div className="truncate text-xs text-stone-500">
                    {p.deutsch}
                    {p.synonyme.length > 0 && <> · syn. {p.synonyme[0]}</>}
                  </div>
                </button>
                <button
                  className={`plus-knopf shrink-0 rounded-md px-2 text-lg leading-6 ${drin ? 'text-stone-400' : 'text-emerald-700 hover:bg-emerald-50'}`}
                  title={drin ? 'Bereits in der Liste (nochmals hinzufügen)' : 'Zur Liste hinzufügen'}
                  onClick={() => onHinzufuegen(p)}
                >
                  <span key={drin ? 'drin' : 'neu'} className={`inline-block ${drin ? 'haken' : ''}`}>
                    {drin ? '✓' : '+'}
                  </span>
                </button>
              </div>
              {detail === p.id && (
                <div className="erscheinen">
                  <Steckbrief p={p} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Steckbrief({ p }: { p: Pflanze }) {
  const licht = Object.entries(LICHT).filter(([, b]) => p.licht & b).map(([t]) => t)
  const feuchte = Object.entries(FEUCHTE).filter(([, b]) => p.feuchte & b).map(([t]) => t)
  return (
    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 rounded bg-stone-50 p-2 text-xs">
      <dt className="text-stone-500">Höhe</dt>
      <dd>{formatHoehe(p.hoeheVon, p.hoeheBis) || '–'}</dd>
      <dt className="text-stone-500">Blüte</dt>
      <dd>
        {formatBluetezeit(p.bluete) || '–'}, {p.bluetenfarben.map((b) => KLASSE_NAME[b]).join(', ')}
      </dd>
      <dt className="text-stone-500">Standort</dt>
      <dd>{[...licht, ...feuchte].join(', ') || '–'}</dd>
      <dt className="text-stone-500">Pflanzabstand</dt>
      <dd>{p.pflanzabstandCm ? `${p.pflanzabstandCm} cm (${(10000 / p.pflanzabstandCm ** 2).toFixed(1)}/m²)` : '–'}</dd>
      {p.winterhaerte && (
        <>
          <dt className="text-stone-500">Winterhärte</dt>
          <dd>
            Zone {p.winterhaerte.von}–{p.winterhaerte.bis}
          </dd>
        </>
      )}
      <dt className="text-stone-500">Hinweise</dt>
      <dd>
        {[p.immergruen && 'immergrün', p.heimischCH && 'einheimisch', p.giftig && '⚠ giftig', p.invasiv && '⚠ invasiver Neophyt'].filter(Boolean).join(', ') || '–'}
      </dd>
      <dd className="col-span-2 mt-1">
        <a className="text-emerald-800 underline" href={`https://app.igarten.ch/?plantid=${p.id}`} target="_blank" rel="noreferrer">
          In iGarten öffnen
        </a>
      </dd>
    </dl>
  )
}
