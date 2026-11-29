#!/usr/bin/env python3
"""Code-only diff between two git refs (comments, NatSpec, whitespace stripped).

Usage:
  stripdiff.py <repo> <refA> <refB> [--path contracts] [--show]
  stripdiff.py <repo> --all-tags [--path contracts]      # every tag vs HEAD, smallest delta first

Reports ADDED / REMOVED / CODE-CHANGED .sol files. --show prints the stripped unified diff.
"""
import argparse, difflib, re, subprocess, sys


def git(repo, *args):
    r = subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True)
    return r.stdout


def files(repo, ref, path):
    return {f for f in git(repo, "ls-tree", "-r", "--name-only", ref, path).split() if f.endswith(".sol")}


def stripped(repo, ref, f):
    s = git(repo, "show", f"{ref}:{f}")
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    s = re.sub(r"//[^\n]*", "", s)
    return [re.sub(r"\s+", " ", l).strip() for l in s.split("\n") if l.strip()]


def compare(repo, a, b, path, show=False):
    fa, fb = files(repo, a, path), files(repo, b, path)
    out = []
    for f in sorted(fa | fb):
        if f not in fa:
            out.append(("ADDED", f)); continue
        if f not in fb:
            out.append(("REMOVED", f)); continue
        x, y = stripped(repo, a, f), stripped(repo, b, f)
        if "".join(x).replace(" ", "") != "".join(y).replace(" ", ""):
            out.append(("CODE-CHANGED", f))
            if show:
                for line in difflib.unified_diff(x, y, f"{a}:{f}", f"{b}:{f}", lineterm="", n=1):
                    print(line)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("repo")
    ap.add_argument("refA", nargs="?")
    ap.add_argument("refB", nargs="?", default="HEAD")
    ap.add_argument("--path", default="contracts")
    ap.add_argument("--all-tags", action="store_true")
    ap.add_argument("--show", action="store_true")
    a = ap.parse_args()

    if a.all_tags:
        subprocess.run(["git", "-C", a.repo, "fetch", "-q", "origin", "refs/tags/*:refs/tags/*"], capture_output=True)
        tags = git(a.repo, "tag").split()
        if not tags:
            print("no tags"); return
        rows = []
        for t in tags:
            date = git(a.repo, "log", "-1", "--format=%ad", "--date=short", t).strip()
            rows.append((len(compare(a.repo, t, "HEAD", a.path)), t, date))
        rows.sort()
        print("files-changed  tag  date   (smallest delta = most likely the last audited state)")
        for n, t, d in rows:
            print(f"{n:5d}  {t}  {d}")
        best = rows[0][1]
        print(f"\n== {best} -> HEAD")
        for kind, f in compare(a.repo, best, "HEAD", a.path, a.show):
            print(kind, f)
        return

    if not a.refA:
        ap.error("refA required unless --all-tags")
    res = compare(a.repo, a.refA, a.refB, a.path, a.show)
    for kind, f in res:
        print(kind, f)
    if not res:
        print("no code changes (only comments/format)")


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        sys.exit(0)
