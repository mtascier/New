// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

import {Test} from "forge-std/Test.sol";
import {SwapMath} from "../../contracts/libraries/SwapMath.sol";
import {BinState} from "../../contracts/types/PoolStorage.sol";

/// @notice Halmos symbolic checks on single-bin swap math (zero fee, open price limit).
contract SwapMathSym is Test {
  uint256 constant MAXP = type(uint104).max;

  function _bin(uint104 t0, uint104 t1) internal pure returns (BinState memory b) {
    b.token0BalanceScaled = t0;
    b.token1BalanceScaled = t1;
  }

  function _assumePrices(uint256 lo, uint256 hi) internal pure {
    vm.assume(lo >= (1 << 63) && lo <= (1 << 65));
    vm.assume(hi > lo && hi <= lo * 2);
  }

  /// sell token0 (exact in X) then sell all token1 received back: must not get > X token0.
  function check_roundTrip_0to1to0(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x) public pure {
    _assumePrices(lo, hi);
    vm.assume(t0 > 0 && t1 > 0 && t0 < (1 << 96) && t1 < (1 << 96));
    vm.assume(pos > 0 && pos < MAXP);
    vm.assume(x > 0);

    BinState memory b = _bin(t0, t1);
    SwapMath.SwapState memory s = SwapMath.SwapState(x, 0);
    (uint256 p1, uint256 out1,,,,) = SwapMath.buyToken1InBinSpecifiedIn(b, pos, s, 0, 0, lo, hi, 0);
    if (out1 == 0) return;
    uint256 spent0 = uint256(x) - s.amountSpecifiedRemainingScaled;

    SwapMath.SwapState memory s2 = SwapMath.SwapState(out1, 0);
    (, uint256 back0,,,,) = SwapMath.buyToken0InBinSpecifiedIn(b, p1, s2, 0, 0, lo, hi, type(uint256).max);
    uint256 spent1 = out1 - s2.amountSpecifiedRemainingScaled;
    // if we spent all token1 we got, we must get back <= token0 we spent
    if (spent1 == out1) assert(back0 <= spent0);
  }

  /// sell token1 (exact in X) then sell token0 received back.
  function check_roundTrip_1to0to1(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x) public pure {
    _assumePrices(lo, hi);
    vm.assume(t0 > 0 && t1 > 0 && t0 < (1 << 96) && t1 < (1 << 96));
    vm.assume(pos > 0 && pos < MAXP);
    vm.assume(x > 0);

    BinState memory b = _bin(t0, t1);
    SwapMath.SwapState memory s = SwapMath.SwapState(x, 0);
    (uint256 p1, uint256 out0,,,,) = SwapMath.buyToken0InBinSpecifiedIn(b, pos, s, 0, 0, lo, hi, type(uint256).max);
    if (out0 == 0) return;
    uint256 spent1 = uint256(x) - s.amountSpecifiedRemainingScaled;

    SwapMath.SwapState memory s2 = SwapMath.SwapState(out0, 0);
    (, uint256 back1,,,,) = SwapMath.buyToken1InBinSpecifiedIn(b, p1, s2, 0, 0, lo, hi, 0);
    uint256 spent0 = out0 - s2.amountSpecifiedRemainingScaled;
    if (spent0 == out0) assert(back1 <= spent1);
  }

  /// cursor never moves without a token exchange (M-5 class), both exact-in directions.
  function check_noFreeCursorMove_buy0(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x) public pure {
    _assumePrices(lo, hi);
    vm.assume(pos < MAXP);
    BinState memory b = _bin(t0, t1);
    SwapMath.SwapState memory s = SwapMath.SwapState(x, 0);
    (uint256 p1, uint256 out0,,,,) = SwapMath.buyToken0InBinSpecifiedIn(b, pos, s, 0, 0, lo, hi, type(uint256).max);
    if (p1 != pos) assert(out0 > 0 && s.amountSpecifiedRemainingScaled < x);
  }

  function check_noFreeCursorMove_buy1(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x) public pure {
    _assumePrices(lo, hi);
    vm.assume(pos > 0);
    BinState memory b = _bin(t0, t1);
    SwapMath.SwapState memory s = SwapMath.SwapState(x, 0);
    (uint256 p1, uint256 out1,,,,) = SwapMath.buyToken1InBinSpecifiedIn(b, pos, s, 0, 0, lo, hi, 0);
    if (p1 != pos) assert(out1 > 0 && s.amountSpecifiedRemainingScaled < x);
  }

  /// exact-out: received output always costs > 0 input.
  function check_exactOut_costPositive(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x, bool dir)
    public
    pure
  {
    _assumePrices(lo, hi);
    BinState memory b = _bin(t0, t1);
    SwapMath.SwapState memory s = SwapMath.SwapState(x, 0);
    if (dir) {
      SwapMath.buyToken0InBinSpecifiedOut(b, pos, s, 0, 0, lo, hi, type(uint256).max);
    } else {
      SwapMath.buyToken1InBinSpecifiedOut(b, pos, s, 0, 0, lo, hi, 0);
    }
    uint256 got = uint256(x) - s.amountSpecifiedRemainingScaled;
    if (got > 0) assert(s.amountCalculatedScaled > 0);
  }
}
