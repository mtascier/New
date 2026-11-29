// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;
// forge-lint: disable-start(unsafe-typecast)

import {MetricOmmPoolBaseTest, Q64} from "./MetricOmmPool.base.t.sol";
import {LiquidityDelta} from "../contracts/types/PoolOperation.sol";
import {PoolStateLibrary} from "../contracts/libraries/PoolStateLibrary.sol";
import {IMetricOmmPool, PoolImmutables} from "../contracts/interfaces/IMetricOmmPool/IMetricOmmPool.sol";

interface IFeeSetter2 {
  function setBinAdditionalFees(int16 bin, uint16 addFeeBuyE6, uint16 addFeeSellE6) external;
}

/// @notice Attacker = LP + swapper with arbitrary op sequences at a FIXED oracle price.
///         Invariant: attacker's portfolio value at oracle mid never increases; pool stays solvent.
contract AuditSequenceTest is MetricOmmPoolBaseTest {
  int16 constant LO = -5;
  int16 constant HI = 4;
  mapping(int16 => uint256) internal att;
  address internal A;
  uint256 internal seedCost;
  uint256 public okSwap; uint256 public okAdd; uint256 public okRem; uint256 public okExit;

  function setUp() public override {
    super.setUp();
    A = address(callers[0]);
    // victim LP across the whole grid
    _seedVictim();
  }

  function _victimShares() internal pure virtual returns (uint104) { return 50_000_000; }

  function _seedVictim() internal virtual {
    _addLiquidity(1, LO, HI, _victimShares(), 0);
  }

  function _val() internal view returns (uint256) {
    return token0.balanceOf(A) + token1.balanceOf(A);
  }

  function _solvent() internal view {
    PoolImmutables memory imm = IMetricOmmPool(address(pool)).getImmutables();
    (uint128 t0, uint128 t1) = PoolStateLibrary._slot1(address(pool));
    assertGe(token0.balanceOf(address(pool)) * imm.token0ScaleMultiplier, t0, "insolvent0");
    assertGe(token1.balanceOf(address(pool)) * imm.token1ScaleMultiplier, t1, "insolvent1");
  }

  function _one(int16 b, uint256 s) internal pure returns (LiquidityDelta memory d) {
    d.binIdxs = new int256[](1);
    d.shares = new uint256[](1);
    d.binIdxs[0] = b;
    d.shares[0] = s;
  }

  function _do(uint256 op) internal {
    uint256 kind = op % 6;
    bool z = (op >> 8) & 1 == 1;
    uint256 r = op >> 16;
    if (kind == 0 || kind == 1) {
      uint128 amt = uint128(1 + r % 30_000_000);
      vm.prank(users[0]);
      try callers[0].swap(address(pool), A, z, kind == 0 ? _i128ExactIn(amt) : _i128ExactOut(amt), z ? 0 : type(uint128).max) {okSwap++;}
        catch {}
    } else if (kind == 2) {
      int16 b = int16(int256(r % 3)) - 1;
      uint256 s = 1_000_000 + (r >> 8) % 20_000_000;
      vm.prank(users[0]);
      try callers[0].addLiquidity(address(pool), 0, _one(b, s)) {
        att[b] += s; okAdd++;
      } catch {}
    } else if (kind == 3 || kind == 4) {
      int16 b = int16(int256(r % 3)) - 1;
      uint256 have = att[b];
      if (have == 0) return;
      uint256 s = kind == 4 ? have : 1 + (r >> 8) % have;
      vm.prank(users[0]);
      try callers[0].removeLiquidity(address(pool), 0, _one(b, s)) {
        att[b] -= s; okRem++;
      } catch {}
    } else {
      // tiny dust swap (boundary rounding)
      vm.prank(users[0]);
      try callers[0].swap(address(pool), A, z, kind == 5 && (r & 1) == 1 ? _i128ExactOut(uint128(1 + r % 3)) : _i128ExactIn(uint128(1 + r % 3)), z ? 0 : type(uint128).max) {}
        catch {}
    }
    _solvent();
  }

  function _exitAll() internal {
    for (int16 b = LO; b <= HI; b++) {
      uint256 s = att[b];
      if (s == 0) continue;
      vm.prank(users[0]);
      try callers[0].removeLiquidity(address(pool), 0, _one(b, s)) {
        att[b] = 0; okExit++;
      } catch {
        emit log_named_int("EXIT FAILED bin", b);
        // could not exit (e.g. min-liquidity guard): value stays in pool -> conservative, count at 0
      }
    }
  }

  function testFuzz_attackerSequenceNoProfit(uint256[16] calldata ops, uint16 spreadBps, uint16 addFee, bool zeroFees)
    public
  {
    uint256 sp = bound(spreadBps, 0, 50);
    uint256 q = uint256(Q64);
    oracle.setBidAndAskPrice(uint128(q * (10_000 - sp) / 10_000), uint128(q * (10_000 + sp) / 10_000));
    if (zeroFees) {
      pool.setPoolFees(0, 0);
    } else {
      uint16 f = uint16(bound(addFee, 0, 3_000));
      for (int16 b = LO; b <= HI; b++) IFeeSetter2(address(pool)).setBinAdditionalFees(b, f, f);
    }
    uint256 v0 = _val() + seedCost;
    for (uint256 i; i < ops.length; i++) _do(ops[i]);
    _exitAll();
    uint256 v1 = _val();
    emit log_named_uint("swaps",okSwap); emit log_named_uint("adds",okAdd); emit log_named_uint("rems",okRem); emit log_named_uint("exits",okExit);
    emit log_named_int("pnl", int256(v1)-int256(v0));
    assertLe(v1, v0, "attacker extracted value at fixed oracle price");
  }
}

/// Tiny-pool variant: victim holds only the minimal operational liquidity (rounding amplification).
contract AuditSequenceTinyPoolTest is AuditSequenceTest {
  function _victimShares() internal pure override returns (uint104) { return 1_000_000; }
}

/// Attacker exclusively owns the current bin (victim only in neighbouring bins): cursor-reset games.
contract AuditSequenceOwnCurrentBinTest is AuditSequenceTest {
  function _seedVictim() internal override {
    (, int16 cur,,,,,) = PoolStateLibrary._slot0(address(pool));
    if (cur > LO) _addLiquidity(1, LO, cur - 1, 50_000_000, 0);
    if (cur < HI) _addLiquidity(1, cur + 1, HI, 50_000_000, 0);
    // attacker seeds the current bin itself
    vm.prank(users[0]);
    (uint256 p0, uint256 p1) = callers[0].addLiquidity(address(pool), 0, _one(cur, 5_000_000));
    seedCost = p0 + p1;
    att[cur] += 5_000_000;
  }
}
