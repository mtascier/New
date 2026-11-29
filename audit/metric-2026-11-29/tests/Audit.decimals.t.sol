// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;
// forge-lint: disable-start(unsafe-typecast)

import {MetricOmmPoolBaseTest, Q64} from "./MetricOmmPool.base.t.sol";
import {MockERC20} from "./mocks/MockERC20.sol";
import {BinState} from "../contracts/types/PoolStorage.sol";
import {PoolStateLibrary} from "../contracts/libraries/PoolStateLibrary.sol";
import {IMetricOmmPool, PoolImmutables} from "../contracts/interfaces/IMetricOmmPool/IMetricOmmPool.sol";

interface IFeeSetter {
  function setBinAdditionalFees(int16 bin, uint16 addFeeBuyE6, uint16 addFeeSellE6) external;
}

/// @notice Value-extraction + solvency invariants under mismatched token decimals.
abstract contract AuditDecimalsBase is MetricOmmPoolBaseTest {
  function _dec0() internal pure virtual returns (uint8);
  function _dec1() internal pure virtual returns (uint8);

  function setUp() public override {
    super.setUp();
    token0 = new MockERC20("T0", "T0", _dec0());
    token1 = new MockERC20("T1", "T1", _dec1());
    (BinState[] memory nn, BinState[] memory ng) = _defaultBinStateArrays();
    pool = _deployPoolAndRegister(
      PoolDeployParams({
        priceProvider: address(oracle),
        extensions: _emptyExtensions(),
        extensionOrders: _emptyExtensionOrders(),
        immutablePriceProvider: true,
        protocolSpreadFeeE6: PROTOCOL_FEE,
        adminSpreadFeeE6: ADMIN_FEE,
        curBinDistFromProvidedPriceE6: 0,
        nonNegativeBinStates: nn,
        negativeBinStates: ng,
        protocolNotionalFeeE8: 0,
        adminNotionalFeeE8: 0,
        immutablePriceProviderForRegistry: address(oracle),
        lowestBin: -1,
        highestBin: 0
      })
    );
    for (uint256 i = 0; i < users.length; i++) {
      token0.mint(address(callers[i]), 1e40);
      token1.mint(address(callers[i]), 1e40);
      _setupUser(users[i], callers[i], address(pool));
    }
    _addLiquidity(1, -1, 0, 1e24, 0);
  }

  function _solvent() internal view {
    PoolImmutables memory imm = IMetricOmmPool(address(pool)).getImmutables();
    (uint128 t0, uint128 t1) = PoolStateLibrary._slot1(address(pool));
    assertGe(token0.balanceOf(address(pool)) * imm.token0ScaleMultiplier, t0, "insolvent token0");
    assertGe(token1.balanceOf(address(pool)) * imm.token1ScaleMultiplier, t1, "insolvent token1");
  }

  function _prices(uint256 spreadBps, uint256 priceMulE6) internal {
    uint256 mid = uint256(Q64) * priceMulE6 / 1e6;
    oracle.setBidAndAskPrice(uint128(mid * (10_000 - spreadBps) / 10_000), uint128(mid * (10_000 + spreadBps) / 10_000));
  }

  function _swap(bool z, int128 amt) internal returns (bool ok, int256 a0, int256 a1) {
    vm.prank(users[0]);
    try callers[0].swap(address(pool), users[0], z, amt, z ? 0 : type(uint128).max) returns (int256 x0, int256 x1) {
      return (true, x0, x1);
    } catch {
      return (false, 0, 0);
    }
  }

  function testFuzz_dec_roundTrip(uint128 amount, bool z, bool exactOutFirst, uint16 sp, uint32 pm, uint16 addFee, uint24 nf)
    public
  {
    uint256 unit = 10 ** (z ? _dec0() : _dec1());
    amount = uint128(bound(amount, 1, 500_000 * unit));
    _prices(bound(sp, 0, 100), bound(pm, 1, 1e12));
    addFee = uint16(bound(addFee, 0, 5_000));
    IFeeSetter(address(pool)).setBinAdditionalFees(0, addFee, addFee);
    IFeeSetter(address(pool)).setBinAdditionalFees(-1, addFee, addFee);
    pool.setPoolFees(PROTOCOL_FEE + ADMIN_FEE, uint24(bound(nf, 0, 100_000)));

    (bool ok, int256 a0, int256 a1) = _swap(z, exactOutFirst ? _i128ExactOut(amount) : _i128ExactIn(amount));
    if (!ok) return;
    _solvent();
    uint256 paid = uint256(z ? a0 : a1);
    int256 o = z ? a1 : a0;
    if (o >= 0) return;
    (bool ok2, int256 b0, int256 b1) = _swap(!z, _i128ExactIn(uint128(uint256(-o))));
    if (!ok2) return;
    _solvent();
    int256 back = z ? b0 : b1;
    if (back >= 0) return;
    assertLe(uint256(-back), paid, "round trip profit");
  }

  function testFuzz_dec_addRemove(uint256 shares, int16 lo, int16 hi, uint128 pre, bool d) public {
    lo = int16(bound(lo, -1, 0));
    hi = int16(bound(hi, lo, 0));
    shares = bound(shares, 1e6, 1e26);
    _prices(20, 1e6);
    uint256 unit = 10 ** (d ? _dec0() : _dec1());
    pre = uint128(bound(pre, 0, 400_000 * unit));
    if (pre > 0) _swap(d, _i128ExactIn(pre));
    (uint256 in0, uint256 in1) = _addLiquidity(2, lo, hi, uint104(shares), 7);
    _solvent();
    (uint256 out0, uint256 out1) = _removeLiquidity(2, lo, hi, uint104(shares), 7);
    _solvent();
    assertLe(out0, in0, "add/remove t0 profit");
    assertLe(out1, in1, "add/remove t1 profit");
  }

  /// @dev Tiny exact-out swaps: buying 1 raw unit must cost > 0.
  function testFuzz_dec_freeExactOut(uint8 n, bool z, uint32 pm) public {
    _prices(0, bound(pm, 1, 1e12));
    pool.setPoolFees(0, 0);
    n = uint8(bound(n, 1, 40));
    for (uint256 i; i < n; i++) {
      (bool ok, int256 a0, int256 a1) = _swap(z, _i128ExactOut(1));
      if (!ok) continue;
      int256 paid = z ? a0 : a1;
      int256 got = z ? a1 : a0;
      if (got < 0) assertGt(paid, 0, "got output for free");
    }
    _solvent();
  }
}

contract AuditDec6_18 is AuditDecimalsBase {
  function _dec0() internal pure override returns (uint8) { return 6; }
  function _dec1() internal pure override returns (uint8) { return 18; }
}

contract AuditDec18_6 is AuditDecimalsBase {
  function _dec0() internal pure override returns (uint8) { return 18; }
  function _dec1() internal pure override returns (uint8) { return 6; }
}

contract AuditDec6_6 is AuditDecimalsBase {
  function _dec0() internal pure override returns (uint8) { return 6; }
  function _dec1() internal pure override returns (uint8) { return 6; }
}

contract AuditDec8_18 is AuditDecimalsBase {
  function _dec0() internal pure override returns (uint8) { return 8; }
  function _dec1() internal pure override returns (uint8) { return 18; }
}
