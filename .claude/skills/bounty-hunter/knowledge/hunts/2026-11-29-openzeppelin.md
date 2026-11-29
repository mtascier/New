# Hunt: OpenZeppelin (Immunefi) – 2026-11-29
- Program: immunefi.com/bug-bounty/openzeppelin · KYC required · Crit $5k–25k, High $2.5k–5k, Med/Low listed w/o amounts
- Scope: openzeppelin-contracts(+upgradeable), uniswap-hooks, confidential-contracts v0.5.3, community crosschain
  AxelarGatewayAdapter + ERC7786OpenBridge @ commit 0361935.
- OOS: best-practice critiques, ERC-mandated behaviors.

## uniswap-hooks (v1.3.0 HEAD == rc.0) – last public audit report v1.1.0 RC2
- New since audit: ReHypothecationHook, BaseHookFee, panoptic oracle libs; LimitOrderHook rewritten (fee accumulator, bitmap).
- REJECTED: ReHypothecation beforeInitialize front-run (documented WARNING).
- REJECTED: ReHypothecation sandwich via price-agnostic mint between swaps -> numeric model nets exactly 0 (pro-rata mint; swaps never increase L).
- REJECTED: LimitOrderHook fill-gas DoS -> documented NOTE (split swaps; <=1 order per tick/dir).
- Checked LimitOrderHook accounting: fee accumulator pre-add liquidityTotal, pro-rata principal, crossed-range bounds both directions, shared position salt per direction OK (one live orderId per tick/dir).

## community crosschain @0361935
- ERC7786OpenBridge: id=keccak(sender,payload incl. nonce); 1 vote/gateway; executed set before call (reentrancy safe); failed exec retryable by anyone (gas grief not permanent); return-value check ok. Clean.
- AxelarGatewayAdapter: source gateway verified vs registered remote; replay via Axelar commandId; recipient chainId ignored on execute but routing is 1:1 via owner mapping. Clean.
- Not yet reviewed: confidential-contracts v0.5.3 (FHE/Zama — niche, likely low hunter competition) -> next candidate.
