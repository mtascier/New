// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;
import {Test, console2} from "forge-std/Test.sol";
import {SwapMath} from "../../contracts/libraries/SwapMath.sol";
import {BinState} from "../../contracts/types/PoolStorage.sol";
contract SwapMathRepro is Test {
  function _rt01(uint64 t0, uint64 t1, uint104 pos, uint256 lo, uint256 hi, uint64 x) internal pure {
    lo = bound(lo, 1 << 63, 1 << 65); hi = bound(hi, lo + 1, lo * 2);
    t0 = uint64(bound(t0, 1, type(uint64).max)); t1 = uint64(bound(t1, 1, type(uint64).max));
    pos = uint104(bound(pos, 1, type(uint104).max - 1)); x = uint64(bound(x, 1, type(uint64).max));
    console2.log("t0", t0); console2.log("t1", t1); console2.log("pos", pos);
    console2.log("posFrac_e6", uint256(pos) * 1e6 / type(uint104).max);
    console2.log("lo", lo); console2.log("hi", hi); console2.log("x", x);
    BinState memory b; b.token0BalanceScaled = t0; b.token1BalanceScaled = t1;
    SwapMath.SwapState memory s = SwapMath.SwapState(x, 0);
    (uint256 p1, uint256 out1,,,,) = SwapMath.buyToken1InBinSpecifiedIn(b, pos, s, 0, 0, lo, hi, 0);
    uint256 spent0 = uint256(x) - s.amountSpecifiedRemainingScaled;
    console2.log("leg1 spent0", spent0); console2.log("leg1 out1", out1); console2.log("p1", p1);
    SwapMath.SwapState memory s2 = SwapMath.SwapState(out1, 0);
    (uint256 p2, uint256 back0,,,,) = SwapMath.buyToken0InBinSpecifiedIn(b, p1, s2, 0, 0, lo, hi, type(uint256).max);
    console2.log("leg2 spent1", out1 - s2.amountSpecifiedRemainingScaled); console2.log("leg2 back0", back0); console2.log("p2", p2);
    console2.log("t0 implied value of t1 at lo (t1*2^64/lo)", uint256(t1) * (1 << 64) / lo);
  }
  function test_repro01() public pure {
    _rt01(18446744073709551615, 7942154715709, 582069925089051467273525888, 10239, 885565390429279747582654072, 997169583118515205);
  }
}
