// KI-Vorschlag aus einem Plan-Screenshot oder einer Liste (Text/PDF) (Claude API von Anthropic).
// Der API-Schlüssel steht nur lokal in der Datei .env (ANTHROPIC_API_KEY=…) und gehört nie ins Repository.
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { GRUPPEN } from '../src/lib/model.js'
import { ANLEITUNG, ANLEITUNG_LISTE, anfrageText } from '../src/lib/ki.js'

export const KI_MODELL = process.env.KI_MODELL || 'claude-opus-5-5'
const AUFWAND = (process.env.KI_AUFWAND || 'medium') as 'low' | 'medium' | 'high'
export const BILD_TYPEN = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

// Preise in USD pro Million Token (Eingabe, Ausgabe), Stand November 2026
const PREISE: [RegExp, number, number][] = [
  [/^claude-opus-5-5/, 4, 20],
  [/^claude-sonnet-5-5/, 2, 10],
  [/^claude-haiku-5-5/, 0.1, 0.5],
]

const KiPflanzeSchema = z.object({
  botanisch: z.string().describe('Botanischer Name, wenn bekannt mit Sorte in einfachen Anführungszeichen, z. B. Salvia nemorosa \'Caradonna\''),
  deutsch: z.string().describe('Deutscher Name, leer wenn keiner bekannt'),
  gruppe: z.enum(GRUPPEN),
  quelle: z.enum(['im Plan', 'Vorschlag']).describe('«im Plan», wenn die Pflanze im Plan oder in der Legende steht; «Vorschlag», wenn du sie vorschlägst'),
  kuerzel: z.string().nullable().describe('Kürzel aus dem Plan, sonst null'),
  bereich: z.string().nullable().describe('Beet oder Bereich im Plan, sonst null'),
  stueck: z.number().nullable().describe('Stückzahl (bei Gehölzen oder wenn im Plan angegeben), sonst null'),
  stkProM2: z.number().nullable().describe('Stück pro m², sonst null'),
  flaecheM2: z.number().nullable().describe('Pflanzfläche in m² (geschätzt aus Massstab oder Massen), sonst null'),
  begruendung: z.string().describe('Kurz: woher die Angabe stammt oder warum die Pflanze passt'),
})

export const KiAntwortSchema = z.object({
  planBeschreibung: z.string().describe('Was auf dem Plan zu sehen ist bzw. was die Liste enthält, 1 bis 3 Sätze'),
  massstab: z.string().nullable().describe('Erkannter Massstab oder Masse, sonst null'),
  pflanzen: z.array(KiPflanzeSchema),
  hinweise: z.array(z.string()).describe('Unsicherheiten, unlesbare Stellen, Annahmen'),
})
export type KiAntwortRoh = z.infer<typeof KiAntwortSchema>

export interface KiAnfrage {
  bild?: string // Base64 ohne Data-URL-Präfix
  mediaType?: (typeof BILD_TYPEN)[number]
  liste?: string // Text der Liste (statt Bild)
  hinweis?: string
  standort?: string
  vorhanden?: string[]
}

export interface KiErgebnis extends KiAntwortRoh {
  modell: string
  kostenUSD?: number
  token: { eingabe: number; ausgabe: number }
}

export class KiFehler extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message)
  }
}

export function kiAktiv(): boolean {
  return !!process.env.ANTHROPIC_API_KEY?.trim()
}

let client: Anthropic | undefined
function holeClient(): Anthropic {
  if (!kiAktiv()) throw new KiFehler('Kein API-Schlüssel: In der Datei .env im App-Ordner ANTHROPIC_API_KEY=… eintragen und die App neu starten.', 400)
  client ??= new Anthropic({ timeout: 5 * 60 * 1000 })
  return client
}

/** Für Tests: eigenen Client einsetzen. */
export function setzeClient(c: Anthropic | undefined) {
  client = c
}

export function kosten(modell: string, eingabe: number, ausgabe: number): number | undefined {
  const p = PREISE.find(([re]) => re.test(modell))
  return p ? (eingabe * p[1] + ausgabe * p[2]) / 1e6 : undefined
}

export async function planVorschlag(a: KiAnfrage): Promise<KiErgebnis> {
  const c = holeClient()
  const text = anfrageText(a)
  const mitListe = !!a.liste?.trim()
  if (!mitListe && (!a.bild || !a.mediaType)) throw new KiFehler('Bild oder Liste fehlt.', 400)

  let antwort
  try {
    antwort = await c.beta.messages.parse({
      model: KI_MODELL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      system: mitListe ? ANLEITUNG_LISTE : ANLEITUNG,
      output_config: { effort: AUFWAND, format: betaZodOutputFormat(KiAntwortSchema) },
      messages: [
        {
          role: 'user',
          content: mitListe
            ? [{ type: 'text', text }]
            : [
                { type: 'image', source: { type: 'base64', media_type: a.mediaType!, data: a.bild! } },
                { type: 'text', text },
              ],
        },
      ],
    })
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new KiFehler('Der API-Schlüssel ist ungültig. Bitte in der Datei .env prüfen.', 401)
    if (e instanceof Anthropic.PermissionDeniedError) throw new KiFehler('Der API-Schlüssel hat keine Berechtigung für dieses Modell.', 403)
    if (e instanceof Anthropic.RateLimitError) throw new KiFehler('Zu viele Anfragen. Bitte eine Minute warten.', 429)
    if (e instanceof Anthropic.BadRequestError) throw new KiFehler(`Anfrage abgelehnt: ${e.message}`, 400)
    if (e instanceof Anthropic.APIError) throw new KiFehler(`Claude API meldet einen Fehler (${e.status ?? 'ohne Status'}): ${e.message}`, 502)
    throw new KiFehler(`Claude API nicht erreichbar: ${(e as Error).message}`, 502)
  }

  if (antwort.stop_reason === 'refusal') throw new KiFehler(mitListe ? 'Claude hat die Anfrage abgelehnt.' : 'Claude hat die Anfrage abgelehnt. Bitte einen anderen Ausschnitt versuchen.', 422)
  if (antwort.stop_reason === 'max_tokens') throw new KiFehler(mitListe ? 'Die Antwort war zu lang. Bitte die Liste in zwei Teilen schicken.' : 'Die Antwort war zu lang. Bitte einen kleineren Ausschnitt des Plans schicken.', 422)
  const daten = antwort.parsed_output
  if (!daten) throw new KiFehler('Die Antwort von Claude konnte nicht gelesen werden. Bitte nochmals versuchen.', 502)

  const eingabe = antwort.usage.input_tokens + (antwort.usage.cache_creation_input_tokens ?? 0) + (antwort.usage.cache_read_input_tokens ?? 0)
  const ausgabe = antwort.usage.output_tokens
  return { ...daten, modell: antwort.model, kostenUSD: kosten(antwort.model, eingabe, ausgabe), token: { eingabe, ausgabe } }
}
