// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;
// forge-lint: disable-start(unsafe-typecast)

import {MetricOmmPoolBaseTest, Q64} from "./MetricOmmPool.base.t.sol";
import {LiquidityDelta} from "../contracts/types/PoolOperation.sol";
import {PoolStateLibrary} from "../contracts/libraries/PoolStateLibrary.sol";
import {IMetricOmmPool, PoolImmutables} from "../contracts/interfaces/IMetricOmmPool/IMetricOmmPool.sol";

interface IPoolFactoryActionsLike {
  function setBinAdditionalFees(int16 bin, uint16 addFeeBuyE6, uint16 addFeeSellE6) external;
  function setPause(uint8 newLevel) external;
  function collectFees(uint256, uint256, uint256, uint256, address, address) external;
}

/// @notice Invariant: under ANY sequence (swaps, LP ops, oracle moves, fee changes, fee collection, pause
///         toggles), every LP can always withdraw all of its shares, and the pool stays solvent.
contract AuditWithdrawabilityTest is MetricOmmPoolBaseTest {
  int16 constant LO = -5;
  int16 constant HI = 4;
  // shares[user][bin]
  mapping(uint256 => mapping(int16 => uint256)) internal sh;

  function setUp() public override {
    super.setUp();
    _seed(1, 40_000_000);
    _seed(2, 3_000_000);
  }

  function _seed(uint256 u, uint256 s) internal {
    for (int16 b = LO; b <= HI; b++) {
      vm.prank(users[u]);
      callers[u].addLiquidity(address(pool), 0, _one(b, s));
      sh[u][b] += s;
    }
  }

  function _one(int16 b, uint256 s) internal pure returns (LiquidityDelta memory d) {
    d.binIdxs = new int256[](1);
    d.shares = new uint256[](1);
    d.binIdxs[0] = b;
    d.shares[0] = s;
  }

  function _solvent() internal view {
    PoolImmutables memory imm = IMetricOmmPool(address(pool)).getImmutables();
    (uint128 t0, uint128 t1) = PoolStateLibrary._slot1(address(pool));
    assertGe(token0.balanceOf(address(pool)) * imm.token0ScaleMultiplier, t0, "insolvent0");
    assertGe(token1.balanceOf(address(pool)) * imm.token1ScaleMultiplier, t1, "insolvent1");
  }

  function _setPrice(uint256 r) internal {
    uint256 q = uint256(Q64);
    uint256 mid = q * (500 + (r % 1500)) / 1000; // 0.5x .. 2.0x
    uint256 sp = (r >> 16) % 80;
    oracle.setBidAndAskPrice(uint128(mid * (10_000 - sp) / 10_000), uint128(mid * (10_000 + sp) / 10_000));
  }

  function _do(uint256 op) internal {
    uint256 kind = op % 9;
    bool z = (op >> 8) & 1 == 1;
    uint256 r = op >> 16;
    uint256 u = r % 3; // 0 attacker/trader, 1,2 LPs
    if (kind <= 1) {
      uint128 amt = uint128(1 + r % 60_000_000);
      vm.prank(users[u]);
      try callers[u].swap(address(pool), users[u], z, kind == 0 ? _i128ExactIn(amt) : _i128ExactOut(amt), z ? 0 : type(uint128).max) {}
        catch {}
    } else if (kind == 2) {
      int16 b = int16(int256((r >> 4) % 10)) + LO;
      uint256 s = 1_000_000 + (r >> 12) % 30_000_000;
      vm.prank(users[u]);
      try callers[u].addLiquidity(address(pool), 0, _one(b, s)) {
        sh[u][b] += s;
      } catch {}
    } else if (kind == 3) {
      int16 b = int16(int256((r >> 4) % 10)) + LO;
      uint256 have = sh[u][b];
      if (have == 0) return;
      vm.prank(users[u]);
      try callers[u].removeLiquidity(address(pool), 0, _one(b, have)) {
        sh[u][b] = 0;
      } catch (bytes memory reason) {
        // full exit must never fail (pause does not gate removal)
        emit log_bytes(reason);
        fail();
      }
    } else if (kind == 4) {
      _setPrice(r);
    } else if (kind == 5) {
      int16 b = int16(int256((r >> 4) % 10)) + LO;
      uint16 f = uint16((r >> 12) % 20_000);
      IPoolFactoryActionsLike(address(pool)).setBinAdditionalFees(b, f, uint16((r >> 30) % 20_000));
    } else if (kind == 6) {
      pool.setPoolFees(uint24((r >> 4) % 500_000), uint24((r >> 24) % 200_000));
    } else if (kind == 7) {
      IPoolFactoryActionsLike(address(pool)).collectFees(
        (r >> 4) % 300_000, (r >> 24) % 300_000, (r >> 44) % 100_000, (r >> 64) % 100_000, makeAddr("a"), makeAddr("p")
      );
    } else {
      IPoolFactoryActionsLike(address(pool)).setPause(uint8((r >> 4) % 3));
    }
    _solvent();
  }

  function testFuzz_lpsCanAlwaysExit(uint256[24] calldata ops) public {
    for (uint256 i; i < ops.length; i++) _do(ops[i]);
    // everyone exits everything
    for (uint256 u; u < 3; u++) {
      for (int16 b = LO; b <= HI; b++) {
        uint256 s = sh[u][b];
        if (s == 0) continue;
        vm.prank(users[u]);
        try callers[u].removeLiquidity(address(pool), 0, _one(b, s)) {
          sh[u][b] = 0;
        } catch (bytes memory reason) {
          emit log_named_int("STUCK bin", b);
          emit log_named_uint("user", u);
          emit log_bytes(reason);
          fail();
        }
        _solvent();
      }
    }
    // pool must be fully drained of LP accounting
    (uint128 t0, uint128 t1) = PoolStateLibrary._slot1(address(pool));
    assertEq(uint256(t0), 0, "residual binTotals0 after full exit");
    assertEq(uint256(t1), 0, "residual binTotals1 after full exit");
  }
}
