// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/*
 * Generic ERC-4626 vault invariant suite (bounty-hunter template). Works on any IERC4626 directly.
 * Implement _deploy() (vault + asset + optional yield source) and _simulateYield/_simulateLoss if relevant.
 *
 *  V1 deposit->redeem round trip never returns more assets than deposited (no free money)
 *  V2 first-depositor / donation inflation: victim depositing after attacker donation loses < 1 bps
 *     NOTE: stock OZ ERC4626 (decimalsOffset=0) FAILS V2 by design (victim loses, attacker loses more).
 *     On failure also measure ATTACKER net (donation vs what attacker redeems): profit => real bug,
 *     griefing-only => usually Low/OOS. Check the target's _decimalsOffset() / dead-shares mitigation.
 *  V3 preview* functions never favor the user over the actual action (EIP-4626 rounding direction)
 *  V4 totalAssets >= convertToAssets(totalSupply) solvency after any sequence
 *  V5 all holders can always redeem everything (no stuck shares) after any sequence
 */
import {Test} from "forge-std/Test.sol";

interface IERC20Like {
  function balanceOf(address) external view returns (uint256);
  function approve(address, uint256) external returns (bool);
  function transfer(address, uint256) external returns (bool);
  function decimals() external view returns (uint8);
}

interface IERC4626Like {
  function asset() external view returns (address);
  function totalAssets() external view returns (uint256);
  function totalSupply() external view returns (uint256);
  function balanceOf(address) external view returns (uint256);
  function deposit(uint256 assets, address receiver) external returns (uint256);
  function mint(uint256 shares, address receiver) external returns (uint256);
  function withdraw(uint256 assets, address receiver, address owner) external returns (uint256);
  function redeem(uint256 shares, address receiver, address owner) external returns (uint256);
  function previewDeposit(uint256) external view returns (uint256);
  function previewMint(uint256) external view returns (uint256);
  function previewWithdraw(uint256) external view returns (uint256);
  function previewRedeem(uint256) external view returns (uint256);
  function convertToAssets(uint256) external view returns (uint256);
  function maxRedeem(address) external view returns (uint256);
}

abstract contract AuditERC4626Invariants is Test {
  IERC4626Like internal vault;
  IERC20Like internal asset;
  address internal attacker = makeAddr("attacker");
  address internal victim = makeAddr("victim");
  address internal other = makeAddr("other");

  // ======================= ADAPTER =======================
  /// deploy vault+asset, set `vault` and `asset`, fund attacker/victim/other with plenty of asset (deal()).
  function _deploy() internal virtual;
  function _simulateYield(uint256 r) internal virtual {}
  function _maxAmount() internal view virtual returns (uint256) { return 1e12 * 10 ** asset.decimals(); }
  // =======================================================

  function setUp() public virtual {
    _deploy();
    address[3] memory us = [attacker, victim, other];
    for (uint256 i; i < 3; i++) {
      vm.prank(us[i]);
      asset.approve(address(vault), type(uint256).max);
    }
  }

  function testFuzz_V1_roundTrip(uint256 a) public {
    a = bound(a, 1, _maxAmount());
    uint256 b0 = asset.balanceOf(attacker);
    vm.startPrank(attacker);
    try vault.deposit(a, attacker) returns (uint256 s) {
      if (s == 0) { vm.stopPrank(); return; }
      vault.redeem(s, attacker, attacker);
    } catch {}
    vm.stopPrank();
    assertLe(asset.balanceOf(attacker), b0, "V1: deposit/redeem profit");
  }

  function testFuzz_V2_inflation(uint256 donation, uint256 victimAmt) public {
    uint256 unit = 10 ** asset.decimals();
    donation = bound(donation, 1, 1e6 * unit);
    victimAmt = bound(victimAmt, unit, 1e6 * unit);
    vm.startPrank(attacker);
    try vault.deposit(1, attacker) {} catch { vm.stopPrank(); return; }
    asset.transfer(address(vault), donation);
    vm.stopPrank();
    vm.prank(victim);
    uint256 s;
    try vault.deposit(victimAmt, victim) returns (uint256 x) { s = x; } catch { return; }
    if (s == 0) fail(); // victim got zero shares for real money
    uint256 claim = vault.previewRedeem(s);
    assertGe(claim * 10_000, victimAmt * 9_999, "V2: victim lost >1bps to inflation");
  }

  function testFuzz_V3_previewRounding(uint256 a) public {
    a = bound(a, 1, _maxAmount());
    uint256 ps = vault.previewDeposit(a);
    vm.prank(attacker);
    uint256 s = vault.deposit(a, attacker);
    assertGe(s, ps, "V3: deposit gave fewer shares than preview");
    uint256 pa = vault.previewRedeem(s);
    vm.prank(attacker);
    uint256 got = vault.redeem(s, attacker, attacker);
    assertGe(got, pa, "V3: redeem gave fewer assets than preview");
  }

  function testFuzz_V4V5_sequence(uint256[16] calldata ops) public {
    address[3] memory us = [attacker, victim, other];
    for (uint256 i; i < ops.length; i++) {
      uint256 op = ops[i];
      address u = us[(op >> 4) % 3];
      uint256 amt = 1 + (op >> 16) % _maxAmount();
      uint256 k = op % 5;
      vm.startPrank(u);
      if (k == 0) try vault.deposit(amt, u) {} catch {}
      else if (k == 1) try vault.mint(amt, u) {} catch {}
      else if (k == 2) { uint256 sh = vault.balanceOf(u); if (sh > 0) try vault.redeem(1 + amt % sh, u, u) {} catch {} }
      else if (k == 3) try vault.withdraw(amt % (vault.convertToAssets(vault.balanceOf(u)) + 1), u, u) {} catch {}
      vm.stopPrank();
      if (k == 4) _simulateYield(op >> 16);
      assertGe(vault.totalAssets() + 1, vault.convertToAssets(vault.totalSupply()), "V4: insolvent");
    }
    for (uint256 j; j < 3; j++) {
      uint256 sh = vault.balanceOf(us[j]);
      if (sh == 0) continue;
      vm.prank(us[j]);
      try vault.redeem(sh, us[j], us[j]) {} catch { fail(); }
    }
  }
}
