import { describe, it, expect, beforeEach } from "vitest";
import { uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_AMOUNT = 101;
const ERR_INVALID_RECIPIENT = 102;
const ERR_INSUFFICIENT_BALANCE = 103;
const ERR_INVALID_SUPPLY = 104;
const ERR_TRANSFER_NOT_ALLOWED = 105;
const ERR_INVALID_MINT_RATE = 106;
const ERR_INVALID_BURN_ID = 107;
const ERR_ALREADY_LOCKED = 108;
const ERR_INVALID_LOCK_AMOUNT = 109;

interface LockedTokens {
  owner: string;
  amount: number;
  unlockHeight: number;
}

interface TokenInfo {
  totalSupply: number;
  mintRate: number;
  treasury: string;
  locked: boolean;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class EcoTokenMock {
  state: {
    totalSupply: number;
    mintRate: number;
    authorityContract: string | null;
    treasury: string;
    tokenLocked: boolean;
    balances: Map<string, number>;
    lockedTokens: Map<number, LockedTokens>;
  } = {
    totalSupply: 1000000,
    mintRate: 100,
    authorityContract: null,
    treasury: "ST1TEST",
    tokenLocked: false,
    balances: new Map(),
    lockedTokens: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";

  reset() {
    this.state = {
      totalSupply: 1000000,
      mintRate: 100,
      authorityContract: null,
      treasury: "ST1TEST",
      tokenLocked: false,
      balances: new Map(),
      lockedTokens: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (this.state.authorityContract !== null)
      return { ok: false, value: false };
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMintRate(rate: number): Result<boolean> {
    if (!this.state.authorityContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (rate <= 0) return { ok: false, value: ERR_INVALID_MINT_RATE };
    this.state.mintRate = rate;
    return { ok: true, value: true };
  }

  setTreasury(newTreasury: string): Result<boolean> {
    if (!this.state.authorityContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newTreasury === "SP000000000000000000002Q6VF78")
      return { ok: false, value: ERR_INVALID_RECIPIENT };
    this.state.treasury = newTreasury;
    return { ok: true, value: true };
  }

  lockTokens(): Result<boolean> {
    if (!this.state.authorityContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.state.tokenLocked) return { ok: false, value: ERR_ALREADY_LOCKED };
    this.state.tokenLocked = true;
    return { ok: true, value: true };
  }

  mintTokens(amount: number, recipient: string): Result<boolean> {
    if (!this.state.authorityContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.state.tokenLocked)
      return { ok: false, value: ERR_TRANSFER_NOT_ALLOWED };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (recipient === "SP000000000000000000002Q6VF78")
      return { ok: false, value: ERR_INVALID_RECIPIENT };
    if (amount > this.state.mintRate)
      return { ok: false, value: ERR_INVALID_AMOUNT };
    this.state.balances.set(
      recipient,
      (this.state.balances.get(recipient) || 0) + amount
    );
    this.state.totalSupply += amount;
    return { ok: true, value: true };
  }

  transferTokens(amount: number, recipient: string): Result<boolean> {
    if (!this.state.authorityContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (recipient === "SP000000000000000000002Q6VF78")
      return { ok: false, value: ERR_INVALID_RECIPIENT };
    const senderBalance = this.state.balances.get(this.caller) || 0;
    if (amount > senderBalance)
      return { ok: false, value: ERR_INSUFFICIENT_BALANCE };
    this.state.balances.set(this.caller, senderBalance - amount);
    this.state.balances.set(
      recipient,
      (this.state.balances.get(recipient) || 0) + amount
    );
    return { ok: true, value: true };
  }

  lockUserTokens(amount: number, unlockHeight: number): Result<number> {
    if (!this.state.authorityContract)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    const senderBalance = this.state.balances.get(this.caller) || 0;
    if (amount > senderBalance)
      return { ok: false, value: ERR_INVALID_LOCK_AMOUNT };
    if (unlockHeight <= this.blockHeight)
      return { ok: false, value: ERR_INVALID_AMOUNT };
    const lockId = this.state.totalSupply;
    this.state.balances.set(this.caller, senderBalance - amount);
    this.state.lockedTokens.set(lockId, {
      owner: this.caller,
      amount,
      unlockHeight,
    });
    return { ok: true, value: lockId };
  }

  unlockTokens(lockId: number): Result<boolean> {
    const lock = this.state.lockedTokens.get(lockId);
    if (!lock) return { ok: false, value: ERR_INVALID_BURN_ID };
    if (lock.owner !== this.caller)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.blockHeight < lock.unlockHeight)
      return { ok: false, value: ERR_TRANSFER_NOT_ALLOWED };
    this.state.balances.set(
      this.caller,
      (this.state.balances.get(this.caller) || 0) + lock.amount
    );
    this.state.lockedTokens.delete(lockId);
    return { ok: true, value: true };
  }

  getBalance(user: string): number {
    return this.state.balances.get(user) || 0;
  }

  getTotalSupply(): Result<number> {
    return { ok: true, value: this.state.totalSupply };
  }

  getLockedTokens(lockId: number): LockedTokens | null {
    return this.state.lockedTokens.get(lockId) || null;
  }

  getTokenInfo(): Result<TokenInfo> {
    return {
      ok: true,
      value: {
        totalSupply: this.state.totalSupply,
        mintRate: this.state.mintRate,
        treasury: this.state.treasury,
        locked: this.state.tokenLocked,
      },
    };
  }
}

describe("EcoToken", () => {
  let contract: EcoTokenMock;

  beforeEach(() => {
    contract = new EcoTokenMock();
    contract.reset();
  });

  it("mints tokens successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.mintTokens(50, "ST3TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.getBalance("ST3TEST")).toBe(50);
    expect(contract.getTotalSupply().value).toBe(1000050);
  });

  it("rejects mint without authority contract", () => {
    const result = contract.mintTokens(50, "ST3TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects mint when tokens locked", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.lockTokens();
    const result = contract.mintTokens(50, "ST3TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_TRANSFER_NOT_ALLOWED);
  });

  it("transfers tokens successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mintTokens(100, "ST1TEST");
    const result = contract.transferTokens(50, "ST3TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.getBalance("ST1TEST")).toBe(50);
    expect(contract.getBalance("ST3TEST")).toBe(50);
  });

  it("rejects transfer with insufficient balance", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.transferTokens(50, "ST3TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INSUFFICIENT_BALANCE);
  });

  it("locks tokens successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mintTokens(100, "ST1TEST");
    const result = contract.lockUserTokens(50, 100);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1000100);
    const lock = contract.getLockedTokens(1000100);
    expect(lock?.amount).toBe(50);
    expect(lock?.unlockHeight).toBe(100);
    expect(contract.getBalance("ST1TEST")).toBe(50);
  });

  it("unlocks tokens successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mintTokens(100, "ST1TEST");
    contract.lockUserTokens(50, 100);
    contract.blockHeight = 100;
    const result = contract.unlockTokens(1000100);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.getBalance("ST1TEST")).toBe(100);
    expect(contract.getLockedTokens(1000100)).toBe(null);
  });

  it("rejects unlock by non-owner", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mintTokens(100, "ST1TEST");
    contract.lockUserTokens(50, 100);
    contract.caller = "ST3FAKE";
    const result = contract.unlockTokens(1000100);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets mint rate successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setMintRate(200);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.mintRate).toBe(200);
  });

  it("sets treasury successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setTreasury("ST3TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.treasury).toBe("ST3TEST");
  });

  it("locks tokens globally successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.lockTokens();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.tokenLocked).toBe(true);
  });
});
