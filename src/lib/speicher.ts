// Projekte lokal im Browser speichern (IndexedDB) und als JSON austauschen.
import { createStore, del, get, set, values } from 'idb-keyval'
import type { Projekt } from './model'

const store = createStore('pflanzenliste', 'projekte')

export async function ladeProjekte(): Promise<Projekt[]> {
  const alle = (await values(store)) as Projekt[]
  return alle.sort((a, b) => b.geaendert.localeCompare(a.geaendert))
}

export async function ladeProjekt(id: string): Promise<Projekt | undefined> {
  return get(id, store)
}

export async function speichereProjekt(p: Projekt): Promise<void> {
  await set(p.id, { ...p, geaendert: new Date().toISOString() }, store)
}

export async function loescheProjekt(id: string): Promise<void> {
  await del(id, store)
}

export function projektAlsJson(p: Projekt): string {
  return JSON.stringify({ format: 'pflanzenliste', version: 1, projekt: p }, null, 2)
}

export function projektAusJson(text: string): Projekt {
  const d = JSON.parse(text)
  const p = d?.format === 'pflanzenliste' ? d.projekt : d
  if (!p || typeof p !== 'object' || !Array.isArray(p.positionen) || typeof p.name !== 'string') {
    throw new Error('Keine gültige Projektdatei')
  }
  return p as Projekt
}

export function herunterladen(daten: BlobPart, dateiname: string, typ: string) {
  const url = URL.createObjectURL(new Blob([daten], { type: typ }))
  const a = document.createElement('a')
  a.href = url
  a.download = dateiname
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
