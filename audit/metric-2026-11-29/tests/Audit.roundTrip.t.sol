// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;
// forge-lint: disable-start(unsafe-typecast)

import {MetricOmmPoolBaseTest, Q64} from "./MetricOmmPool.base.t.sol";

/// @notice Audit-only value-extraction invariants (local, no network).
contract AuditRoundTripTest is MetricOmmPoolBaseTest {
  function setUp() public override {
    super.setUp();
    _addLiquidity(1, -3, 2, 10_000_000, 0);
  }

  function _setPrices(uint256 spreadBps) internal {
    uint256 q = uint256(Q64);
    oracle.setBidAndAskPrice(uint128(q * (10_000 - spreadBps) / 10_000), uint128(q * (10_000 + spreadBps) / 10_000));
  }

  function _fees(uint16 addFeeE6, uint24 notionalFeeE8_, uint24 spreadE6) internal {
    for (int16 b = -3; b <= 2; b++) {
      IMetricOmmPoolFactoryActionsLike(address(pool)).setBinAdditionalFees(b, addFeeE6, addFeeE6);
    }
    pool.setPoolFees(spreadE6, notionalFeeE8_);
  }

  /// @dev A -> B -> A with exact-in legs must never return more A than was put in.
  function testFuzz_roundTripExactInNoProfit(
    uint128 amount,
    bool zeroForOne,
    uint16 spreadBps,
    uint16 addFeeE6,
    uint24 notionalFeeE8_,
    uint24 spreadE6
  ) public {
    amount = uint128(bound(amount, 1, 8_000_000));
    _setPrices(bound(spreadBps, 0, 200));
    _fees(uint16(bound(addFeeE6, 0, 20_000)), uint24(bound(notionalFeeE8_, 0, 1_000_000)), uint24(bound(spreadE6, 0, 1_000_000)));

    int256 a0;
    int256 a1;
    vm.prank(users[0]);
    try callers[0].swap(address(pool), users[0], zeroForOne, _i128ExactIn(amount), zeroForOne ? 0 : type(uint128).max)
    returns (int256 x0, int256 x1) {
      (a0, a1) = (x0, x1);
    } catch {
      return;
    }
    uint256 paid = uint256(zeroForOne ? a0 : a1);
    int256 outSigned = zeroForOne ? a1 : a0;
    if (outSigned >= 0) return;
    uint256 got = uint256(-outSigned);
    if (got == 0) return;

    vm.prank(users[0]);
    try callers[0].swap(
      address(pool), users[0], !zeroForOne, _i128ExactIn(uint128(got)), !zeroForOne ? 0 : type(uint128).max
    ) returns (int256 y0, int256 y1) {
      int256 back = zeroForOne ? y0 : y1;
      if (back >= 0) return;
      assertLe(uint256(-back), paid, "round trip exact-in produced profit");
    } catch {}
  }

  /// @dev Exact-out then exact-in back: buying X of B then selling X of B must not net A.
  function testFuzz_roundTripExactOutNoProfit(
    uint128 amount,
    bool zeroForOne,
    uint16 spreadBps,
    uint16 addFeeE6,
    uint24 notionalFeeE8_,
    uint24 spreadE6
  ) public {
    amount = uint128(bound(amount, 1, 8_000_000));
    _setPrices(bound(spreadBps, 0, 200));
    _fees(uint16(bound(addFeeE6, 0, 20_000)), uint24(bound(notionalFeeE8_, 0, 1_000_000)), uint24(bound(spreadE6, 0, 1_000_000)));

    int256 a0;
    int256 a1;
    vm.prank(users[0]);
    try callers[0].swap(address(pool), users[0], zeroForOne, _i128ExactOut(amount), zeroForOne ? 0 : type(uint128).max)
    returns (int256 x0, int256 x1) {
      (a0, a1) = (x0, x1);
    } catch {
      return;
    }
    uint256 paid = uint256(zeroForOne ? a0 : a1);
    int256 outSigned = zeroForOne ? a1 : a0;
    if (outSigned >= 0) return;
    uint256 got = uint256(-outSigned);

    vm.prank(users[0]);
    try callers[0].swap(
      address(pool), users[0], !zeroForOne, _i128ExactIn(uint128(got)), !zeroForOne ? 0 : type(uint128).max
    ) returns (int256 y0, int256 y1) {
      int256 back = zeroForOne ? y0 : y1;
      if (back >= 0) return;
      assertLe(uint256(-back), paid, "round trip exact-out produced profit");
    } catch {}
  }

  /// @dev Many tiny exact-in swaps must not out-earn the pool vs rounding (pool must stay solvent & no free tokens).
  function testFuzz_dustSwapsNoFreeOutput(uint8 n, bool zeroForOne, uint16 spreadBps) public {
    n = uint8(bound(n, 1, 60));
    _setPrices(bound(spreadBps, 0, 200));
    _fees(0, 0, 0);
    uint256 paid;
    uint256 got;
    for (uint256 i; i < n; i++) {
      vm.prank(users[0]);
    try callers[0].swap(address(pool), users[0], zeroForOne, _i128ExactIn(1), zeroForOne ? 0 : type(uint128).max)
      returns (int256 x0, int256 x1) {
        paid += uint256(zeroForOne ? x0 : x1);
        int256 o = zeroForOne ? x1 : x0;
        if (o < 0) got += uint256(-o);
      } catch {}
    }
    // price ~1: getting strictly more than paid (beyond 0 spread) is free value
    assertLe(got, paid, "dust swaps extracted value");
  }

  /// @dev Add then immediately remove the same shares must not return more than deposited.
  function testFuzz_addRemoveNoProfit(uint104 shares, int16 lo, int16 hi, uint128 preSwap, bool dir) public {
    lo = int16(bound(lo, -3, 2));
    hi = int16(bound(hi, lo, 2));
    shares = uint104(bound(shares, 1e6, 1e12));
    _setPrices(50);
    preSwap = uint128(bound(preSwap, 0, 5_000_000));
    if (preSwap > 0) {
      vm.prank(users[0]);
    try callers[0].swap(address(pool), users[0], dir, _i128ExactIn(preSwap), dir ? 0 : type(uint128).max) {} catch {}
    }
    (uint256 in0, uint256 in1) = _addLiquidity(2, lo, hi, shares, 7);
    (uint256 out0, uint256 out1) = _removeLiquidity(2, lo, hi, shares, 7);
    assertLe(out0, in0, "add/remove token0 profit");
    assertLe(out1, in1, "add/remove token1 profit");
  }
}

interface IMetricOmmPoolFactoryActionsLike {
  function setBinAdditionalFees(int16 bin, uint16 addFeeBuyE6, uint16 addFeeSellE6) external;
}
