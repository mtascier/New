# Hunt: Base Everest audit competition (Immunefi) – 2026-11-29
- Ends 2026-12-01 12:00 UTC · pool $250k · KYC required · Boost
- Scope: base/base v1.6.0-rc.9 (Rust: EIP-8430 Base Transactions type 0x79, gas-limit billing), contracts v8.5.0-rc.1
  (Base-native: AggregateVerifier, TEEVerifier, TEEProverRegistry, DGF, ASR, ProtocolVersions + OP-derived deployed),
  nitro-validator @0ea0d12 (CertManager, P384Verifier, NitroValidator), contract-deployments scripts.
- Everest tested on local devnet (`just devnet up everest`), not live.

## Progress
- nitro-validator: many post-Cantina(Aug 2026 @05294ec0) ASN.1 hardening fixes. Threat model note: attacker cannot get AWS to
  sign malformed DER, so parser bugs mostly unexploitable; hinted P384 checks each inverse (per docs).
- TEEProverRegistry.registerSigner is onlyOwnerOrManager -> attestation-parsing impacts need trusted role -> low value.
- Next: AggregateVerifier permissionless paths (challenge/nullify/resolve/claimCredit/closeGame, bonds).
- AggregateVerifier reviewed (init, verifyProposalProof, challenge, nullify, resolve, claimCredit, closeGame):
  REJECTED: nullify->expectedResolution=max->creator refunded after 14d. Nullify needs two conflicting VALID proofs
  (proof-system soundness break, verifier globally nullified); refund path is deliberate ("issue with the proof system").
- NEXT (iteration 2): base/base Rust EIP-8430 Base Transactions (type 0x79) — authorization/replay protection/payer,
  nonce precompiles, gas-limit billing consistency between execution and proving. Freshest code, biggest pool.
