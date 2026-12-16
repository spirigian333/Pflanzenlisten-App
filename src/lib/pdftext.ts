// Text aus einer PDF-Datei im Browser lesen (pdf.js). Die Datei verlässt den Computer dabei nicht.
import { stueckeZuZeilenMitPosition, zeilenAlsText, type PdfStueck } from './pdfzeilen'

export async function pdfAlsText(datei: Blob): Promise<{ text: string; seiten: number }> {
  const pdfjs = await import('pdfjs-dist')
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  }
  const aufgabe = pdfjs.getDocument({ data: new Uint8Array(await datei.arrayBuffer()), verbosity: 0 })
  let doc
  try {
    doc = await aufgabe.promise
  } catch {
    throw new Error('Die PDF-Datei konnte nicht gelesen werden.')
  }
  const seiten: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const seite = await doc.getPage(n)
    const inhalt = await seite.getTextContent()
    const stuecke: PdfStueck[] = []
    for (const it of inhalt.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
      if (!it.str || !it.transform) continue
      stuecke.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width ?? 0, h: it.height || Math.abs(it.transform[3]) || 8 })
    }
    const t = zeilenAlsText(stueckeZuZeilenMitPosition(stuecke)).trim()
    if (t) seiten.push(t)
    seite.cleanup()
  }
  const anzahl = doc.numPages
  await aufgabe.destroy()
  if (!seiten.length) throw new Error('Die PDF-Datei enthält keinen lesbaren Text (vielleicht eingescannt). Mach in diesem Fall einen Screenshot und nimm «Plan (Bild)».')
  return { text: seiten.join('\n\n'), seiten: anzahl }
}
