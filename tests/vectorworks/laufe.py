# Führt ein erzeugtes Script mit der vs-Nachbildung aus und gibt den Zustand als JSON aus.
# Aufruf: python3 -I laufe.py <script> [<script> ...]
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vs
ergebnisse = []
for pfad in sys.argv[1:]:
    g = {"__name__": "__main__"}
    exec(open(pfad, encoding="utf-8").read(), g)
    ergebnisse.append(json.loads(g["__result__"]))
print(json.dumps({
    "ergebnisse": ergebnisse,
    "symbole": sorted(vs.symbole),
    "objekte": vs.objekte,
    "arbeitsblaetter": {k: {"r": v["r"], "c": v["c"], "bild": v["bild"], "zellen": {f"{a},{b}": z for (a, b), z in v["zellen"].items()}} for k, v in vs.arbeitsblaetter.items()},
}, ensure_ascii=False, default=lambda o: None))
