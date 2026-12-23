// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {StockingKeeper} from "../src/StockingKeeper.sol";
import {MockUSDG, MockVaultV2, MockVaultFactory} from "./mocks/StockingMocks.sol";

/// @dev Random owners receive, spend, re-sign and publish, revoke and get rebalanced by random callers while the vault changes price
/// and liquidity.
contract StockingHandler is Test {
    StockingKeeper public keeper;
    MockUSDG public usdg;
    MockVaultV2 public vault;
    uint256[3] internal keys = [uint256(0x111), 0x222, 0x333];
    mapping(address => StockingKeeper.Rule) internal rules;
    mapping(address => bytes) internal sigs;
    uint256 public moves;
    uint256 public holds;
    uint256 public overCap;

    constructor(StockingKeeper k, MockUSDG u, MockVaultV2 v) {
        keeper = k;
        usdg = u;
        vault = v;
        for (uint256 i = 0; i < 3; i++) {
            address o = vm.addr(keys[i]);
            vm.startPrank(o);
            usdg.approve(address(keeper), type(uint256).max);
            vault.approve(address(keeper), type(uint256).max);
            vm.stopPrank();
            _sign(i, 500e6, 400e6, 2_000e6);
        }
    }

    function _sign(uint256 i, uint256 keep, uint256 low, uint256 cap) internal {
        address o = vm.addr(keys[i]);
        StockingKeeper.Rule memory r = StockingKeeper.Rule(o, address(usdg), address(vault), keep, low, cap,
            uint64(block.timestamp + 365 days), keeper.nonces(o));
        (uint8 v, bytes32 rr, bytes32 s) = vm.sign(keys[i], keeper.hashRule(r));
        rules[o] = r;
        sigs[o] = abi.encodePacked(rr, s, v);
        keeper.publish(r, sigs[o]);
    }

    function receive_(uint256 i, uint256 amt) external {
        usdg.mint(vm.addr(keys[i % 3]), bound(amt, 0, 5_000e6));
    }

    function spend(uint256 i, uint256 amt) external {
        address o = vm.addr(keys[i % 3]);
        uint256 b = usdg.balanceOf(o);
        if (b == 0) return;
        vm.prank(o);
        usdg.transfer(address(0xdead), bound(amt, 0, b));
    }

    function resign(uint256 i, uint256 keep, uint256 cap) external {
        uint256 k = bound(keep, 60e6, 3_000e6);
        _sign(i % 3, k, k - 50e6, bound(cap, 50e6, 10_000e6));
    }

    function revoke(uint256 i) external {
        address o = vm.addr(keys[i % 3]);
        vm.prank(o);
        keeper.revoke();
        _sign(i % 3, 500e6, 400e6, 2_000e6);
    }

    function setLiquidity(uint256 l) external {
        vault.setLiquidity(l % 3 == 0 ? type(uint256).max : bound(l, 0, 1_000e6));
    }

    function warp(uint256 s) external {
        vm.warp(block.timestamp + bound(s, 1, 2 days));
    }

    function rebalance(uint256 i, address caller) external {
        address o = vm.addr(keys[i % 3]);
        StockingKeeper.Rule memory r = rules[o];
        if (caller == address(0) || caller == address(keeper) || caller == address(vault)) caller = address(0xb07);
        vm.prank(caller);
        try keeper.rebalance(r, sigs[o]) returns (uint8 d, uint256) {
            if (d == keeper.HELD()) holds++;
            else moves++;
        } catch {}
        if (keeper.movedOnDay(o, block.timestamp / 1 days) > _maxCapSeenToday(o)) overCap++;
    }

    mapping(address => mapping(uint256 => uint256)) internal capSeen;

    function _maxCapSeenToday(address o) internal returns (uint256) {
        uint256 d = block.timestamp / 1 days;
        // a re-signed rule can raise the cap within the same day; the cap that matters is the highest signed that day
        if (rules[o].maxMovePerDay > capSeen[o][d]) capSeen[o][d] = rules[o].maxMovePerDay;
        return capSeen[o][d];
    }
}

contract StockingInvariantTest is Test {
    StockingKeeper keeper;
    MockUSDG usdg;
    MockVaultV2 vault;
    StockingHandler handler;

    function setUp() public {
        vm.warp(1_766_000_000);
        usdg = new MockUSDG();
        vault = new MockVaultV2(usdg);
        MockVaultFactory f = new MockVaultFactory();
        f.set(address(vault), true);
        address[] memory init = new address[](1);
        init[0] = address(vault);
        keeper = new StockingKeeper(address(usdg), address(f), address(0), init);
        handler = new StockingHandler(keeper, usdg, vault);
        targetContract(address(handler));
    }

    /// The contract never keeps USDG or vault shares between calls.
    function invariant_holdsNothing() public view {
        assertEq(usdg.balanceOf(address(keeper)), 0);
        assertEq(vault.balanceOf(address(keeper)), 0);
        assertEq(usdg.allowance(address(keeper), address(vault)), 0);
    }

    /// No owner is moved past the per-day cap they signed.
    function invariant_dailyCap() public view {
        assertEq(handler.overCap(), 0);
    }
}
