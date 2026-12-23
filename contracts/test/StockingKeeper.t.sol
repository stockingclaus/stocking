// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {StockingBase} from "./StockingBase.sol";
import {StockingKeeper} from "../src/StockingKeeper.sol";
import {MockUSDG, MockVaultV2, MockSmartWallet} from "./mocks/StockingMocks.sol";

contract StockingKeeperTest is StockingBase {
    // ------------------------------------------------------------ the two directions (the order's worked example)

    function test_depositExcessAboveKeep() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        vm.prank(bot);
        (uint8 dir, uint256 amount) = keeper.rebalance(r, sig);
        assertEq(dir, keeper.DEPOSIT());
        assertEq(amount, 800 * U);
        assertEq(usdg.balanceOf(owner), 500 * U);
        assertEq(usdg.balanceOf(bot), keeper.TIP());
        assertApproxEqAbs(vault.previewRedeem(vault.balanceOf(owner)), 800 * U - keeper.TIP(), 2);
        assertEq(usdg.balanceOf(address(keeper)), 0);
        assertEq(vault.balanceOf(address(keeper)), 0);
        assertEq(usdg.allowance(address(keeper), address(vault)), 0);
    }

    function test_refillBelowLowWater() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        keeper.rebalance(r, sig);
        // owner spends down to 350
        vm.prank(owner);
        usdg.transfer(address(0xdead), 150 * U);
        assertEq(usdg.balanceOf(owner), 350 * U);
        vm.prank(bot);
        (uint8 dir, uint256 amount) = keeper.rebalance(r, sig);
        assertEq(dir, keeper.REFILL());
        assertEq(amount, 150 * U);
        assertEq(usdg.balanceOf(owner), 500 * U - keeper.TIP());
        assertEq(usdg.balanceOf(address(keeper)), 0);
    }

    function test_insideBandDoesNothing() public {
        approveAll();
        usdg.mint(owner, 450 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        vm.expectRevert(StockingKeeper.NothingToDo.selector);
        keeper.rebalance(r, sig);
        (uint8 d,) = keeper.preview(r);
        assertEq(d, 0);
    }

    function test_dustBelowMinMoveDoesNothing() public {
        approveAll();
        usdg.mint(owner, 500 * U + keeper.MIN_MOVE() - 1);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        vm.expectRevert(StockingKeeper.NothingToDo.selector);
        keeper.rebalance(r, sig);
    }

    // ------------------------------------------------------------ caps

    function test_maxMovePerDayCapsAndResets() public {
        approveAll();
        usdg.mint(owner, 1500 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 300 * U);
        bytes memory sig = pub(r);
        (, uint256 a1) = keeper.rebalance(r, sig);
        assertEq(a1, 300 * U);
        vm.expectRevert(StockingKeeper.NothingToDo.selector);
        keeper.rebalance(r, sig);
        vm.warp(block.timestamp + 1 days);
        (, uint256 a2) = keeper.rebalance(r, sig);
        assertEq(a2, 300 * U);
        assertEq(usdg.balanceOf(owner), 900 * U);
    }

    function test_dailyCapCountsBothDirections() public {
        approveAll();
        usdg.mint(owner, 800 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 320 * U);
        bytes memory sig = pub(r);
        keeper.rebalance(r, sig); // 300 in
        vm.prank(owner);
        usdg.transfer(address(0xdead), 200 * U); // wallet 300
        // 300 of the 320 daily cap is used: 20 USDG of room is below MIN_MOVE, so the refill waits for the next day
        vm.expectRevert(StockingKeeper.NothingToDo.selector);
        keeper.rebalance(r, sig);
        vm.warp(block.timestamp + 1 days);
        (uint8 d, uint256 a) = keeper.rebalance(r, sig);
        assertEq(d, keeper.REFILL());
        assertEq(a, 200 * U);
    }

    function test_usdgAllowanceCapsDeposit() public {
        usdg.mint(owner, 1300 * U);
        vm.prank(owner);
        usdg.approve(address(keeper), 100 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        (, uint256 a) = keeper.rebalance(r, pub(r));
        assertEq(a, 100 * U);
        assertEq(usdg.allowance(owner, address(keeper)), 0);
    }

    function test_approvalRevokedStopsBothDirections() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        keeper.rebalance(r, sig);
        vm.startPrank(owner);
        usdg.approve(address(keeper), 0);
        vault.approve(address(keeper), 0);
        vm.stopPrank();
        usdg.mint(owner, 200 * U);
        vm.expectRevert(StockingKeeper.NothingToDo.selector);
        keeper.rebalance(r, sig);
        vm.prank(owner);
        usdg.transfer(address(0xdead), 400 * U);
        vm.expectRevert(StockingKeeper.NothingToDo.selector);
        keeper.rebalance(r, sig);
    }

    // ------------------------------------------------------------ vault liquidity

    function test_refillHeldWhenVaultLacksLiquidity() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        keeper.rebalance(r, sig);
        vm.prank(owner);
        usdg.transfer(address(0xdead), 400 * U);
        vault.setLiquidity(10 * U);
        uint256 botBefore = usdg.balanceOf(bot);
        vm.expectEmit(true, true, false, false);
        emit StockingKeeper.RefillHeld(owner, address(vault), 400 * U, bot, "");
        vm.prank(bot);
        (uint8 d, uint256 a) = keeper.rebalance(r, sig);
        assertEq(d, keeper.HELD());
        assertEq(a, 0);
        assertEq(usdg.balanceOf(bot), botBefore, "no tip on a hold");
        assertEq(keeper.movedOnDay(owner, block.timestamp / 1 days), 800 * U, "hold does not use the daily cap");
        assertEq(usdg.balanceOf(owner), 100 * U);
    }

    function test_outOfGasHoldBubbles() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        keeper.rebalance(r, sig);
        vm.prank(owner);
        usdg.transfer(address(0xdead), 400 * U);
        BurnGasVault burner = new BurnGasVault();
        vm.etch(address(vault), address(burner).code);
        vm.expectRevert(StockingKeeper.HoldWithoutReason.selector);
        keeper.rebalance(r, sig);
    }

    // ------------------------------------------------------------ signatures, expiry, revoke

    function test_expiredRule() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        vm.warp(r.expiry + 1);
        vm.expectRevert(StockingKeeper.RuleExpired.selector);
        keeper.rebalance(r, sig);
        (uint8 d,) = keeper.preview(r);
        assertEq(d, 0);
    }

    function test_revokeKillsEveryOldRule() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        assertEq(keeper.publishedRule(owner), keeper.hashRule(r));
        assertEq(keeper.nonces(owner), 1, "publish moves the nonce on");
        // a second rule signed earlier with the same nonce, never published
        StockingKeeper.Rule memory spare = r;
        spare.keepAmount = 600 * U;
        bytes memory spareSig = sign(spare, ownerKey);
        vm.prank(owner);
        keeper.revoke();
        assertEq(keeper.publishedRule(owner), bytes32(0));
        assertEq(keeper.nonces(owner), 2);
        vm.expectRevert(StockingKeeper.NotPublished.selector);
        keeper.rebalance(r, sig);
        vm.expectRevert(StockingKeeper.StaleNonce.selector);
        keeper.publish(r, sig);
        vm.expectRevert(StockingKeeper.StaleNonce.selector);
        keeper.publish(spare, spareSig);
        (uint8 d,) = keeper.preview(r);
        assertEq(d, 0);
        StockingKeeper.Rule memory r2 = rule(500 * U, 400 * U, 5000 * U);
        assertEq(r2.nonce, 2);
        keeper.rebalance(r2, pub(r2));
    }

    function test_oldRuleDeadAfterReplacement() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory oldRule = rule(500 * U, 400 * U, 5000 * U);
        bytes memory oldSig = pub(oldRule);
        // edit: a new rule with a higher keep line, signed with the moved-on nonce and published
        StockingKeeper.Rule memory newRule = rule(1200 * U, 1100 * U, 5000 * U);
        assertEq(newRule.nonce, 1);
        bytes memory newSig = pub(newRule);
        assertEq(keeper.publishedRule(owner), keeper.hashRule(newRule));
        // the old rule would deposit 800 USDG; it can neither run nor be published again
        vm.prank(bot);
        vm.expectRevert(StockingKeeper.NotPublished.selector);
        keeper.rebalance(oldRule, oldSig);
        vm.expectRevert(StockingKeeper.StaleNonce.selector);
        keeper.publish(oldRule, oldSig);
        (uint8 dOld,) = keeper.preview(oldRule);
        assertEq(dOld, 0);
        // the new rule runs with its own numbers
        vm.prank(bot);
        (uint8 d, uint256 a) = keeper.rebalance(newRule, newSig);
        assertEq(d, keeper.DEPOSIT());
        assertEq(a, 100 * U);
        assertEq(usdg.balanceOf(owner), 1200 * U);
    }

    function test_signedButUnpublishedRuleCannotRun() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = sign(r, ownerKey);
        vm.expectRevert(StockingKeeper.NotPublished.selector);
        keeper.rebalance(r, sig);
        (uint8 d,) = keeper.preview(r);
        assertEq(d, 0);
        keeper.publish(r, sig); // anyone holding the signature may publish it while the nonce is current
        (d,) = keeper.preview(r);
        assertEq(d, keeper.DEPOSIT());
    }

    function test_wrongSignerRejected() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory s_ = sign(r, 0xB0B);
        vm.expectRevert(StockingKeeper.BadSignature.selector);
        keeper.publish(r, s_);
        vm.expectRevert(StockingKeeper.NotPublished.selector);
        keeper.rebalance(r, s_);
    }

    function test_tamperedRuleRejected() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = sign(r, ownerKey);
        r.keepAmount = 600 * U;
        vm.expectRevert(StockingKeeper.BadSignature.selector);
        keeper.publish(r, sig);
    }

    function test_highSRejected() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        (uint8 v, bytes32 rr, bytes32 s) = vm.sign(ownerKey, keeper.hashRule(r));
        uint256 n = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
        bytes memory flipped = abi.encodePacked(rr, bytes32(n - uint256(s)), v == 27 ? uint8(28) : uint8(27));
        vm.expectRevert(StockingKeeper.BadSignature.selector);
        keeper.publish(r, flipped);
    }

    function test_shortSignatureRejected() public {
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        vm.expectRevert(StockingKeeper.BadSignature.selector);
        keeper.publish(r, hex"1234");
    }

    function test_badRuleShapes() public {
        StockingKeeper.Rule memory r = rule(500 * U, 600 * U, 5000 * U); // low above keep
        bytes memory sig = sign(r, ownerKey);
        vm.expectRevert(StockingKeeper.BadRule.selector);
        keeper.rebalance(r, sig);
        r = rule(500 * U, 490 * U, 5000 * U); // band narrower than MIN_MOVE
        bytes memory s_ = sign(r, ownerKey);
        vm.expectRevert(StockingKeeper.BadRule.selector);
        keeper.rebalance(r, s_);
        r = rule(500 * U, 400 * U, 1 * U); // per-day cap below MIN_MOVE
        s_ = sign(r, ownerKey);
        vm.expectRevert(StockingKeeper.BadRule.selector);
        keeper.rebalance(r, s_);
        r = rule(500 * U, 400 * U, 5000 * U);
        r.vault = address(vault2); // not listed
        s_ = sign(r, ownerKey);
        vm.expectRevert(StockingKeeper.BadRule.selector);
        keeper.rebalance(r, s_);
        r = rule(500 * U, 400 * U, 5000 * U);
        r.asset = address(0xBEEF);
        s_ = sign(r, ownerKey);
        vm.expectRevert(StockingKeeper.BadRule.selector);
        keeper.rebalance(r, s_);
    }

    function test_smartWalletOwnerVia1271() public {
        MockSmartWallet w = new MockSmartWallet(vm.addr(0xCAFE));
        usdg.mint(address(w), 1000 * U);
        vm.startPrank(vm.addr(0xCAFE));
        w.call(address(usdg), abi.encodeCall(MockUSDG.approve, (address(keeper), type(uint256).max)));
        vm.stopPrank();
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        r.owner = address(w);
        r.nonce = 0;
        bytes memory sig = sign(r, 0xCAFE);
        keeper.publish(r, sig);
        (, uint256 a) = keeper.rebalance(r, sig);
        assertEq(a, 500 * U);
        assertGt(vault.balanceOf(address(w)), 0);
    }

    function test_domainChangesWithChainId() public {
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes32 h1 = keeper.hashRule(r);
        vm.chainId(1);
        assertTrue(keeper.hashRule(r) != h1);
    }

    function test_fakeVaultCannotBeNamedInARule() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        r.vault = address(new MockVaultV2(usdg)); // not from the factory, not listed
        bytes memory s_ = sign(r, ownerKey);
        vm.expectRevert(StockingKeeper.BadRule.selector);
        keeper.rebalance(r, s_);
    }

    // ------------------------------------------------------------ asset quirks

    function test_feeOnTransferAssetReverts() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        usdg.setFeeBps(10);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        vm.expectRevert();
        keeper.rebalance(r, sig);
        assertEq(usdg.balanceOf(address(keeper)), 0);
    }

    // ------------------------------------------------------------ reentrancy

    function test_reentrantVaultBlocked() public {
        ReentrantVault rv = new ReentrantVault(usdg, keeper);
        factory.set(address(rv), true);
        vm.prank(lister);
        keeper.proposeVault(address(rv));
        vm.warp(block.timestamp + 48 hours);
        keeper.addVault(address(rv));
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        r.vault = address(rv);
        bytes memory sig = pub(r);
        rv.arm(r, sig);
        vm.expectRevert(StockingKeeper.Reentrancy.selector);
        keeper.rebalance(r, sig);
    }

    // ------------------------------------------------------------ list + timelock

    function test_listTimelock() public {
        vm.expectRevert(StockingKeeper.NotLister.selector);
        keeper.proposeVault(address(vault2));
        vm.prank(lister);
        keeper.proposeVault(address(vault2));
        vm.expectRevert(abi.encodeWithSelector(StockingKeeper.TooEarly.selector, uint64(block.timestamp + 48 hours)));
        keeper.addVault(address(vault2));
        vm.warp(block.timestamp + 48 hours - 1);
        vm.expectRevert();
        keeper.addVault(address(vault2));
        vm.warp(block.timestamp + 1);
        keeper.addVault(address(vault2)); // anyone
        (bool listed,,,) = keeper.vaultInfo(address(vault2));
        assertTrue(listed);
        assertEq(keeper.vaults().length, 2);
    }

    function test_cancelProposal() public {
        vm.prank(lister);
        keeper.proposeVault(address(vault2));
        vm.prank(lister);
        keeper.cancelVaultProposal(address(vault2));
        vm.warp(block.timestamp + 3 days);
        vm.expectRevert(abi.encodeWithSelector(StockingKeeper.NotPending.selector, address(vault2)));
        keeper.addVault(address(vault2));
    }

    function test_listingChecksFactoryAndAsset() public {
        MockVaultV2 rogue = new MockVaultV2(usdg);
        vm.prank(lister);
        vm.expectRevert(abi.encodeWithSelector(StockingKeeper.NotAVault.selector, address(rogue)));
        keeper.proposeVault(address(rogue));
        MockVaultV2 other = new MockVaultV2(new MockUSDG());
        factory.set(address(other), true);
        vm.prank(lister);
        vm.expectRevert(abi.encodeWithSelector(StockingKeeper.WrongAsset.selector, address(other)));
        keeper.proposeVault(address(other));
        vm.prank(lister);
        vm.expectRevert(abi.encodeWithSelector(StockingKeeper.AlreadyListed.selector, address(vault)));
        keeper.proposeVault(address(vault));
    }

    function test_factoryCanDelistBeforeAdd() public {
        vm.prank(lister);
        keeper.proposeVault(address(vault2));
        factory.set(address(vault2), false);
        vm.warp(block.timestamp + 48 hours);
        vm.expectRevert(abi.encodeWithSelector(StockingKeeper.NotAVault.selector, address(vault2)));
        keeper.addVault(address(vault2));
    }

    function test_retireStopsDepositsNotRefills() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory sig = pub(r);
        keeper.rebalance(r, sig);
        vm.prank(lister);
        keeper.retireVault(address(vault));
        usdg.mint(owner, 100 * U);
        vm.expectRevert(StockingKeeper.NothingToDo.selector);
        keeper.rebalance(r, sig);
        vm.prank(owner);
        usdg.transfer(address(0xdead), 400 * U);
        (uint8 d,) = keeper.rebalance(r, sig);
        assertEq(d, keeper.REFILL());
    }

    function test_renounceFreezesList() public {
        vm.prank(lister);
        keeper.renounceLister();
        assertEq(keeper.lister(), address(0));
        vm.prank(lister);
        vm.expectRevert(StockingKeeper.NotLister.selector);
        keeper.proposeVault(address(vault2));
    }

    function test_listFull() public {
        for (uint256 i = 1; i < keeper.MAX_VAULTS(); i++) {
            MockVaultV2 v = new MockVaultV2(usdg);
            factory.set(address(v), true);
            vm.prank(lister);
            keeper.proposeVault(address(v));
            vm.warp(block.timestamp + 48 hours);
            keeper.addVault(address(v));
        }
        MockVaultV2 last = new MockVaultV2(usdg);
        factory.set(address(last), true);
        vm.prank(lister);
        keeper.proposeVault(address(last));
        vm.warp(block.timestamp + 48 hours);
        vm.expectRevert(StockingKeeper.ListFull.selector);
        keeper.addVault(address(last));
    }

    function test_listerCannotMoveFunds() public {
        approveAll();
        usdg.mint(owner, 1300 * U);
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        r.owner = owner;
        // the lister signing a rule for the owner fails: only the owner's key counts
        bytes memory s_ = sign(r, 0x1157);
        vm.expectRevert(StockingKeeper.BadSignature.selector);
        keeper.publish(r, s_);
    }

    function test_constructorRejectsBadInitialVault() public {
        address[] memory init = new address[](1);
        init[0] = address(new MockVaultV2(usdg));
        vm.expectRevert(abi.encodeWithSelector(StockingKeeper.NotAVault.selector, init[0]));
        new StockingKeeper(address(usdg), address(factory), lister, init);
    }

    function test_publishNeedsValidSignature() public {
        StockingKeeper.Rule memory r = rule(500 * U, 400 * U, 5000 * U);
        bytes memory s_ = sign(r, 0xB0B);
        vm.expectRevert(StockingKeeper.BadSignature.selector);
        keeper.publish(r, s_);
    }

    // ------------------------------------------------------------ fuzz

    function testFuzz_neverKeepsBalanceAndRespectsBand(uint96 start, uint64 keepU, uint64 bandU, uint64 capU) public {
        uint256 keep = bound(keepU, 60, 1_000_000) * U;
        uint256 band = bound(bandU, 50, 59) * U;
        if (band > keep) band = keep;
        uint256 cap = bound(capU, 50, 2_000_000) * U;
        uint256 bal = bound(start, 0, 5_000_000 * U);
        approveAll();
        usdg.mint(owner, bal);
        StockingKeeper.Rule memory r = rule(keep, keep - band, cap);
        bytes memory sig = pub(r);
        (uint8 d, uint256 a) = keeper.preview(r);
        if (d == 0) {
            vm.expectRevert(StockingKeeper.NothingToDo.selector);
            keeper.rebalance(r, sig);
            return;
        }
        (uint8 d2, uint256 a2) = keeper.rebalance(r, sig);
        assertEq(d2, d);
        assertEq(a2, a);
        assertLe(a, cap);
        assertGe(a, keeper.MIN_MOVE());
        assertGe(usdg.balanceOf(owner), keep);
        assertEq(usdg.balanceOf(address(keeper)), 0);
    }

    function testFuzz_refillNeverOvershootsKeep(uint64 spendU, uint64 capU) public {
        approveAll();
        usdg.mint(owner, 10_000 * U);
        StockingKeeper.Rule memory r = rule(1000 * U, 900 * U, 1_000_000 * U);
        bytes memory sig = pub(r);
        keeper.rebalance(r, sig);
        uint256 spend = bound(spendU, 101, 1000) * U;
        vm.prank(owner);
        usdg.transfer(address(0xdead), spend);
        r = rule(1000 * U, 900 * U, bound(capU, 50, 1_000_000) * U);
        // a new day so the cap starts fresh for the second rule shape
        vm.warp(block.timestamp + 1 days);
        bytes memory sig2 = pub(r);
        (uint8 d, uint256 a) = keeper.preview(r);
        if (d == 0) return;
        keeper.rebalance(r, sig2);
        assertLe(usdg.balanceOf(owner), 1000 * U);
        assertEq(a <= spend, true);
        assertEq(usdg.balanceOf(address(keeper)), 0);
    }
}

/// @dev Vault that burns all gas in withdraw (used to prove an out-of-gas hold is not recorded as a liquidity hold).
contract BurnGasVault {
    function asset() external pure returns (address) {
        return address(0);
    }

    function balanceOf(address) external pure returns (uint256) {
        return 1e30;
    }

    function allowance(address, address) external pure returns (uint256) {
        return type(uint256).max;
    }

    function previewRedeem(uint256) external pure returns (uint256) {
        return 1e30;
    }

    function withdraw(uint256, address, address) external pure returns (uint256) {
        while (true) {}
        return 0;
    }
}

contract ReentrantVault is MockVaultV2 {
    StockingKeeper internal immutable k;
    StockingKeeper.Rule internal saved;
    bytes internal savedSig;
    bool internal armed;

    constructor(MockUSDG t, StockingKeeper k_) MockVaultV2(t) {
        k = k_;
    }

    function arm(StockingKeeper.Rule memory r, bytes memory sig) external {
        saved = r;
        savedSig = sig;
        armed = true;
    }

    function deposit(uint256 assets, address onBehalf) public override returns (uint256) {
        if (armed) {
            armed = false;
            k.rebalance(saved, savedSig);
        }
        return super.deposit(assets, onBehalf);
    }
}
