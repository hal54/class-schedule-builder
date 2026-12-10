import openpyxl, sys
def sheet(path, name=None):
    wb = openpyxl.load_workbook(path)
    ws = wb[name] if name else wb.worksheets[0]
    vals = [[c.value for c in r] for r in ws.iter_rows()]
    fills = [[(c.fill.fgColor.rgb if c.fill and c.fill.fill_type else None) for c in r] for r in ws.iter_rows()]
    return wb.sheetnames, vals, fills
def cmp(a, b, name=None, label=""):
    na, va, fa = sheet(a, name); nb, vb, fb = sheet(b, name)
    dv = sum(1 for x, y in zip(va, vb) for p, q in zip(x, y) if p != q) + abs(len(va) - len(vb))
    df = sum(1 for x, y in zip(fa, fb) for p, q in zip(x, y) if p != q)
    print(f"{label}: sheets {na} vs {nb}; value diffs {dv}; fill diffs {df}")
cmp("test/out/A_proof.xlsx", "test/out/B_proof.xlsx", None, "annotated A vs B")
cmp("test/out/A_proof.xlsx", "test/out/B_proof.xlsx", "Change Log", "change log A vs B")
cmp("test/out/A_additions.xlsx", "test/out/B_additions.xlsx", None, "additions A vs B")
cmp("sample/sample-proof.xlsx", "test/out/B_clean.xlsx", None, "sample vs cleared re-export")
