# Bug-class checklist (variant-analysis driver)

Each entry: class · where to look · quick test · real precedent. Tick each per target in the hunt file.

## Value / math
- **Precision floor not covered by band** · oracle normalization, cross-price division, `/ 10**n` · pattern_scan R8; fuzz low-priced assets (1e-6..1e-2) · Sherlock Metric M-3, M-4
- **Zero-output state move** · curve/bin/tick in-step functions, all 4 directions · fuzz 1-wei swaps, assert position unchanged when out==0 · Sherlock Metric M-5, Zellic 3.4
- **Rounding direction toward user** · deposits (shares down), withdrawals (assets down), swaps (in up, out down) · round-trip + preview invariants · ubiquitous
- **Tiny-pool amplification** · rounding errors scaled by shrinking liquidity (flash-loan LP shrink) · fuzz with victim at minimal liquidity · Balancer 2025, Bunni V2
- **Decimals mismatch** · scale multipliers, 6/8/18 tokens · run every invariant at 6/18, 18/6, 6/6, 8/18 · Metric M-4 (scale multipliers)
- **Share inflation / donation** · ERC4626 & share-based pools, empty-bin re-init · vault template V2 · countless

## Trust / access
- **Callback trusts caller-supplied payer** · swap/flash callbacks decoding `data` · pattern_scan R3 · Sherlock Metric H-1, SIR.trading (2025)
- **Unverified pool/contract address** · routers accepting `pool` param · check factory `isPool` + transient binding · Metric H-1
- **Override drops modifier** · hooks/extensions · pattern_scan R1 · Metric L-18 (harmless there)
- **Signature replay** · missing chainid / address(this) / nonce / deadline · pattern_scan R5 · classic
- **Transient-storage residue** · context not cleared after call, same-tx reuse · check every tstore has a clear on all paths · SlowMist "Fatal Residue"
- **Transient flag as init gate** · re-init within same tx · Startale ERC-7579
- **Arbitrary call with approvals** · executors/aggregators · pattern_scan R7 · many aggregator hacks

## Compiler / deployment
- **solc TSTORE poison** · solc 0.8.28–0.8.33 + via_ir + `delete` on `transient` var · recon.sh flags it · Hexens Feb 2026
- **Deployed ≠ repo** · old version live · bytecode_compare.py

## Oracle (usually OOS unless computation bug)
- Staleness / expiry not checked (expiresAt) · often ACKNOWLEDGED · Zellic Metric 3.2
- Pull-oracle report selection / sandwich · structural LVR · Metric M-9 ACK
