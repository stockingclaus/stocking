// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {StockingKeeper} from "../src/StockingKeeper.sol";
import {MockUSDG, MockVaultV2, MockVaultFactory} from "./mocks/StockingMocks.sol";

abstract contract StockingBase is Test {
    StockingKeeper internal keeper;
    MockUSDG internal usdg;
    MockVaultV2 internal vault;
    MockVaultV2 internal vault2;
    MockVaultFactory internal factory;

    address internal lister = makeAddr("lister");
    address internal bot = makeAddr("bot");
    uint256 internal ownerKey = 0xA11CE;
    address internal owner;

    uint256 internal constant U = 1e6; // one USDG

    function setUp() public virtual {
        vm.warp(1_766_000_000);
        owner = vm.addr(ownerKey);
        usdg = new MockUSDG();
        factory = new MockVaultFactory();
        vault = new MockVaultV2(usdg);
        vault2 = new MockVaultV2(usdg);
        factory.set(address(vault), true);
        factory.set(address(vault2), true);
        address[] memory init = new address[](1);
        init[0] = address(vault);
        keeper = new StockingKeeper(address(usdg), address(factory), lister, init);
    }

    function rule(uint256 keep, uint256 low, uint256 perDay) internal view returns (StockingKeeper.Rule memory r) {
        r = StockingKeeper.Rule({
            owner: owner,
            asset: address(usdg),
            vault: address(vault),
            keepAmount: keep,
            lowWater: low,
            maxMovePerDay: perDay,
            expiry: uint64(block.timestamp + 30 days),
            nonce: keeper.nonces(owner)
        });
    }

    function sign(StockingKeeper.Rule memory r, uint256 key) internal view returns (bytes memory) {
        (uint8 v, bytes32 rr, bytes32 s) = vm.sign(key, keeper.hashRule(r));
        return abi.encodePacked(rr, s, v);
    }

    /// @dev Sign with the owner key and publish, which makes the rule the owner's active one.
    function pub(StockingKeeper.Rule memory r) internal returns (bytes memory sig) {
        sig = sign(r, ownerKey);
        keeper.publish(r, sig);
    }

    function approveAll() internal {
        vm.startPrank(owner);
        usdg.approve(address(keeper), type(uint256).max);
        vault.approve(address(keeper), type(uint256).max);
        vm.stopPrank();
    }
}
