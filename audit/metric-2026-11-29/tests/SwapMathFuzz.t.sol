// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;
import {SwapMathSym} from "./SwapMathSym.t.sol";
contract SwapMathPureFuzz is SwapMathSym {
  function testFuzz_rt01(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x) public pure {
    lo = bound(lo, 1 << 63, 1 << 65); hi = bound(hi, lo + 1, lo * 2);
    t0 = uint64(bound(t0, 1, type(uint64).max)); t1 = uint64(bound(t1, 1, type(uint64).max));
    pos = uint104(bound(pos, 1, type(uint104).max - 1)); x = uint64(bound(x, 1, type(uint64).max));
    check_roundTrip_0to1to0(t0, t1, pos, lo, hi, x);
  }
  function testFuzz_rt10(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x) public pure {
    lo = bound(lo, 1 << 63, 1 << 65); hi = bound(hi, lo + 1, lo * 2);
    t0 = uint64(bound(t0, 1, type(uint64).max)); t1 = uint64(bound(t1, 1, type(uint64).max));
    pos = uint104(bound(pos, 1, type(uint104).max - 1)); x = uint64(bound(x, 1, type(uint64).max));
    check_roundTrip_1to0to1(t0, t1, pos, lo, hi, x);
  }
  function testFuzz_cur0(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x) public pure {
    lo = bound(lo, 1 << 63, 1 << 65); hi = bound(hi, lo + 1, lo * 2);
    pos = uint104(bound(pos, 0, type(uint104).max - 1));
    check_noFreeCursorMove_buy0(t0, t1, pos, lo, hi, x);
  }
  function testFuzz_cur1(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x) public pure {
    lo = bound(lo, 1 << 63, 1 << 65); hi = bound(hi, lo + 1, lo * 2);
    pos = uint104(bound(pos, 1, type(uint104).max));
    check_noFreeCursorMove_buy1(t0, t1, pos, lo, hi, x);
  }
  function testFuzz_eo(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x, bool d) public pure {
    lo = bound(lo, 1 << 63, 1 << 65); hi = bound(hi, lo + 1, lo * 2);
    check_exactOut_costPositive(t0, t1, pos, lo, hi, x, d);
  }
}
