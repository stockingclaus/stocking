// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test, console2} from "forge-std/Test.sol";
import {StockingKeeper, IStockingERC20, IStockingVault} from "../src/StockingKeeper.sol";

/// @dev Runs against a Robinhood Chain fork (chain 4663):
///   node scripts/rpc-relay.mjs 7421 & forge test --fork-url http://127.0.0.1:7421 --match-contract Fork
/// Addresses below were read from the chain on 22 Dec 2026.
contract StockingForkTest is Test {
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address constant FACTORY = 0x0FBad98595b0186dA120E41f77C102beb49f803c;
    address constant STEAKHOUSE_USDG = 0xBeEff033F34C046626B8D0A041844C5d1A5409dd;
    address constant GROVE_USDG = 0xBEEff039907422219Fb367e525954DDC092854d9;
    address constant MORPHO_BLUE = 0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010; // holds USDG; used only to fund the test wallet

    StockingKeeper keeper;
    uint256 ownerKey = 0x5170C;
    address owner;
    address bot = address(0xB07);

    function setUp() public {
        if (block.chainid != 4663) vm.skip(true);
        owner = vm.addr(ownerKey);
        address[] memory init = new address[](2);
        init[0] = STEAKHOUSE_USDG;
        init[1] = GROVE_USDG;
        keeper = new StockingKeeper(USDG, FACTORY, address(this), init);
        vm.prank(MORPHO_BLUE);
        IStockingERC20(USDG).transfer(owner, 1_300e6);
    }

    function _rule(address vault) internal view returns (StockingKeeper.Rule memory r, bytes memory sig) {
        r = StockingKeeper.Rule(owner, USDG, vault, 500e6, 400e6, 5_000e6, uint64(block.timestamp + 30 days), 0);
        (uint8 v, bytes32 rr, bytes32 s) = vm.sign(ownerKey, keeper.hashRule(r));
        sig = abi.encodePacked(rr, s, v);
    }

    function _cycle(address vault) internal {
        vm.startPrank(owner);
        IStockingERC20(USDG).approve(address(keeper), 5_000e6);
        IStockingERC20(vault).approve(address(keeper), type(uint256).max);
        vm.stopPrank();
        (StockingKeeper.Rule memory r, bytes memory sig) = _rule(vault);
        keeper.publish(r, sig);

        vm.prank(bot);
        uint256 g0 = gasleft();
        (uint8 d, uint256 a) = keeper.rebalance(r, sig);
        console2.log("rebalance deposit gas (call only)", g0 - gasleft());
        assertEq(d, 1);
        assertEq(a, 800e6);
        assertEq(IStockingERC20(USDG).balanceOf(owner), 500e6);
        uint256 shares = IStockingVault(vault).balanceOf(owner);
        assertGt(shares, 0, "shares minted to the owner");
        assertApproxEqAbs(IStockingVault(vault).previewRedeem(shares), 800e6 - keeper.TIP(), 2);
        assertEq(IStockingERC20(USDG).balanceOf(address(keeper)), 0);
        assertEq(IStockingVault(vault).balanceOf(address(keeper)), 0);

        vm.prank(owner);
        IStockingERC20(USDG).transfer(address(0xdead), 150e6); // wallet 350
        vm.prank(bot);
        g0 = gasleft();
        (d, a) = keeper.rebalance(r, sig);
        console2.log("rebalance refill gas (call only)", g0 - gasleft());
        assertEq(d, 2);
        assertEq(a, 150e6);
        assertEq(IStockingERC20(USDG).balanceOf(owner), 500e6 - keeper.TIP());
        assertEq(IStockingERC20(USDG).balanceOf(bot), 2 * keeper.TIP());
        assertEq(IStockingERC20(USDG).balanceOf(address(keeper)), 0);
    }

    function test_fork_steakhouseUsdgCycle() public {
        _cycle(STEAKHOUSE_USDG);
    }

    function test_fork_groveUsdgCycle() public {
        _cycle(GROVE_USDG);
    }

    function test_fork_listedVaultsAreFactoryVaultsOfUsdg() public view {
        address[] memory v = keeper.vaults();
        assertEq(v.length, 2);
        for (uint256 i = 0; i < v.length; i++) assertEq(IStockingVault(v[i]).asset(), USDG);
    }

    function test_fork_previewMatchesRebalance() public {
        vm.prank(owner);
        IStockingERC20(USDG).approve(address(keeper), 5_000e6);
        (StockingKeeper.Rule memory r, bytes memory sig) = _rule(STEAKHOUSE_USDG);
        keeper.publish(r, sig);
        (uint8 d, uint256 a) = keeper.preview(r);
        (uint8 d2, uint256 a2) = keeper.rebalance(r, sig);
        assertEq(d, d2);
        assertEq(a, a2);
    }
}
