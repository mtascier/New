#!/usr/bin/env python3
"""Our custom risky-pattern scanner for Solidity. High-recall, low-precision: every hit needs manual review.

Usage: pattern_scan.py <contracts-dir> [--foundry-toml path] [--only R1,R5]
Rules encode bug classes that paid (or nearly paid) in real audits. Add new rules when a hunt teaches one.
"""
import argparse, os, re, sys

RULES = {}


def rule(rid, desc):
    def deco(fn):
        RULES[rid] = (desc, fn)
        return fn
    return deco


def strip_comments(s):
    s = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), s, flags=re.S)
    return re.sub(r"//[^\n]*", "", s)


def functions(src):
    """yield (name, header, body, start_line) for each function with a body."""
    for m in re.finditer(r"\bfunction\s+(\w+)\s*\(", src):
        i = src.find("{", m.end())
        semi = src.find(";", m.end())
        if i < 0 or (0 <= semi < i):
            continue
        depth, j = 0, i
        while j < len(src):
            if src[j] == "{": depth += 1
            elif src[j] == "}":
                depth -= 1
                if depth == 0: break
            j += 1
        yield m.group(1), src[m.start():i], src[i:j + 1], src.count("\n", 0, m.start()) + 1


ACCESS_MODS = re.compile(r"\b(only\w+|requiresAuth|auth|whenNotPaused|nonReentrant\w*|initializer)\b")


@rule("R1", "override drops an access/guard modifier that the base virtual function had")
def r1(files):
    base = {}
    for f, src in files.items():
        for name, hdr, _, ln in functions(src):
            if "virtual" in hdr:
                mods = set(ACCESS_MODS.findall(hdr))
                if mods:
                    base.setdefault(name, set()).update(mods)
    for f, src in files.items():
        for name, hdr, _, ln in functions(src):
            if "override" in hdr and name in base:
                missing = base[name] - set(ACCESS_MODS.findall(hdr))
                if missing:
                    yield f, ln, f"{name}() override missing {sorted(missing)} -> check if state keyed by msg.sender (harmless) or shared (bug)"


@rule("R2", "solc TSTORE-poison: `transient` var + delete, compiler 0.8.28-0.8.33 with via_ir")
def r2(files, cfg=None):
    for f, src in files.items():
        tv = re.findall(r"\b\w+\s+transient\s+(\w+)\s*;", src)
        for v in tv:
            for m in re.finditer(rf"\bdelete\s+{v}\b", src):
                yield f, src.count("\n", 0, m.start()) + 1, f"delete on transient '{v}' -> vulnerable if solc 0.8.28-0.8.33 + via_ir and a persistent clear of same value type exists"


@rule("R3", "callback trusts payer/from decoded from caller-supplied data (Sherlock H-1 class)")
def r3(files):
    for f, src in files.items():
        for name, hdr, body, ln in functions(src):
            m = re.search(r"abi\.decode\s*\(\s*(data|callbackData|_data)\s*,\s*\(([^;]*?)\)\s*\)", body)
            if "callback" in name.lower() and m:
                types = m.group(2)
                # only flag if an address (or a struct that may carry one) comes out of caller data
                if re.search(r"\baddress\b|\b[A-Z]\w*\b", types) and re.search(r"\b(payer|from|sender|owner)\b", body):
                    yield f, ln, f"{name}() decodes payer-like field from callback data; must come from transient/storage set by entrypoint"


@rule("R4", "external callback without msg.sender verification")
def r4(files):
    for f, src in files.items():
        for name, hdr, body, ln in functions(src):
            if "callback" in name.lower() and "external" in hdr:
                if not re.search(r"msg\.sender\s*(!=|==)|require\w*\(msg\.sender|_require\w*\(msg\.sender|onlyPool|isPool", body + hdr):
                    yield f, ln, f"{name}() has no visible caller check (may be via helper - verify)"


@rule("R5", "signature hash missing chainid or address(this) (cross-chain/contract replay)")
def r5(files):
    for f, src in files.items():
        for name, hdr, body, ln in functions(src):
            if re.search(r"ecrecover|ECDSA\.recover|SignatureChecker", body):
                if not ("chainid" in body or "DOMAIN_SEPARATOR" in body or "_hashTypedDataV4" in body):
                    yield f, ln, f"{name}() verifies a signature without chainid/domain separator"
                if "address(this)" not in body and "DOMAIN_SEPARATOR" not in body and "_hashTypedDataV4" not in body:
                    yield f, ln, f"{name}() signature not bound to address(this)"


@rule("R6", "tx.origin used for auth/branching")
def r6(files):
    for f, src in files.items():
        for m in re.finditer(r"tx\.origin", src):
            yield f, src.count("\n", 0, m.start()) + 1, "tx.origin branch (note: tx.origin==0 only in eth_call simulation)"


@rule("R7", "delegatecall / arbitrary call to caller-controlled target")
def r7(files):
    for f, src in files.items():
        for name, hdr, body, ln in functions(src):
            for m in re.finditer(r"(\w+)\.(delegatecall|call)\s*[({]", body):
                tgt = m.group(1)
                if tgt not in ("address(this)", "this", "WETH", "weth") and m.group(2) == "delegatecall":
                    yield f, ln, f"{name}() delegatecall to '{tgt}'"
            if re.search(r"(callNoReturn|functionCall|\.call\{?)[^;]*(params\.\w+|target|router|data)", body) and "approve" in body.lower():
                yield f, ln, f"{name}() approves then makes arbitrary call -> check approval reset + who holds allowances"


@rule("R8", "precision loss: normalization floors to fixed decimals before use (Sherlock M-4 class)")
def r8(files):
    for f, src in files.items():
        for m in re.finditer(r"/\s*\(?\s*10\s*\*\*|/\s*PRICE_SCALE|/\s*1e\d+", src):
            line = src.count("\n", 0, m.start()) + 1
            yield f, line, "floor division by power of 10 -> is the dropped remainder covered by spread/band (+1 ulp)?"


@rule("R9", "division before multiplication in one expression")
def r9(files):
    for f, src in files.items():
        for n, l in enumerate(src.split("\n"), 1):
            if re.search(r"\w\s*/\s*[\w.()]+\s*\*\s*\w", l) and "mulDiv" not in l and "**" not in l:
                yield f, n, l.strip()[:120]


@rule("R10", "accounting by balanceOf(this) (donation / fee-on-transfer / surplus attribution)")
def r10(files):
    for f, src in files.items():
        for m in re.finditer(r"balanceOf\(address\(this\)\)", src):
            yield f, src.count("\n", 0, m.start()) + 1, "balance-based accounting: who receives surplus/donations? fee-on-transfer?"


@rule("R11", "raw sstore/sload with computed slot (storage collision)")
def r11(files):
    for f, src in files.items():
        for m in re.finditer(r"\bsstore\(\s*([^,]+),", src):
            arg = m.group(1).strip()
            if not re.fullmatch(r"[A-Z_0-9]+|0x[0-9a-fA-F]+|\d+", arg):
                yield f, src.count("\n", 0, m.start()) + 1, f"sstore to computed slot '{arg}' -> can attacker choose a value hitting a real variable/mapping slot?"


@rule("R12", "initialize without initializer guard")
def r12(files):
    for f, src in files.items():
        for name, hdr, body, ln in functions(src):
            if name in ("initialize", "init") and not re.search(r"initializer|onlyFactory|onlyOwner|AlreadyInitialized|initialized", hdr + body):
                yield f, ln, f"{name}() has no visible re-init guard"


@rule("R13", "unchecked block containing subtraction")
def r13(files):
    for f, src in files.items():
        for m in re.finditer(r"unchecked\s*\{", src):
            seg = src[m.end(): m.end() + 600]
            if re.search(r"\w\s*-\s*\w|-=", seg):
                yield f, src.count("\n", 0, m.start()) + 1, "unchecked subtraction -> prove no underflow"


@rule("R14", "payable multicall/sequence with msg.value or balance-based pay (msg.value reuse / stranded ETH)")
def r14(files):
    for f, src in files.items():
        for name, hdr, body, ln in functions(src):
            if name in ("multicall", "sequence", "batch") and "payable" in hdr and "delegatecall" in body.lower():
                yield f, ln, f"{name}() payable + delegatecall loop -> any step using msg.value is reusable"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dir")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    files = {}
    for root, _, fs in os.walk(a.dir):
        if any(x in root for x in ("/lib/", "/test", "/mocks", "/node_modules", "/script")):
            continue
        for fn in fs:
            if fn.endswith(".sol"):
                p = os.path.join(root, fn)
                files[os.path.relpath(p, a.dir)] = strip_comments(open(p, errors="ignore").read())
    only = set(a.only.split(",")) if a.only else None
    total = 0
    for rid, (desc, fn) in RULES.items():
        if only and rid not in only:
            continue
        hits = list(fn(files))
        if not hits:
            continue
        print(f"\n## {rid}: {desc}  ({len(hits)})")
        for f, ln, msg in hits[:40]:
            print(f"  {f}:{ln}  {msg}")
        if len(hits) > 40:
            print(f"  ... {len(hits) - 40} more")
        total += len(hits)
    print(f"\n{total} hits across {len(files)} files. Review R1-R7, R11-R12 first (highest historical yield).")


if __name__ == "__main__":
    main()
