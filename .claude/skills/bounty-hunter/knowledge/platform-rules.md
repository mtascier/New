# Platform rules (verify per program – these are defaults seen so far)

## Immunefi
- PoC always required (most programs); local fork only, mainnet/testnet testing prohibited.
- Severity often tied to "funds directly at risk"; Critical frequently needs ≥ $10k at risk.
- Attacker-created pools/contracts that victims must interact with → often downgraded one level.
- Typical OOS: trusted roles, oracle staleness/manipulation, MEV within slippage, non-standard ERC20s,
  centralization, gas, informational, issues in prior audits/known-issues and same-root-cause variants.
- Check the program's AI-generated-report policy in https://immunefi.com/rules/ before submitting.
- KYC: per program ("No KYC" on Metric).

## Cantina
- Mostly ongoing bounties; Polymarket requires a Foundry test on a local Polygon fork for Crit/High.
- Newly deployed contracts enter scope at deployment (Polymarket) → fresh-code opportunity.

## Sherlock / Code4rena
- Sherlock public contests deprecated (2026); Code4rena winding down (May 2026). Contest reports are
  still the best "known issues" source for targets that went through them.

## Submission hygiene
- Never submit without passing the Validation Gate in SKILL.md.
- Invalid submissions damage reputation (platform-level signal); one solid report > many weak ones.
