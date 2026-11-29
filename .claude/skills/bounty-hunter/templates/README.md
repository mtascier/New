# Invariant templates

| Template | Protocol type | Adapter effort |
|---|---|---|
| `amm/AuditAmmInvariants.t.sol` | AMM / bin / tick / oracle-priced pools | ~12 small functions |
| `vault/AuditERC4626Invariants.t.sol` | ERC-4626 vaults, share-based pools | `_deploy()` only |

Worked, real-world reference implementations (Metric OMM, 2026-11-29): `audit/metric-2026-11-29/tests/`
(`Audit.sequence.t.sol` = I2 with seedCost fix, `Audit.withdrawability.t.sol` = I3 with perturbations,
`Audit.decimals.t.sol` = decimals matrix via abstract `_dec0/_dec1`).

Validated: vault template on stock OZ ERC4626 (V2 correctly flags offset-0 inflation exposure);
AMM template sanity test correctly rejects a stub adapter (no vacuous pass).

Planned next templates (add when a hunt needs them): lending (health-factor/liquidation solvency),
bridge/messaging (replay, double-spend, nonce), staking/rewards (reward-per-share drift, claim twice).
