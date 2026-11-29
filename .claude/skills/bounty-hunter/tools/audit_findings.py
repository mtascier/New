#!/usr/bin/env python3
"""Extract findings from audit report PDFs/TXTs and answer "is this already known?".

Usage:
  audit_findings.py <dir>                    # table: report | id | title | status
  audit_findings.py <dir> --search "expiresAt" --search "onlyPool"
Needs pdftotext (poppler-utils). Handles Sherlock ("Issue M-3: ...") and Zellic ("3.2. Title") layouts,
plus generic "[H-01]" / "H-01" headings.
"""
import argparse, os, re, subprocess

HEAD_PATTERNS = [
    re.compile(r"^\s*Issue\s+([HMLC]-\d+):\s*(.+)$"),          # Sherlock
    re.compile(r"^\s*(3\.\d+)\.?\s{1,6}([A-Z].{10,})$"),        # Zellic body/TOC
    re.compile(r"^\s*\[?([HMLC]-?\d{1,2})\]?[:.]\s+(.+)$"),     # C4 / generic
    re.compile(r"^\s*(\d+\.\d+\.\d+)\s+([A-Z][^.]{12,}?)(?:\s*\.(?:\s*\.){2,}.*)?$"),  # Cyfrin TOC "8.1.1 Title . . . 16"
]
STATUS = re.compile(r"ACKNOWLEDGED|WON'?T FIX|FIXED|RESOLVED|acknowledged|won't be fixed", re.I)


def to_text(path, cache):
    if path.endswith(".txt"):
        return open(path, errors="ignore").read()
    out = os.path.join(cache, os.path.basename(path) + ".txt")
    if not os.path.exists(out):
        subprocess.run(["pdftotext", "-layout", path, out], capture_output=True)
    return open(out, errors="ignore").read() if os.path.exists(out) else ""


def findings(text):
    lines = text.split("\n")
    seen, res = set(), []
    for i, l in enumerate(lines):
        for p in HEAD_PATTERNS:
            m = p.match(l)
            if not m:
                continue
            fid, title = m.group(1), m.group(2).strip()
            # join wrapped title lines
            j = i + 1
            while j < len(lines) and lines[j].strip() and len(title) < 140 and not lines[j].strip().startswith(("Source", "Target", "Summary")):
                if re.match(r"^\s*(Source|Found by|Category|Target)", lines[j]):
                    break
                title += " " + lines[j].strip(); j += 1
                if title.endswith((".", "]")):
                    break
            title = re.sub(r"\s+\d+$", "", title)[:160]
            ctx = " ".join(lines[i:i + 60])
            st = STATUS.search(title) or STATUS.search(ctx)
            key = (fid, title[:40])
            if key not in seen:
                seen.add(key)
                res.append((fid, title, st.group(0).upper() if st else "?"))
            break
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dir")
    ap.add_argument("--search", action="append", default=[])
    a = ap.parse_args()
    cache = os.path.join(a.dir, ".txtcache"); os.makedirs(cache, exist_ok=True)
    docs = []
    for root, _, fs in os.walk(a.dir):
        if ".txtcache" in root:
            continue
        for f in fs:
            if f.lower().endswith((".pdf", ".txt", ".md")):
                p = os.path.join(root, f)
                docs.append((p, to_text(p, cache)))
    if a.search:
        for kw in a.search:
            print(f"### '{kw}'")
            for p, t in docs:
                for n, l in enumerate(t.split("\n")):
                    if kw.lower() in l.lower():
                        print(f"  {os.path.basename(p)}:{n+1}: {l.strip()[:160]}")
        return
    for p, t in docs:
        fs = findings(t)
        if not fs:
            continue
        print(f"\n## {os.path.basename(p)}")
        for fid, title, st in fs:
            print(f"| {fid} | {title} | {st} |")


if __name__ == "__main__":
    main()
