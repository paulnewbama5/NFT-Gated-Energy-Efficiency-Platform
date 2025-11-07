import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_NFT_ID = 101;
const ERR_NFT_ALREADY_MINTED = 102;
const ERR_NFT_NOT_FOUND = 103;
const ERR_INVALID_TIER = 104;
const ERR_MAX_NFTS_EXCEEDED = 105;
const ERR_INVALID_AMOUNT = 106;
const ERR_INVALID_RECIPIENT = 107;
const ERR_TRANSFER_NOT_ALLOWED = 108;

interface NFT {
  owner: string;
  tier: string;
  mintedAt: number;
  active: boolean;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class NFTAccessMock {
  state: {
    nextNftId: number;
    maxNfts: number;
    mintFee: number;
    authorityContract: string | null;
    treasury: string;
    nfts: Map<number, NFT>;
    userNftCount: Map<string, number>;
  } = {
    nextNftId: 0,
    maxNfts: 1000,
    mintFee: 1000,
    authorityContract: null,
    treasury: "ST1TEST",
    nfts: new Map(),
    userNftCount: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];

  reset() {
    this.state = {
      nextNftId: 0,
      maxNfts: 1000,
      mintFee: 1000,
      authorityContract: null,
      treasury: "ST1TEST",
      nfts: new Map(),
      userNftCount: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (this.state.authorityContract !== null) return { ok: false, value: false };
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMintFee(fee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (fee <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    this.state.mintFee = fee;
    return { ok: true, value: true };
  }

  setTreasury(newTreasury: string): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (newTreasury === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_RECIPIENT };
    this.state.treasury = newTreasury;
    return { ok: true, value: true };
  }

  mintNft(tier: string): Result<number> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.state.nextNftId >= this.state.maxNfts) return { ok: false, value: ERR_MAX_NFTS_EXCEEDED };
    if (!["basic", "premium"].includes(tier)) return { ok: false, value: ERR_INVALID_TIER };
    if (this.state.nfts.has(this.state.nextNftId)) return { ok: false, value: ERR_NFT_ALREADY_MINTED };
    this.stxTransfers.push({ amount: this.state.mintFee, from: this.caller, to: this.state.treasury });
    const nftId = this.state.nextNftId;
    this.state.nfts.set(nftId, {
      owner: this.caller,
      tier,
      mintedAt: this.blockHeight,
      active: true,
    });
    const currentCount = this.state.userNftCount.get(this.caller) || 0;
    this.state.userNftCount.set(this.caller, currentCount + 1);
    this.state.nextNftId++;
    return { ok: true, value: nftId };
  }

  transferNft(nftId: number, recipient: string): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const nft = this.state.nfts.get(nftId);
    if (!nft) return { ok: false, value: ERR_NFT_NOT_FOUND };
    if (nft.owner !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (recipient === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_RECIPIENT };
    if (!nft.active) return { ok: false, value: ERR_TRANSFER_NOT_ALLOWED };
    this.state.nfts.set(nftId, { ...nft, owner: recipient });
    this.state.userNftCount.set(this.caller, (this.state.userNftCount.get(this.caller) || 0) - 1);
    this.state.userNftCount.set(recipient, (this.state.userNftCount.get(recipient) || 0) + 1);
    return { ok: true, value: true };
  }

  deactivateNft(nftId: number): Result<boolean> {
    const nft = this.state.nfts.get(nftId);
    if (!nft) return { ok: false, value: ERR_NFT_NOT_FOUND };
    if (nft.owner !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.nfts.set(nftId, { ...nft, active: false });
    return { ok: true, value: true };
  }

  getNft(nftId: number): NFT | null {
    return this.state.nfts.get(nftId) || null;
  }

  getUserNftCount(user: string): number {
    return this.state.userNftCount.get(user) || 0;
  }

  getNextNftId(): Result<number> {
    return { ok: true, value: this.state.nextNftId };
  }

  isOwner(user: string, nftId: number): Result<boolean> {
    const nft = this.state.nfts.get(nftId);
    if (!nft) return { ok: false, value: ERR_NFT_NOT_FOUND };
    return { ok: true, value: nft.owner === user };
  }
}

describe("NFTAccess", () => {
  let contract: NFTAccessMock;

  beforeEach(() => {
    contract = new NFTAccessMock();
    contract.reset();
  });

  it("mints NFT successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.mintNft("basic");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const nft = contract.getNft(0);
    expect(nft?.owner).toBe("ST1TEST");
    expect(nft?.tier).toBe("basic");
    expect(nft?.active).toBe(true);
    expect(contract.getUserNftCount("ST1TEST")).toBe(1);
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST1TEST" }]);
  });

  it("rejects mint without authority contract", () => {
    const result = contract.mintNft("basic");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects mint with invalid tier", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.mintNft("invalid");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_TIER);
  });

  it("rejects mint when max NFTs exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxNfts = 1;
    contract.mintNft("basic");
    const result = contract.mintNft("premium");
      expect(result.ok).toBe(false);
      expect(result.value).toBe(ERR_MAX_NFTS_EXCEEDED);
    });
      it("transfers NFT successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mintNft("basic");
    const result = contract.transferNft(0, "ST3TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const nft = contract.getNft(0);
    expect(nft?.owner).toBe("ST3TEST");
    expect(contract.getUserNftCount("ST1TEST")).toBe(0);
    expect(contract.getUserNftCount("ST3TEST")).toBe(1);
  });

  it("rejects transfer by non-owner", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mintNft("basic");
    contract.caller = "ST3FAKE";
    const result = contract.transferNft(0, "ST3TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects transfer of inactive NFT", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mintNft("basic");
    contract.deactivateNft(0);
    const result = contract.transferNft(0, "ST3TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_TRANSFER_NOT_ALLOWED);
  });

  it("deactivates NFT successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mintNft("basic");
    const result = contract.deactivateNft(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const nft = contract.getNft(0);
    expect(nft?.active).toBe(false);
  });

  it("rejects deactivate by non-owner", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mintNft("basic");
    contract.caller = "ST3FAKE";
    const result = contract.deactivateNft(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets mint fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setMintFee(2000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.mintFee).toBe(2000);
    contract.mintNft("basic");
    expect(contract.stxTransfers).toEqual([{ amount: 2000, from: "ST1TEST", to: "ST1TEST" }]);
  });

  it("sets treasury successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setTreasury("ST3TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.treasury).toBe("ST3TEST");
  });

  it("checks ownership correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mintNft("basic");
    const result = contract.isOwner("ST1TEST", 0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.isOwner("ST3FAKE", 0);
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });
});