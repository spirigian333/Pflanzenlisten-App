import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { neuesProjekt, type Position, type Projekt } from '../src/lib/model'
import { erzeugeVwPaket, leseVwMengen, vwAbgleich, vwMengenUebernehmen, vwScriptEinfuegen, vwScriptMengen, vwSymbolName } from '../src/lib/vectorworks'
import { stueck } from '../src/lib/berechnung'

function pos(id: string, kuerzel: string, x: Partial<Position> = {}): Position {
  return { id, plantId: 1, kuerzel, gruppe: 'Begleitstauden', bereich: '', mengenmodus: 'flaeche', flaecheM2: 10, stkProM2: 4, angebot: { lieferant: '', qualitaet: 'P9', quelle: 'manuell' }, ...x }
}

function projekt(): Projekt {
  return {
    ...neuesProjekt('Staudenplatz «Süd»'),
    positionen: [pos('a', 'Ge'), pos('b', 'Sa n'), pos('c', 'Ge'), pos('d', "X'y", { mengenmodus: 'stueck', stueckDirekt: 3 })],
    plan: {
      raster: 0.1,
      durchmesser: {},
      beete: [{ id: 'b1', name: 'Beet 1', punkte: [[0, 0], [4, 0], [4, 3], [0, 3]] }],
      pflanzen: [
        { id: '1', posId: 'a', x: 1, y: 1 },
        { id: '2', posId: 'a', x: 1.5, y: 1 },
        { id: '3', posId: 'b', x: 2, y: 2 },
        { id: '4', posId: 'c', x: 3, y: 2 },
      ],
    },
  }
}

const info = (p: Position) => ({ botanisch: `Planta ${p.kuerzel}`, deutsch: 'Pflanze', d: 0.4, farbe: 'F27BB0' })

function python(...scripts: string[]) {
  const dir = mkdtempSync(path.join(tmpdir(), 'vw-'))
  const pfade = scripts.map((s, i) => {
    const p = path.join(dir, `s${i}.py`)
    writeFileSync(p, s, 'utf8')
    return p
  })
  const out = execFileSync('python3', ['-I', path.join(__dirname, 'vectorworks', 'laufe.py'), ...pfade], { encoding: 'utf8' })
  return JSON.parse(out.trim().split("\n").at(-1)!)
}

describe('Vectorworks-Paket', () => {
  it('macht eindeutige, kriteriensichere Symbolnamen', () => {
    expect(vwSymbolName('Sa n')).toBe('Pfl_Sa_n')
    expect(vwSymbolName("X'y")).toBe('Pfl_X_y')
    const p = erzeugeVwPaket(projekt(), info)
    expect(p.zeilen.map((z) => z.symbol)).toEqual(['Pfl_Ge', 'Pfl_Sa_n', 'Pfl_Ge_2', 'Pfl_X_y'])
    expect(p.pflanzen.map((x) => x.symbol)).toEqual(['Pfl_Ge', 'Pfl_Ge', 'Pfl_Sa_n', 'Pfl_Ge_2'])
    expect(p.zeilen[0].mengeApp).toBe(40)
  })

  it('Script legt Symbole, Legende, Arbeitsblatt und Plan an (Meter → mm) und doppelt beim zweiten Lauf nichts', () => {
    const paket = erzeugeVwPaket(projekt(), info)
    const r = python(vwScriptEinfuegen(paket), vwScriptEinfuegen(paket))
    expect(r.symbole).toEqual(['Pfl_Ge', 'Pfl_Ge_2', 'Pfl_Sa_n', 'Pfl_X_y'])
    const syms = r.objekte.filter((o: { typ: string }) => o.typ === 'symbol')
    expect(syms).toHaveLength(4)
    expect(syms[0].p).toEqual([1000, 1000])
    expect(syms[0].ebene).toBe('Pflanzen (App)')
    expect(r.objekte.filter((o: { typ: string }) => o.typ === 'poly')).toHaveLength(1)
    const ws = r.arbeitsblaetter['Pflanzenliste (App)']
    expect(ws.r).toBe(5)
    expect(ws.zellen['1,6']).toBe('Anzahl Plan')
    expect(ws.zellen['2,6']).toBe("=COUNT((S='Pfl_Ge'))")
    expect(ws.zellen['5,7']).toBe('3')
    expect(ws.bild).not.toBeNull()
    expect(r.ergebnisse[0].symbole_neu).toHaveLength(4)
    expect(r.ergebnisse[1].symbole_vorhanden).toHaveLength(4)
    expect(r.ergebnisse[1].pflanzen).toBe(0)
    expect(r.ergebnisse[1].hinweise.length).toBe(2)
  })

  it('zählt Mengen, schreibt die Datei und übernimmt sie in die Liste', () => {
    const pr = projekt()
    const datei = path.join(mkdtempSync(path.join(tmpdir(), 'vwm-')), 'sub', 'mengen.json')
    const paket = { ...erzeugeVwPaket(pr, info), mengenDatei: datei }
    const r = python(vwScriptEinfuegen(paket), vwScriptMengen(paket))
    expect(r.ergebnisse[1].gespeichert).toBe(datei)
    const m = leseVwMengen(readFileSync(datei, 'utf8'))
    expect(m.projektId).toBe(pr.id)
    expect(m.mengen.map((x) => x.anzahl)).toEqual([2, 1, 1, 0])
    const a = vwAbgleich(pr, m)
    expect(a.find((x) => x.posId === 'a')).toMatchObject({ alt: 40, neu: 2 })
    const neu = vwMengenUebernehmen(pr, a, new Set(['a', 'b']))
    expect(stueck(neu.positionen[0])).toBe(2)
    expect(neu.positionen[0].mengenmodus).toBe('stueck')
    expect(stueck(neu.positionen[2])).toBe(40) // nicht gewählt
  })

  it('lehnt fremde Dateien ab', () => {
    expect(() => leseVwMengen('{"a":1}')).toThrow()
    expect(() => leseVwMengen('kein json')).toThrow()
  })
})

describe('Brücke zum Vectorworks-MCP (nachgebaute Palette)', () => {
  it('legt einen Auftrag ab, wartet auf die Antwort und meldet geschlossene Palette', async () => {
    const { mkdirSync, readdirSync, rmSync } = await import('node:fs')
    const appdata = mkdtempSync(path.join(tmpdir(), 'appdata-'))
    const plug = path.join(appdata, 'Nemetschek', 'Vectorworks', '2026', 'Plug-ins', 'VW-MCP')
    mkdirSync(path.join(plug, 'ipc', 'jobs'), { recursive: true })
    mkdirSync(path.join(plug, 'ipc', 'results'), { recursive: true })
    const alt = process.env.APPDATA
    process.env.APPDATA = appdata
    const { brueckeStatus, fuehreAus, bericht } = await import('../server/vectorworks')
    try {
      expect((await brueckeStatus()).lebt).toBe(false)
      await expect(fuehreAus('x = 1')).rejects.toThrow(/Palette/)
      writeFileSync(path.join(plug, 'ipc', 'native.alive'), `${Date.now() / 1000} 0`)
      // Palette nachbauen: Auftrag abholen, Script mit der vs-Nachbildung ausführen, Antwort schreiben
      const pumpe = setInterval(() => {
        writeFileSync(path.join(plug, 'ipc', 'native.alive'), `${Date.now() / 1000} 0`)
        for (const f of readdirSync(path.join(plug, 'ipc', 'jobs')).filter((n) => n.endsWith('.json'))) {
          const job = JSON.parse(readFileSync(path.join(plug, 'ipc', 'jobs', f), 'utf8'))
          rmSync(path.join(plug, 'ipc', 'jobs', f))
          const r = python(job.params.code)
          writeFileSync(path.join(plug, 'ipc', 'results', job._cid + '.json'), JSON.stringify({ success: true, result: JSON.stringify(r.ergebnisse[0]) }))
        }
      }, 50)
      try {
        const antwort = await fuehreAus(vwScriptEinfuegen(erzeugeVwPaket(projekt(), info)))
        expect((bericht(antwort) as { symbole_neu: string[] }).symbole_neu).toHaveLength(4)
      } finally {
        clearInterval(pumpe)
      }
    } finally {
      process.env.APPDATA = alt
    }
  })
})
