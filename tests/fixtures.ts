// Kleine Testdaten im Format von iGarten (nur die für die Tests nötigen Felder).
// Es sind keine kopierten Originaldatensätze, sondern nachgebildete Beispiele.
import type { Codes, RohPflanze } from '../src/lib/igarten'

const basis = {
  sorte: '',
  gattungsynonym: '',
  artsynonym: '',
  synonym2gattung: '',
  synonym2art: '',
  synonym2sorte: '',
  synonym3gattung: '',
  synonym3art: '',
  synonym3sorte: '',
  sortesynonym: '',
  trivial2: '',
  trivial3: '',
  belaubung: 1,
  blattfarbebeginn: 0,
  blattfarbeende: 0,
  bluetenfarbesorten: 0,
  invasiv: 0,
  giftigkeit: 1,
  heimisch: 0,
  wuchsgruppe: 0,
  geselligkeit: 0,
  lebensbereich1: 0,
  untergruppe: 0,
}

export const ROH: RohPflanze[] = [
  { ...basis, id: 601, gattung: 'Calamagrostis', art: 'x acutiflora', sorte: " 'Karl Foerster'", trivial1: 'Gartensandrohr', hoeheminimal: '1.3', hoehemaximal: '1.5', bluetebeginn: 7, blueteende: 8, bluetenfarbe: 128, bluetenfarbesorten: 128, lichtbedarf: 1, feuchtigkeit1: 3, pflanzengruppe: 1, untergruppe: 2 | 32768, geselligkeit: 1, pflanzabstand: 100 },
  { ...basis, id: 291, gattung: 'Nepeta', art: 'x faassenii', trivial1: 'Katzenminze', gattungsynonym: 'Nepeta', artsynonym: 'mussinii', hoeheminimal: '0.3', hoehemaximal: '0.5', bluetebeginn: 6, blueteende: 9, bluetenfarbe: 64, lichtbedarf: 1, feuchtigkeit1: 3, pflanzengruppe: 1, untergruppe: 1, geselligkeit: 2, lebensbereich1: 4 | 8, pflanzabstand: 30, bluetenform: 32, pflege: '[pflanzen]: in [durchlässig]en [Boden]|Pflege: Alle 2 bis 4 Jahre [Teilen]. Bei Bedarf [Remontierschnitt]. [Pflegerückschnitt] vor dem [Austrieb]|Vermehrung: [Teilen], auch [Aussaat]', images: [{ file: 'nf_bluete.png', legend: '', prio: '', type: 'bluete' }, { file: 'nf_habitus.png', legend: '', prio: 1, type: 'habitus' }, { file: 'nf_blatt.png', legend: 'Oberseite', prio: 1, type: 'blatt' }] },
  { ...basis, id: 284, gattung: 'Geranium', art: 'macrorrhizum', trivial1: 'Storchschnabel', trivial2: 'Felsen-Storchschnabel', hoeheminimal: '0.2', hoehemaximal: '0.3', bluetebeginn: 5, blueteende: 7, bluetenfarbe: 16, lichtbedarf: 3, feuchtigkeit1: 3, pflanzengruppe: 1, untergruppe: 1, geselligkeit: 4, lebensbereich1: 2 | 4, belaubung: 2, blattfarbebeginn: 1, blattfarbeende: 12, heimisch: 16, pflanzabstand: 30, winterhaertezone: 4, winterhaertezonebis: 9 },
  { ...basis, id: 176, gattung: 'Galanthus', art: 'nivalis', trivial1: 'Schneeglöckchen', hoeheminimal: '', hoehemaximal: '0.15', bluetebeginn: 2, blueteende: 3, bluetenfarbe: 2, lichtbedarf: 3, feuchtigkeit1: 2, pflanzengruppe: 1, untergruppe: 8, giftigkeit: 64, heimisch: 1, pflanzabstand: 10 },
  { ...basis, id: 197, gattung: 'Acer', art: 'campestre', trivial1: 'Feld-Ahorn', hoeheminimal: 10, hoehemaximal: 15, bluetebeginn: 5, blueteende: 5, bluetenfarbe: 512, lichtbedarf: 3, feuchtigkeit1: 3, pflanzengruppe: 4, untergruppe: 512, wuchsgruppe: 4, heimisch: 1 | 4 | 16, pflanzabstand: '' },
  { ...basis, id: 211, pflege: 'Pflege: Jährlich [auslichten] (Nov – Feb) oder als [geschnittene Hecke].', fruchtschmuck: 1, fruchtbeginn: 9, fruchtende: 10, gattung: 'Corylus', art: 'avellana', trivial1: 'Haselnuss', hoeheminimal: 4, hoehemaximal: 5, bluetebeginn: 2, blueteende: 3, bluetenfarbe: 4, lichtbedarf: 3, feuchtigkeit1: 2, pflanzengruppe: 4, untergruppe: 512, wuchsgruppe: 8, heimisch: 1, pflanzabstand: '' },
  { ...basis, id: 380, gattung: 'Aria', art: 'edulis', trivial1: 'Mehlbeere', gattungsynonym: 'Sorbus', artsynonym: 'aria', hoeheminimal: 6, hoehemaximal: 18, bluetebeginn: 5, blueteende: 6, bluetenfarbe: 2, lichtbedarf: 3, feuchtigkeit1: 1 | 2, pflanzengruppe: 4, untergruppe: 512, wuchsgruppe: 4, heimisch: 1, pflanzabstand: '' },
  { ...basis, id: 123, gattung: 'Eriocapitella', art: 'japonica', trivial1: 'Herbst-Anemone', gattungsynonym: 'Anemone', artsynonym: 'hupehensis', synonym2gattung: 'Anemone', synonym2art: 'x hybrida', hoeheminimal: '0.6', hoehemaximal: '1.2', bluetebeginn: 8, blueteende: 10, bluetenfarbe: 2 | 64, lichtbedarf: 2, feuchtigkeit1: 2, pflanzengruppe: 1, untergruppe: 1, geselligkeit: 2, pflanzabstand: 35 },
  { ...basis, id: 900, gattung: 'Testia', art: 'invasiva', trivial1: 'Testpflanze', hoehemaximal: '0.5', bluetebeginn: 11, blueteende: 2, bluetenfarbe: 4, lichtbedarf: 1, feuchtigkeit1: 2, pflanzengruppe: 1, invasiv: 2, pflanzabstand: 40 },
]

export const CODES: Codes = {
  lichtbedarf: { type: 'bitmap', title: 'Lichtbedarf', selections: { '1': 'sonnig', '2': 'halbschattig', '4': 'schattig' } },
  feuchtigkeit1: { type: 'bitmap', title: 'Feuchtigkeit', selections: { '1': 'trocken', '2': 'frisch', '4': 'feucht', '8': 'nass', '16': 'Flachwasser', '32': 'Schwimmblattzone' } },
  lebensbereich1: { type: 'bitmap', title: 'Lebensbereich Stauden', selections: { '1': 'Gehölz (G)', '2': 'Gehölzrand (GR)', '4': 'Freiflächen (Fr)', '8': 'Freiflächen mit Beetstaudencharakter (Frb)' } },
  winterhaertezone: { type: 'sequence', title: 'Winterhärtezone', selections: { '4': '4', '9': '9' } },
}
