#!/usr/bin/env python3
"""Compare deployed runtime bytecode with locally compiled Foundry artifacts.

Masks immutables (via immutableReferences) and reports whether remaining differences
sit only inside CBOR metadata blobs (=> same code, comment/source-hash changes only).

Usage:
  bytecode_compare.py --rpc https://ethereum-rpc.publicnode.com --out <repo>/out Name=0xAddr [Name2=0x...]
  (build first with the PROJECT's compiler settings: forge build --skip test --skip script)
Read-only: uses eth_getCode only.
"""
import argparse, glob, json, os, urllib.request

IPFS_MARK = bytes.fromhex("a2646970667358")  # CBOR {"ipfs": ...


def get_code(rpc, addr):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "eth_getCode", "params": [addr, "latest"]}).encode()
    req = urllib.request.Request(rpc, data=body, headers={"content-type": "application/json"})
    return bytes.fromhex(json.load(urllib.request.urlopen(req, timeout=30))["result"][2:])


def metadata_ranges(b):
    rs, i = [], 0
    while True:
        i = b.find(IPFS_MARK, i)
        if i < 0:
            return rs
        rs.append((i, i + 53))  # a2 64 'ipfs' 58 22 <34 bytes> 64 'solc' 43 <3 bytes>
        i += 1


def artifact(out, name):
    for c in glob.glob(os.path.join(out, "*", f"{name}.json")):
        art = json.load(open(c))
        if art.get("deployedBytecode", {}).get("object", "0x") not in ("0x", ""):
            return art
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rpc", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("pairs", nargs="+")
    a = ap.parse_args()
    for p in a.pairs:
        name, addr = p.split("=")
        art = artifact(a.out, name)
        if not art:
            print(f"{name:28s} NO ARTIFACT"); continue
        loc = bytearray.fromhex(art["deployedBytecode"]["object"][2:])
        oc = bytearray(get_code(a.rpc, addr))
        if not oc:
            print(f"{name:28s} NO CODE at {addr}"); continue
        for refs in art["deployedBytecode"].get("immutableReferences", {}).values():
            for r in refs:
                for i in range(r["start"], r["start"] + r["length"]):
                    if i < len(loc): loc[i] = 0
                    if i < len(oc): oc[i] = 0
        if len(loc) != len(oc):
            print(f"{name:28s} SIZE DIFF local={len(loc)} chain={len(oc)}  -> DIFFERENT CODE, investigate"); continue
        diffs = [i for i in range(len(loc)) if loc[i] != oc[i]]
        meta = metadata_ranges(bytes(loc))
        non_meta = [i for i in diffs if not any(s <= i < e for s, e in meta)]
        if not diffs:
            verdict = "IDENTICAL"
        elif not non_meta:
            verdict = f"SAME CODE (diff only in {len(meta)} metadata blob(s))"
        else:
            verdict = f"DIFFERENT CODE: {len(non_meta)} bytes outside metadata, first at {non_meta[0]}  -> investigate"
        print(f"{name:28s} {len(loc)}B  {verdict}")


if __name__ == "__main__":
    main()
