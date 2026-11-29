# Lessons (generalizable, newest first)

## 2026-11-29 – Metric (Immunefi), no finding
1. **Target choice dominates outcome.** Code with 2 Zellic + 3 Sherlock audits (one public contest, 100+ wardens)
   and no post-audit logic changes yielded nothing in ~6h. Phase 0 scoring must penalize this hard.
2. **Run `audit_findings.py --search` BEFORE investigating any observation.** 4 of my "observations" were
   already in reports (L-2 executor unbound, L-18 onlyPool, L-29 blacklist, Zellic 3.2 expiresAt). Would have
   saved ~1h.
3. **Code-only diff vs audit tags is the fastest signal** (stripdiff). README claims like "only NatSpec changed"
   must be verified; here they were true, elsewhere they may not be.
4. **Deployed ≠ repo check** takes 5 minutes (bytecode_compare) and covers the "fixed in repo, live on chain" class.
5. **Paid bug pattern in oracle AMMs:** "feed honest, contract rounds/truncates" (Sherlock M-3, M-4: 8-decimal
   floors, cross-price truncation). Always ask: is every dropped remainder covered by the band (+1 ulp)?
6. **Zero-output state transitions** (cursor/position moves while 0 tokens exchanged, Sherlock M-5) are a
   high-yield class in any curve/bin/tick math. Check all 4 directions (exactIn/exactOut × buy/sell).
7. Invariant suites need **sanity counters**; try/catch-wrapped ops can make a suite pass vacuously.
8. Oracle-lag LVR and "oracle shock + two-leg cycle" are structural and usually ACKNOWLEDGED → OOS.
9. Read the protocol's own math docs: they often document the exact edge you'd "find" (SwapMath.md Fee Sizing).
10. Symbolic execution (Halmos) of 512-bit mulDiv swap math OOMs in a 16 GB container. Use pure-function fuzz
    at 300k+ runs on the same properties instead; reserve Halmos for small helpers / bit-width-reduced code.
