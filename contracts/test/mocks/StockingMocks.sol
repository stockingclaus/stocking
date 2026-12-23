// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice 6-decimal test token standing in for USDG. Optional transfer fee to prove fee-on-transfer assets are refused.
contract MockUSDG {
    string public constant symbol = "USDG";
    uint8 public constant decimals = 6;
    uint256 public totalSupply;
    uint256 public feeBps;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function setFeeBps(uint256 bps) external {
        feeBps = bps;
    }

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        totalSupply += amount;
    }

    function burn(address from, uint256 amount) external {
        balanceOf[from] -= amount;
        totalSupply -= amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _move(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a != type(uint256).max) allowance[from][msg.sender] = a - amount;
        _move(from, to, amount);
        return true;
    }

    function _move(address from, address to, uint256 amount) private {
        balanceOf[from] -= amount;
        uint256 fee = amount * feeBps / 10_000;
        balanceOf[to] += amount - fee;
        totalSupply -= fee;
    }
}

/// @notice Small Vault V2 stand-in: shares with 18 decimals, deposit(assets, onBehalf), withdraw(assets, receiver, onBehalf)
/// with share allowance, a settable share price and a settable liquidity limit for withdrawals.
contract MockVaultV2 {
    MockUSDG public immutable token;
    string public constant symbol = "mvUSDG";
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    uint256 public totalAssets;
    uint256 public liquidity = type(uint256).max;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    error InsufficientLiquidity();

    constructor(MockUSDG t) {
        token = t;
    }

    function asset() external view returns (address) {
        return address(token);
    }

    function setLiquidity(uint256 l) external {
        liquidity = l;
    }

    /// @dev Simulates interest (or a loss) by changing assets without changing shares.
    function setTotalAssets(uint256 a) external {
        if (a > token.balanceOf(address(this))) token.mint(address(this), a - token.balanceOf(address(this)));
        totalAssets = a;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function previewDeposit(uint256 assets) public view returns (uint256) {
        return assets * (totalSupply + 1e12) / (totalAssets + 1);
    }

    function previewRedeem(uint256 shares) public view returns (uint256) {
        return shares * (totalAssets + 1) / (totalSupply + 1e12);
    }

    function previewWithdraw(uint256 assets) public view returns (uint256) {
        uint256 num = assets * (totalSupply + 1e12);
        uint256 den = totalAssets + 1;
        return (num + den - 1) / den;
    }

    function deposit(uint256 assets, address onBehalf) public virtual returns (uint256 shares) {
        shares = previewDeposit(assets);
        token.transferFrom(msg.sender, address(this), assets);
        totalAssets += assets;
        totalSupply += shares;
        balanceOf[onBehalf] += shares;
    }

    function withdraw(uint256 assets, address receiver, address onBehalf) external returns (uint256 shares) {
        if (assets > liquidity) revert InsufficientLiquidity();
        shares = previewWithdraw(assets);
        if (msg.sender != onBehalf) {
            uint256 a = allowance[onBehalf][msg.sender];
            if (a != type(uint256).max) allowance[onBehalf][msg.sender] = a - shares;
        }
        balanceOf[onBehalf] -= shares;
        totalSupply -= shares;
        totalAssets -= assets;
        if (liquidity != type(uint256).max) liquidity -= assets;
        token.transfer(receiver, assets);
    }
}

contract MockVaultFactory {
    mapping(address => bool) public isVaultV2;

    function set(address v, bool on) external {
        isVaultV2[v] = on;
    }
}

/// @notice ERC-1271 wallet owned by one EOA key.
contract MockSmartWallet {
    address public immutable signer;

    constructor(address s) {
        signer = s;
    }

    function isValidSignature(bytes32 h, bytes calldata sig) external view returns (bytes4) {
        (uint8 v, bytes32 r, bytes32 s) = (uint8(sig[64]), bytes32(sig[0:32]), bytes32(sig[32:64]));
        return ecrecover(h, v, r, s) == signer ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }

    function call(address to, bytes calldata data) external returns (bytes memory) {
        require(msg.sender == signer, "not signer");
        (bool ok, bytes memory ret) = to.call(data);
        require(ok, "call failed");
        return ret;
    }
}
