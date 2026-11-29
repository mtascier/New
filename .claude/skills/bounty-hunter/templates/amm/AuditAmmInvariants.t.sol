// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
// forge-lint: disable-start(unsafe-typecast)

/*
 * Generic AMM / liquidity-pool invariant suite (bounty-hunter template).
 *
 * HOW TO USE
 *  1. Copy into the target's test/ dir as test/Audit.amm.t.sol.
 *  2. Make AmmAdapter inherit the target's own base test (to reuse its deployment helpers) or build setUp yourself.
 *  3. Implement ONLY the functions in the ADAPTER section. Everything below it is target-independent.
 *  4. forge test --match-path test/Audit.amm.t.sol --fuzz-runs 20000 -j 1
 *
 * INVARIANTS
 *  I1 round trip (exact-in A->B->A) never profits                          [testFuzz_I1_roundTrip]
 *  I2 attacker (LP + trader, any op order, fixed price) never gains value   [testFuzz_I2_attackerSequence]
 *  I3 every LP can always exit fully; pool accounting drains to ~0          [testFuzz_I3_alwaysExit]
 *  I4 solvency after every op                                               [checked inside I2/I3]
 *  I5 tiny exact-out never free                                             [testFuzz_I5_noFreeOutput]
 * Value is measured at a fixed reference price `_price()` (token1 per token0, 1e18-scaled).
 *
 * VALIDATION GATE (from SKILL.md) applies to every failure: baseline, reachability, documented?, scope, impact.
 * Known trap: if the attacker deposits during setup, include that deposit in the baseline (seedCost).
 */

import {Test} from "forge-std/Test.sol";

abstract contract AmmAdapter is Test {
  // ======================= ADAPTER (implement these) =======================
  /// deploy pool + tokens + fund actors. Must leave a victim LP with liquidity across the grid.
  function _deployAndSeed() internal virtual;
  /// number of actors (index 0 = attacker, 1.. = victims). Each must be funded and approved.
  function _actors() internal view virtual returns (uint256);
  /// exact-in (amount>0) or exact-out (amount<0) swap. Returns (paidIn, receivedOut) in raw token units; ok=false on revert.
  function _swap(uint256 actor, bool zeroForOne, int256 amount) internal virtual returns (bool ok, uint256 paidIn, uint256 gotOut);
  /// add liquidity at a position index (bin/tick-range id chosen from small set). Returns ok and raw amounts paid.
  function _add(uint256 actor, uint256 positionSeed, uint256 sizeSeed) internal virtual returns (bool ok, uint256 paid0, uint256 paid1);
  /// remove `fractionE18` of actor's liquidity at positionSeed (1e18 = all). Must revert-free when actor holds liquidity.
  function _remove(uint256 actor, uint256 positionSeed, uint256 fractionE18) internal virtual returns (bool ok, bool hadLiquidity);
  /// remove everything the actor owns everywhere. Return false if any removal reverted (=> I3 violation).
  function _exitAll(uint256 actor) internal virtual returns (bool ok);
  /// raw balances of actor (token0, token1)
  function _bal(uint256 actor) internal view virtual returns (uint256 b0, uint256 b1);
  /// pool solvency: token balances >= accounted liabilities (scaled however the protocol scales). Assert inside.
  function _assertSolvent() internal view virtual;
  /// pool's remaining LP-accounted reserves after everyone exits (should be ~0 / dust)
  function _residualReserves() internal view virtual returns (uint256 r0, uint256 r1);
  /// reference price token1 per token0 scaled 1e18 (fixed during I1/I2) ; and decimals for value math
  function _price() internal view virtual returns (uint256);
  function _decimals() internal view virtual returns (uint8 d0, uint8 d1);
  /// optional admin/env perturbations for I3 (oracle move, fee change, pause, fee collection). kind in [0,4)
  function _perturb(uint256 kind, uint256 r) internal virtual {}
  /// max meaningful raw swap size (token units) to bound fuzz amounts
  function _maxSwap() internal view virtual returns (uint256);
  // =========================================================================
}

abstract contract AuditAmmInvariants is AmmAdapter {
  uint256 internal okSwaps;
  uint256 internal okAdds;
  uint256 internal okRemoves;

  function setUp() public virtual {
    _deployAndSeed();
  }

  function _value(uint256 actor) internal view returns (uint256) {
    (uint256 b0, uint256 b1) = _bal(actor);
    (uint8 d0, uint8 d1) = _decimals();
    // value in token1 units, 1e18 internal precision
    uint256 v0 = b0 * _price() / (10 ** d0);
    uint256 v1 = b1 * 1e18 / (10 ** d1);
    return v0 + v1;
  }

  function _op(uint256 actor, uint256 op) internal {
    uint256 kind = op % 6;
    bool z = (op >> 8) & 1 == 1;
    uint256 r = op >> 16;
    uint256 maxS = _maxSwap();
    if (kind == 0) {
      (bool ok,,) = _swap(actor, z, int256(1 + r % maxS));
      if (ok) okSwaps++;
    } else if (kind == 1) {
      (bool ok,,) = _swap(actor, z, -int256(1 + r % maxS));
      if (ok) okSwaps++;
    } else if (kind == 2) {
      (bool ok,,) = _add(actor, r % 3, r >> 8);
      if (ok) okAdds++;
    } else if (kind == 3 || kind == 4) {
      (bool ok, bool had) = _remove(actor, r % 3, kind == 4 ? 1e18 : 1 + (r >> 8) % 1e18);
      if (had) assertTrue(ok, "I3: holder could not remove liquidity");
      if (ok) okRemoves++;
    } else {
      // dust swaps (rounding boundary)
      (bool ok,,) = _swap(actor, z, (r & 1) == 1 ? -int256(1 + r % 3) : int256(1 + r % 3));
      if (ok) okSwaps++;
    }
    _assertSolvent();
  }

  /// I1
  function testFuzz_I1_roundTrip(uint256 amount, bool z) public {
    amount = bound(amount, 1, _maxSwap());
    (bool ok, uint256 paid, uint256 got) = _swap(0, z, int256(amount));
    if (!ok || got == 0) return;
    (bool ok2, uint256 paid2, uint256 back) = _swap(0, !z, int256(got));
    if (!ok2 || paid2 != got) return;
    assertLe(back, paid, "I1: round trip profit");
  }

  /// I2
  function testFuzz_I2_attackerSequence(uint256[16] calldata ops) public {
    uint256 v0 = _value(0);
    for (uint256 i; i < ops.length; i++) _op(0, ops[i]);
    assertTrue(_exitAll(0), "I3: attacker exit failed");
    assertLe(_value(0), v0, "I2: attacker extracted value at fixed price");
  }

  /// I3 (+perturbations)
  function testFuzz_I3_alwaysExit(uint256[24] calldata ops) public {
    uint256 n = _actors();
    for (uint256 i; i < ops.length; i++) {
      uint256 op = ops[i];
      if (op % 10 >= 7) _perturb(op % 4, op >> 16);
      else _op((op >> 4) % n, op);
    }
    for (uint256 a; a < n; a++) assertTrue(_exitAll(a), "I3: LP stuck");
    (uint256 r0, uint256 r1) = _residualReserves();
    assertLe(r0, 1e6, "I3: residual reserves0 after full exit (dust bound)");
    assertLe(r1, 1e6, "I3: residual reserves1 after full exit (dust bound)");
  }

  /// I5
  function testFuzz_I5_noFreeOutput(uint8 n, bool z) public {
    n = uint8(bound(n, 1, 40));
    for (uint256 i; i < n; i++) {
      (bool ok, uint256 paid, uint256 got) = _swap(0, z, -1);
      if (ok && got > 0) assertGt(paid, 0, "I5: output for free");
    }
    _assertSolvent();
  }

  /// sanity: suites must not pass vacuously. Run once with -vv and check counters are > 0.
  function test_sanity_opsExecute() public {
    for (uint256 i = 1; i < 60; i++) _op(0, uint256(keccak256(abi.encode(i))));
    emit log_named_uint("okSwaps", okSwaps);
    emit log_named_uint("okAdds", okAdds);
    emit log_named_uint("okRemoves", okRemoves);
    assertGt(okSwaps, 0, "no swap ever succeeded - adapter broken");
    assertGt(okAdds, 0, "no add ever succeeded - adapter broken");
  }
}
