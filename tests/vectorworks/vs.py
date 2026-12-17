# Nachbildung des Vectorworks-Moduls «vs» für Tests: merkt sich Objekte und prüft Argumente grob.
import re

UNITS_PER_INCH = 25.4  # Dokument in mm
objekte = []      # dicts: typ, ebene, klasse, symbol, ...
symbole = {}      # name -> Inhalt
arbeitsblaetter = {}
_ebene = None
_klasse = None
_sym = None
_poly = None
_poly_zu = False
_pos = (0, 0)
_neu = None
aufrufe = []

class H:
    def __init__(self, o): self.o = o

def _add(o):
    global _neu
    o.setdefault("ebene", _ebene); o.setdefault("klasse", _klasse)
    (symbole[_sym] if _sym else objekte).append(o)
    _neu = H(o)
    return _neu

def GetUnits(): return (1, 0, 0, UNITS_PER_INCH, "mm", "m2")
def GetTypeN(h): return 0 if h is None else 1
def GetObject(name):
    if name in symbole: return H({"typ": "symdef"})
    if name in arbeitsblaetter: return arbeitsblaetter[name]["h"]
    return None
def Layer(name):
    global _ebene; assert isinstance(name, str); _ebene = name
def NameClass(name):
    global _klasse; _klasse = name
def BeginSym(name):
    global _sym; assert _sym is None; symbole[name] = []; _sym = name
def EndSym():
    global _sym; assert _sym; _sym = None
def Oval(a, b):
    assert len(a) == 2 and len(b) == 2; _add({"typ": "oval", "a": a, "b": b})
def LNewObj(): return _neu
def SetFPat(h, p): assert isinstance(h, H)
def SetFillBack(h, c): assert isinstance(h, H) and len(c) == 3 and all(0 <= x <= 65535 for x in c)
def SetPenFore(h, c): assert isinstance(h, H) and len(c) == 3
def TextJust(j): assert j in (1, 2, 3)
def TextVerticalAlign(v): assert 1 <= v <= 5
def MoveTo(x, y=None):
    global _pos; _pos = (x, y)
def CreateText(t): assert isinstance(t, str); _add({"typ": "text", "text": t, "pos": _pos})
def ClosePoly():
    global _poly_zu; _poly_zu = True
def BeginPoly():
    global _poly; _poly = []
def AddPoint(p):
    assert len(p) == 2; _poly.append(p)
def EndPoly():
    global _poly, _poly_zu
    _add({"typ": "poly", "punkte": _poly, "zu": _poly_zu}); _poly = None; _poly_zu = False
def Symbol(name, p, rot):
    assert name in symbole, name
    _add({"typ": "symbol", "symbol": name, "p": p})
def Count(kriterium):
    aufrufe.append(kriterium)
    m = re.fullmatch(r"\(S='([^']*)'\)", kriterium)
    if m: return sum(1 for o in objekte if o["typ"] == "symbol" and o["symbol"] == m.group(1))
    m = re.fullmatch(r"\(L='([^']*)'\)", kriterium)
    if m: return sum(1 for o in objekte if o["ebene"] == m.group(1))
    raise ValueError("Kriterium unbekannt: " + kriterium)
def CreateWS(name, r, c):
    h = H({"typ": "ws"}); arbeitsblaetter[name] = {"h": h, "zellen": {}, "r": r, "c": c, "bild": None}; return h
def _ws(h):
    return next(w for w in arbeitsblaetter.values() if w["h"] is h)
def GetWSRowColumnCount(h): w = _ws(h); return (w["r"], w["c"])
def DeleteWSRows(h, start, n): _ws(h)["r"] -= n
def InsertWSRows(h, vor, n): _ws(h)["r"] += n
def InsertWSColumns(h, vor, n): _ws(h)["c"] += n
def SetWSCellFormulaN(h, r1, c1, r2, c2, f):
    w = _ws(h); assert r1 == r2 and c1 == c2 and 1 <= r1 <= w["r"] and 1 <= c1 <= w["c"], (r1, c1, w["r"], w["c"])
    w["zellen"][(r1, c1)] = f
def RecalculateWS(h): pass
def CreateWSImage(h, p): _ws(h)["bild"] = p
def ReDrawAll(): pass
def GetFName(): return "Test.vwx"
