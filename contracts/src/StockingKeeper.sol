// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice Minimal ERC-20 surface used by StockingKeeper.
interface IStockingERC20 {
    function balanceOf(address account) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @notice Minimal surface of a Morpho Vault V2 (ERC-4626 style, with `onBehalf` instead of `receiver` for shares).
interface IStockingVault {
    function asset() external view returns (address);
    function balanceOf(address account) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
    function previewRedeem(uint256 shares) external view returns (uint256);
    function previewWithdraw(uint256 assets) external view returns (uint256);
    function deposit(uint256 assets, address onBehalf) external returns (uint256 shares);
    function withdraw(uint256 assets, address receiver, address onBehalf) external returns (uint256 shares);
}

/// @notice The Morpho Vault V2 factory answers whether an address is one of its vaults.
interface IStockingVaultFactory {
    function isVaultV2(address account) external view returns (bool);
}

interface IStockingERC1271 {
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4);
}

/// @title StockingKeeper
/// @notice Keeps the amount a wallet owner chose ready in the wallet and moves the rest into a lending vault the owner picked,
/// following one EIP-712 rule the owner signed. Anyone may call `rebalance`; the contract only does what the rule allows.
/// @dev The contract never keeps a balance: USDG pulled from the owner goes into the vault in the same call (shares are
/// minted to the owner), and USDG taken out of the vault leaves to the owner and the caller in the same call.
/// Vaults come from a locked list. Adding one takes a public 48-hour wait. The lister can stop new deposits into a listed
/// vault (retire), never refills, and can never touch anyone's funds.
contract StockingKeeper {
    // ------------------------------------------------------------------ constants fixed before deploy
    /// @notice Fixed tip paid to whoever runs a rebalance that moves funds: 0.10 USDG (6 decimals), taken from the moved amount.
    uint256 public constant TIP = 100_000;
    /// @notice Smallest amount a rebalance moves: 50 USDG. Below it nothing happens, so nobody can farm tips with dust.
    uint256 public constant MIN_MOVE = 50_000_000;
    /// @notice Public wait before a proposed vault can be added to the list.
    uint256 public constant LIST_DELAY = 48 hours;
    /// @notice Hard cap on the number of listed vaults.
    uint256 public constant MAX_VAULTS = 16;

    bytes32 public constant RULE_TYPEHASH = keccak256(
        "Rule(address owner,address asset,address vault,uint256 keepAmount,uint256 lowWater,uint256 maxMovePerDay,uint64 expiry,uint64 nonce)"
    );
    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant NAME_HASH = keccak256("StockingKeeper");
    bytes32 private constant VERSION_HASH = keccak256("1");
    uint256 private constant HALF_N = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    uint8 public constant DEPOSIT = 1;
    uint8 public constant REFILL = 2;
    uint8 public constant HELD = 3;

    // ------------------------------------------------------------------ immutables
    IStockingERC20 public immutable asset;
    IStockingVaultFactory public immutable vaultFactory;
    uint256 private immutable deployChainId;
    bytes32 private immutable deployDomainSeparator;

    // ------------------------------------------------------------------ storage
    struct Rule {
        address owner;
        address asset;
        address vault;
        uint256 keepAmount;
        uint256 lowWater;
        uint256 maxMovePerDay;
        uint64 expiry;
        uint64 nonce;
    }

    struct VaultInfo {
        bool listed;
        bool retired;
        uint64 listedAt;
        uint64 pendingEta;
    }

    address public lister;
    mapping(address vault => VaultInfo) public vaultInfo;
    address[] private _vaults;

    /// @notice Current rule nonce of each owner. A rule can be published only while its nonce equals this. Publishing a rule
    /// and `revoke` both move it on, so every rule signed before (published or not) can never be published again.
    mapping(address owner => uint64) public nonces;
    /// @notice USDG moved per owner per UTC day (both directions together), checked against maxMovePerDay.
    mapping(address owner => mapping(uint256 day => uint256)) public movedOnDay;
    /// @notice Hash of the one rule each owner can be rebalanced with: the last one published (zero if none or revoked).
    mapping(address owner => bytes32) public publishedRule;

    uint256 private _lock = 1;

    // ------------------------------------------------------------------ events
    event RulePublished(address indexed owner, bytes32 indexed ruleHash, Rule rule, bytes signature);
    event Revoked(address indexed owner, uint64 newNonce);
    event Rebalanced(
        address indexed owner,
        address indexed vault,
        uint8 indexed direction,
        uint256 amount,
        uint256 tip,
        address caller,
        uint256 walletBalanceAfter
    );
    event RefillHeld(address indexed owner, address indexed vault, uint256 wanted, address caller, bytes reason);
    event VaultProposed(address indexed vault, uint64 eta);
    event VaultProposalCancelled(address indexed vault);
    event VaultListed(address indexed vault);
    event VaultRetired(address indexed vault);
    event ListerRenounced(address indexed formerLister);

    // ------------------------------------------------------------------ errors
    error NotLister();
    error ZeroAddress();
    error NotAVault(address vault);
    error WrongAsset(address vault);
    error AlreadyListed(address vault);
    error NotPending(address vault);
    error TooEarly(uint64 eta);
    error ListFull();
    error UnknownVault(address vault);
    error VaultRetiredForDeposits(address vault);
    error BadRule();
    error RuleExpired();
    error StaleNonce();
    error NotPublished();
    error BadSignature();
    error NothingToDo();
    error Reentrancy();
    error TransferFailed();
    error HoldWithoutReason();

    modifier onlyLister() {
        if (msg.sender != lister) revert NotLister();
        _;
    }

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    /// @param asset_ USDG on Robinhood Chain.
    /// @param vaultFactory_ Morpho Vault V2 factory; every listed vault must be one of its vaults.
    /// @param lister_ The only address that can propose, cancel or retire vaults (zero = nobody, list frozen at deploy).
    /// @param initialVaults Vaults listed at deploy (public in the constructor arguments).
    constructor(address asset_, address vaultFactory_, address lister_, address[] memory initialVaults) {
        if (asset_ == address(0) || vaultFactory_ == address(0)) revert ZeroAddress();
        asset = IStockingERC20(asset_);
        vaultFactory = IStockingVaultFactory(vaultFactory_);
        lister = lister_;
        deployChainId = block.chainid;
        deployDomainSeparator = _buildDomainSeparator();
        for (uint256 i = 0; i < initialVaults.length; i++) {
            _checkVault(initialVaults[i]);
            _list(initialVaults[i]);
        }
    }

    // ================================================================== vault list

    /// @notice Start the public 48-hour wait for a new vault. Checked now and again when it is added.
    function proposeVault(address vault) external onlyLister {
        _checkVault(vault);
        uint64 eta = uint64(block.timestamp + LIST_DELAY);
        vaultInfo[vault].pendingEta = eta;
        emit VaultProposed(vault, eta);
    }

    function cancelVaultProposal(address vault) external onlyLister {
        if (vaultInfo[vault].pendingEta == 0) revert NotPending(vault);
        vaultInfo[vault].pendingEta = 0;
        emit VaultProposalCancelled(vault);
    }

    /// @notice Anyone can finish a proposal once its 48 hours have passed.
    function addVault(address vault) external {
        uint64 eta = vaultInfo[vault].pendingEta;
        if (eta == 0) revert NotPending(vault);
        if (block.timestamp < eta) revert TooEarly(eta);
        _checkVault(vault);
        vaultInfo[vault].pendingEta = 0;
        _list(vault);
    }

    /// @notice Stop new deposits into a listed vault. Refills from it keep working. Cannot be undone.
    function retireVault(address vault) external onlyLister {
        VaultInfo storage info = vaultInfo[vault];
        if (!info.listed) revert UnknownVault(vault);
        info.retired = true;
        emit VaultRetired(vault);
    }

    /// @notice Give up the lister role for good: the list is then frozen as it is.
    function renounceLister() external onlyLister {
        emit ListerRenounced(lister);
        lister = address(0);
    }

    function vaults() external view returns (address[] memory) {
        return _vaults;
    }

    function _checkVault(address vault) private view {
        if (vault == address(0)) revert ZeroAddress();
        if (vaultInfo[vault].listed) revert AlreadyListed(vault);
        if (!vaultFactory.isVaultV2(vault)) revert NotAVault(vault);
        if (IStockingVault(vault).asset() != address(asset)) revert WrongAsset(vault);
    }

    function _list(address vault) private {
        if (_vaults.length >= MAX_VAULTS) revert ListFull();
        vaultInfo[vault].listed = true;
        vaultInfo[vault].listedAt = uint64(block.timestamp);
        _vaults.push(vault);
        emit VaultListed(vault);
    }

    // ================================================================== rules

    function domainSeparator() public view returns (bytes32) {
        return block.chainid == deployChainId ? deployDomainSeparator : _buildDomainSeparator();
    }

    function hashRule(Rule calldata r) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                RULE_TYPEHASH, r.owner, r.asset, r.vault, r.keepAmount, r.lowWater, r.maxMovePerDay, r.expiry, r.nonce
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
    }

    /// @notice Make a signed rule the owner's one active rule and announce it so any keeper can find it. Anyone may submit it;
    /// the signature decides. The rule must carry the owner's current nonce, and publishing moves the nonce on: the rule
    /// published before (and any other rule signed with that nonce) can no longer be published or run. To edit a rule, sign a
    /// new one with the new nonce and publish it. A signed rule that was never published cannot be run.
    function publish(Rule calldata r, bytes calldata signature) external {
        if (!_ruleShapeOk(r)) revert BadRule();
        if (block.timestamp > r.expiry) revert RuleExpired();
        if (r.nonce != nonces[r.owner]) revert StaleNonce();
        bytes32 h = hashRule(r);
        if (!_validSignature(r.owner, h, signature)) revert BadSignature();
        nonces[r.owner] = r.nonce + 1;
        publishedRule[r.owner] = h;
        emit RulePublished(r.owner, h, r, signature);
    }

    /// @notice Invalidate every rule signed so far by the caller.
    function revoke() external {
        uint64 n = nonces[msg.sender] + 1;
        nonces[msg.sender] = n;
        delete publishedRule[msg.sender];
        emit Revoked(msg.sender, n);
    }

    /// @notice What a rebalance would do right now, without the signature check (0 when the rule is not the active one).
    /// @return direction 0 nothing, DEPOSIT or REFILL. @return amount USDG it would move (tip included).
    function preview(Rule calldata r) public view returns (uint8 direction, uint256 amount) {
        if (!_ruleShapeOk(r) || block.timestamp > r.expiry || hashRule(r) != publishedRule[r.owner]) return (0, 0);
        return _plan(r);
    }

    /// @notice Move USDG between the owner's wallet and the owner's vault position as the signed rule says.
    /// Above keepAmount: the excess (capped by maxMovePerDay and the USDG allowance) goes into the vault, shares to the owner.
    /// Below lowWater: USDG comes back from the owner's shares up to keepAmount (capped by maxMovePerDay and share allowance).
    /// The caller receives TIP from the moved amount. If the vault cannot pay a refill now, nothing moves, no tip is paid,
    /// and RefillHeld is emitted so the hold is on record.
    function rebalance(Rule calldata r, bytes calldata signature)
        external
        nonReentrant
        returns (uint8 direction, uint256 amount)
    {
        _validate(r, signature);
        (direction, amount) = _plan(r);
        if (direction == 0) revert NothingToDo();

        IStockingVault vault = IStockingVault(r.vault);
        uint256 day = block.timestamp / 1 days;

        if (direction == DEPOSIT) {
            if (vaultInfo[r.vault].retired) revert VaultRetiredForDeposits(r.vault);
            movedOnDay[r.owner][day] += amount;
            _pull(r.owner, amount);
            uint256 net = amount - TIP;
            _approve(address(vault), net);
            vault.deposit(net, r.owner);
            _approve(address(vault), 0);
            _send(msg.sender, TIP);
        } else {
            try vault.withdraw(amount, address(this), r.owner) {
                movedOnDay[r.owner][day] += amount;
                _send(r.owner, amount - TIP);
                _send(msg.sender, TIP);
            } catch (bytes memory reason) {
                // An empty reason is what running out of gas looks like: bubble it instead of recording a false hold.
                if (reason.length == 0) revert HoldWithoutReason();
                emit RefillHeld(r.owner, r.vault, amount, msg.sender, reason);
                return (HELD, 0);
            }
        }
        emit Rebalanced(r.owner, r.vault, direction, amount, TIP, msg.sender, asset.balanceOf(r.owner));
    }

    // ------------------------------------------------------------------ internals

    function _ruleShapeOk(Rule calldata r) private view returns (bool) {
        return r.owner != address(0) && r.asset == address(asset) && vaultInfo[r.vault].listed
            && r.lowWater <= r.keepAmount && r.keepAmount - r.lowWater >= MIN_MOVE && r.maxMovePerDay >= MIN_MOVE;
    }

    /// Execution is bound to the owner's active rule: the hash must equal publishedRule, which only `publish` sets (with a
    /// current nonce, then moved on) and `revoke` clears. The signature is checked again, so a contract wallet that stops
    /// accepting it (ERC-1271) also stops its rule.
    function _validate(Rule calldata r, bytes calldata signature) private view returns (bytes32 h) {
        if (!_ruleShapeOk(r)) revert BadRule();
        if (block.timestamp > r.expiry) revert RuleExpired();
        h = hashRule(r);
        if (h != publishedRule[r.owner]) revert NotPublished();
        if (!_validSignature(r.owner, h, signature)) revert BadSignature();
    }

    function _plan(Rule calldata r) private view returns (uint8, uint256) {
        uint256 used = movedOnDay[r.owner][block.timestamp / 1 days];
        uint256 room = used >= r.maxMovePerDay ? 0 : r.maxMovePerDay - used;
        uint256 bal = asset.balanceOf(r.owner);
        uint256 amount;
        if (bal > r.keepAmount) {
            amount = _min(bal - r.keepAmount, room);
            amount = _min(amount, asset.allowance(r.owner, address(this)));
            if (amount < MIN_MOVE || vaultInfo[r.vault].retired) return (0, 0);
            return (DEPOSIT, amount);
        }
        if (bal < r.lowWater) {
            IStockingVault vault = IStockingVault(r.vault);
            uint256 shares = _min(vault.balanceOf(r.owner), vault.allowance(r.owner, address(this)));
            uint256 redeemable = vault.previewRedeem(shares);
            // One unit of headroom: withdraw rounds shares up, so asking for exactly previewRedeem could need one share more.
            if (redeemable > 0) redeemable -= 1;
            amount = _min(_min(r.keepAmount - bal, room), redeemable);
            if (amount < MIN_MOVE) return (0, 0);
            return (REFILL, amount);
        }
        return (0, 0);
    }

    function _validSignature(address signer, bytes32 h, bytes calldata signature) private view returns (bool) {
        if (signer.code.length > 0) {
            (bool ok, bytes memory ret) =
                signer.staticcall(abi.encodeCall(IStockingERC1271.isValidSignature, (h, signature)));
            if (ok && ret.length >= 32 && abi.decode(ret, (bytes4)) == IStockingERC1271.isValidSignature.selector) {
                return true;
            }
            // An account with delegated code (EIP-7702) may still sign with its own key: fall through to ECDSA.
        }
        if (signature.length != 65) return false;
        bytes32 rr;
        bytes32 ss;
        uint8 v;
        assembly ("memory-safe") {
            rr := calldataload(signature.offset)
            ss := calldataload(add(signature.offset, 32))
            v := byte(0, calldataload(add(signature.offset, 64)))
        }
        if (uint256(ss) > HALF_N || (v != 27 && v != 28)) return false;
        address rec = ecrecover(h, v, rr, ss);
        return rec != address(0) && rec == signer;
    }

    function _buildDomainSeparator() private view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, NAME_HASH, VERSION_HASH, block.chainid, address(this)));
    }

    function _pull(address from, uint256 amount) private {
        (bool ok, bytes memory ret) =
            address(asset).call(abi.encodeCall(IStockingERC20.transferFrom, (from, address(this), amount)));
        if (!ok || (ret.length > 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }

    function _send(address to, uint256 amount) private {
        (bool ok, bytes memory ret) = address(asset).call(abi.encodeCall(IStockingERC20.transfer, (to, amount)));
        if (!ok || (ret.length > 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }

    function _approve(address spender, uint256 amount) private {
        (bool ok, bytes memory ret) = address(asset).call(abi.encodeCall(IStockingERC20.approve, (spender, amount)));
        if (!ok || (ret.length > 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }

    function _min(uint256 a, uint256 b) private pure returns (uint256) {
        return a < b ? a : b;
    }
}
