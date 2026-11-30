// Pflanzenkürzel für Plan und CAD, z. B. «Ac ca» (Acer campestre).
// Im Projekt eindeutig: bei Kollision werden mehr Buchstaben genommen, zuletzt eine Ziffer.

function bereinigeArt(art: string): string {
  // Hybridzeichen und Gruppenbezeichnungen überspringen: «x acutiflora» → «acutiflora»
  return art
    .replace(/^[x×]\s+/i, '')
    .replace(/[^A-Za-zÄÖÜäöüß-]/g, '')
    .toLowerCase()
}

function gross(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
}

export function kuerzelKandidaten(gattung: string, art: string, stil: 'normal' | 'kurz' = 'normal'): string[] {
  const g = gattung.replace(/[^A-Za-zÄÖÜäöü]/g, '')
  const a = bereinigeArt(art)
  if (stil === 'kurz') {
    const basis = gross(g.slice(0, 1)) + (a.slice(0, 1) || g.slice(1, 2).toLowerCase())
    return [basis]
  }
  const out: string[] = []
  const g2 = gross(g.slice(0, 2))
  if (!a) {
    out.push(g2, gross(g.slice(0, 3)), gross(g.slice(0, 4)))
    return out
  }
  out.push(`${g2} ${a.slice(0, 2)}`)
  for (let n = 3; n <= Math.min(5, a.length); n++) out.push(`${g2} ${a.slice(0, n)}`)
  for (let n = 3; n <= Math.min(4, g.length); n++) out.push(`${gross(g.slice(0, n))} ${a.slice(0, 2)}`)
  return out
}

/** Erstes freies Kürzel; vergeben = bereits benutzte Kürzel im Projekt. */
export function erzeugeKuerzel(
  gattung: string,
  art: string,
  vergeben: Iterable<string>,
  stil: 'normal' | 'kurz' = 'normal',
): string {
  const belegt = new Set([...vergeben].map((k) => k.toLowerCase()))
  const kandidaten = kuerzelKandidaten(gattung, art, stil)
  for (const k of kandidaten) if (!belegt.has(k.toLowerCase())) return k
  const basis = kandidaten[0]
  for (let i = 2; ; i++) {
    const k = `${basis}${i}`
    if (!belegt.has(k.toLowerCase())) return k
  }
}
