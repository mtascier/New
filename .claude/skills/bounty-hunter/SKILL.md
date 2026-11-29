---
name: bounty-hunter
description: Bug-bounty / smart-contract audit hunting protocol with our own tools, invariant templates and accumulated lessons. Use whenever the task is finding vulnerabilities for a bounty program (Immunefi, Cantina, HackerOne, Code4rena, Sherlock), auditing a protocol's source, choosing a bounty target, or validating a suspected finding before submission.
---

# Bounty Hunter

Our private hunting system. Goal: maximum valid-finding probability per hour, zero invalid submissions.
Read `knowledge/lessons.md` and `knowledge/false-positives.md` BEFORE starting. Append to them AFTER every hunt.

Scope rule: authorized programs only, local fork / local tests only. Never send transactions to mainnet/testnet,
never test live infra. Reading public chain state (`eth_getCode`, `eth_call` on view fns) is fine.

## Phase 0 – Target selection (≤15 min)

Score = (new/changed code since last audit) × (max bounty) ÷ (number of audits + contest participants).
Prefer: launched < 30 days, code deployed recently, scope includes repos with post-audit commits, few audits.
Avoid: code that went through a public contest with 100+ wardens and nothing changed since (Metric lesson).
Record the program's exact scope, chains, OOS list, PoC rules, AI-report rules, KYC in `hunts/<date>-<target>.md`.

## Phase 1 – Recon (≤20 min, all automatic)

```bash
T=.claude/skills/bounty-hunter/tools
bash $T/recon.sh <workdir> <github-org/repo> [more repos...]   # clone, tags, sizes, compiler cfg, solc-bug check
python3 $T/stripdiff.py <repo> <audit-tag> HEAD                # code-only diff (comments/NatSpec stripped)
python3 $T/stripdiff.py <repo> --all-tags                      # every audit tag vs HEAD, smallest delta first
python3 $T/pattern_scan.py <repo>/contracts                    # our custom risky-pattern rules
python3 $T/audit_findings.py <dir-with-audit-pdfs>             # finding table + status (fixed/ack)
python3 $T/bytecode_compare.py --rpc <url> --out <repo>/out Name=0xAddr ...   # deployed == repo?
```

Outputs decide where to spend time:
1. **Unaudited delta** (stripdiff ADDED/CODE-CHANGED after last audit tag) → review first, line by line.
2. **Deployed ≠ repo** (non-metadata diff) → diff the deployed version's source; old bugs may be live.
3. **pattern_scan hits** → verify each manually (most are noise, some are gold).
4. **ACKNOWLEDGED findings** → these are OOS; add them to the hunt file's "known" list immediately.

## Phase 2 – Variant analysis (≤45 min)

For every High/Medium in prior reports: (a) is the fix complete in ALL call paths/directions?
(b) does the same bug class exist elsewhere (other contract, other direction exactIn/exactOut, other oracle)?
Known-good prompt to self: "the feed/input is honest; is the bug in how this contract computes/rounds/trusts it?"
Use `knowledge/bug-classes.md` as the checklist.

## Phase 3 – Invariant fuzzing (≤60 min)

Copy the matching template from `templates/<type>/`, implement only the ADAPTER section, run:
`forge test --match-path 'test/Audit.*' --fuzz-runs 20000 -j 1` (use `-j 1`; container memory is shared).
Core invariants (always): attacker cannot profit at fixed price; LPs/depositors can always exit;
solvency (balances ≥ accounted liabilities); round trips never profit; works with 6/8/18 decimals.
Add sanity counters so a suite can't pass vacuously (all calls reverting in try/catch).

## Phase 4 – Validation gate (MANDATORY before telling the user "finding")

Every FAIL must pass ALL of these, in order:
1. Baseline correct? (Was attacker value measured before ALL attacker deposits/seeds? See false-positives.md.)
2. Reachable state? (Could the pool/vault actually be in the counterexample state via real txs? Rebuild it
   end-to-end through public functions only, not by setting storage or calling internal libs.)
3. Not documented? grep docs/, NatSpec, known-issues, all audit reports (audit_findings.py --search "<kw>").
4. In scope? (asset, chain, impact category, not in OOS list, not trusted-role/oracle-staleness/MEV.)
5. Impact ≥ program minimum? (e.g. Immunefi Critical often needs ≥$10k at risk). Quantify in USD.
6. Runnable PoC on a local fork / local deployment, deterministic, < 1 min.
If any step fails → it is NOT a finding. Log it in the hunt file and false-positives.md if it was a trap.

## Phase 5 – Report (platform triage format)

Title · Severity (CVSS / platform table) · Root cause (file:line) · Impact scenario (USD) · PoC (forge test) ·
Remediation (exact patch). Defensive framing only. Never publish before the program allows.

## Phase 6 – Learn (5 min, never skip)

Append to `knowledge/hunts/<date>-<target>.md`: angles tried, time per phase, results.
Append new traps to `false-positives.md`, new generalizable lessons to `lessons.md`, new classes to `bug-classes.md`.

## Time-box & stop rule

Hard cap per target per day unless a lead is open: 4 h. If phases 1–3 produce no lead, stop and switch target;
report honestly to the user. Never inflate a non-finding.

Environment notes (Foundry install, memory, RPC): `knowledge/environment.md`.
