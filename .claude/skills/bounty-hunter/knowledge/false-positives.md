# False-positive traps (check every FAIL against this list)

| # | Trap | How it looked | How to detect |
|---|---|---|---|
| FP1 | **Seed deposit outside baseline** | Attacker deposited in setUp, value measured after → exit "profit" = own deposit returned | Baseline must include every asset the attacker put in before measurement (`seedCost`). Re-run: profit vanishes. |
| FP2 | **Unreachable state in library-level fuzz** | SwapMath in-bin round trip +4.8 ppm with arbitrary (t0,t1,pos) | Rebuild the state end-to-end via public functions. If only reachable via documented mechanism (oracle shock / fee=0) → known. |
| FP3 | **Documented design edge** | Path-dependency profit at fee=0 | grep protocol docs/*.md + known-issues before calling it a finding. |
| FP4 | **Test-parameter revert misread as bug** | `SharesDeltaSmallerThanMinimalOperationalLiquidity` failure | Read the revert reason; min-liquidity / dust guards are features. |
| FP5 | **Overridden hook without modifier** | `beforeSwap` lacks onlyPool | Harmless when all state is keyed by msg.sender. Only a bug if shared state is written. |
| FP6 | **Unvalidated user-supplied helper address** | `externalSwap(executor, ...)` executor not checked | Only a bug if victim funds/allowances flow to it. Self-harm is not a finding. |
| FP7 | **Vacuous PASS** (inverse trap) | Every op reverts inside try/catch | Sanity counters > 0 (template `test_sanity_opsExecute`). |
