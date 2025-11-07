import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_HOME_DATA = 101;
const ERR_INVALID_AUDIT_ID = 102;
const ERR_RECOMMENDATION_NOT_FOUND = 103;
const ERR_INVALID_RECOMMENDATION = 104;
const ERR_NFT_NOT_OWNED = 105;
const ERR_INVALID_SAVINGS = 106;
const ERR_AUDIT_NOT_FOUND = 107;
const ERR_INVALID_TIMESTAMP = 108;
const ERR_INVALID_PRIORITY = 109;
const ERR_INVALID_CATEGORY = 110;

interface Audit {
  user: string;
  homeSize: number;
  applianceCount: number;
  energyUsage: number;
  location: string;
  timestamp: number;
  status: boolean;
}

interface Recommendation {
  auditId: number;
  description: string;
  category: string;
  estimatedSavings: number;
  priority: number;
  timestamp: number;
  implemented: boolean;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class RecommendationEngineMock {
  state: {
    nextAuditId: number;
    authorityContract: string | null;
    minSavingsThreshold: number;
    maxRecommendations: number;
    audits: Map<number, Audit>;
    recommendations: Map<number, Recommendation>;
  } = {
    nextAuditId: 0,
    authorityContract: null,
    minSavingsThreshold: 100,
    maxRecommendations: 10,
    audits: new Map(),
    recommendations: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  nftOwners: Map<number, string> = new Map();

  reset() {
    this.state = {
      nextAuditId: 0,
      authorityContract: null,
      minSavingsThreshold: 100,
      maxRecommendations: 10,
      audits: new Map(),
      recommendations: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.nftOwners = new Map();
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (this.state.authorityContract !== null) return { ok: false, value: false };
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMinSavingsThreshold(threshold: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (threshold <= 0) return { ok: false, value: false };
    this.state.minSavingsThreshold = threshold;
    return { ok: true, value: true };
  }

  submitAudit(homeSize: number, applianceCount: number, energyUsage: number, location: string, nftId: number): Result<number> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (homeSize <= 0 || homeSize > 10000) return { ok: false, value: ERR_INVALID_HOME_DATA };
    if (applianceCount > 50) return { ok: false, value: ERR_INVALID_HOME_DATA };
    if (energyUsage <= 0) return { ok: false, value: ERR_INVALID_HOME_DATA };
    if (!location || location.length > 100) return { ok: false, value: ERR_INVALID_HOME_DATA };
    if (this.nftOwners.get(nftId) !== this.caller) return { ok: false, value: ERR_NFT_NOT_OWNED };
    const auditId = this.state.nextAuditId;
    this.state.audits.set(auditId, {
      user: this.caller,
      homeSize,
      applianceCount,
      energyUsage,
      location,
      timestamp: this.blockHeight,
      status: true,
    });
    this.state.nextAuditId++;
    return { ok: true, value: auditId };
  }

  generateRecommendation(auditId: number, description: string, category: string, estimatedSavings: number, priority: number): Result<number> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const audit = this.state.audits.get(auditId);
    if (!audit) return { ok: false, value: ERR_AUDIT_NOT_FOUND };
    if (audit.user !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!description || description.length > 200) return { ok: false, value: ERR_INVALID_RECOMMENDATION };
    if (!["lighting", "insulation", "appliances", "hvac"].includes(category)) return { ok: false, value: ERR_INVALID_CATEGORY };
    if (estimatedSavings < this.state.minSavingsThreshold) return { ok: false, value: ERR_INVALID_SAVINGS };
    if (priority > 5) return { ok: false, value: ERR_INVALID_PRIORITY };
    const recCount = Array.from(this.state.recommendations.values()).filter(rec => rec.auditId === auditId).length;
    if (recCount >= this.state.maxRecommendations) return { ok: false, value: ERR_INVALID_RECOMMENDATION };
    const recId = this.state.nextAuditId;
    this.state.recommendations.set(recId, {
      auditId,
      description,
      category,
      estimatedSavings,
      priority,
      timestamp: this.blockHeight,
      implemented: false,
    });
    return { ok: true, value: recId };
  }

  markRecommendationImplemented(recId: number): Result<boolean> {
    const rec = this.state.recommendations.get(recId);
    if (!rec) return { ok: false, value: false };
    const audit = this.state.audits.get(rec.auditId);
    if (!audit) return { ok: false, value: ERR_AUDIT_NOT_FOUND };
    if (audit.user !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.recommendations.set(recId, { ...rec, implemented: true, timestamp: this.blockHeight });
    return { ok: true, value: true };
  }

  getAudit(auditId: number): Audit | null {
    return this.state.audits.get(auditId) || null;
  }

  getRecommendation(recId: number): Recommendation | null {
    return this.state.recommendations.get(recId) || null;
  }

  getAuditCount(): Result<number> {
    return { ok: true, value: this.state.nextAuditId };
  }
}

describe("RecommendationEngine", () => {
  let contract: RecommendationEngineMock;

  beforeEach(() => {
    contract = new RecommendationEngineMock();
    contract.reset();
  });

  it("submits audit successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.nftOwners.set(1, "ST1TEST");
    const result = contract.submitAudit(2000, 10, 5000, "CityA", 1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const audit = contract.getAudit(0);
    expect(audit?.homeSize).toBe(2000);
    expect(audit?.applianceCount).toBe(10);
    expect(audit?.energyUsage).toBe(5000);
    expect(audit?.location).toBe("CityA");
    expect(audit?.user).toBe("ST1TEST");
  });

  it("rejects audit without authority contract", () => {
    const result = contract.submitAudit(2000, 10, 5000, "CityA", 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects audit with invalid NFT ownership", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.submitAudit(2000, 10, 5000, "CityA", 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NFT_NOT_OWNED);
  });

  it("rejects audit with invalid home size", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.nftOwners.set(1, "ST1TEST");
    const result = contract.submitAudit(15000, 10, 5000, "CityA", 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_HOME_DATA);
  });

  it("generates recommendation successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.nftOwners.set(1, "ST1TEST");
    contract.submitAudit(2000, 10, 5000, "CityA", 1);
    const result = contract.generateRecommendation(0, "Install LED bulbs", "lighting", 200, 3);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
    const rec = contract.getRecommendation(1);
    expect(rec?.description).toBe("Install LED bulbs");
    expect(rec?.category).toBe("lighting");
    expect(rec?.estimatedSavings).toBe(200);
    expect(rec?.priority).toBe(3);
  });

  it("rejects recommendation for non-existent audit", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.generateRecommendation(99, "Install LED bulbs", "lighting", 200, 3);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUDIT_NOT_FOUND);
  });

  it("rejects recommendation by non-audit owner", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.nftOwners.set(1, "ST1TEST");
    contract.submitAudit(2000, 10, 5000, "CityA", 1);
    contract.caller = "ST3FAKE";
    const result = contract.generateRecommendation(0, "Install LED bulbs", "lighting", 200, 3);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects recommendation with invalid category", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.nftOwners.set(1, "ST1TEST");
    contract.submitAudit(2000, 10, 5000, "CityA", 1);
    const result = contract.generateRecommendation(0, "Install LED bulbs", "invalid", 200, 3);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CATEGORY);
  });

  it("marks recommendation implemented successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.nftOwners.set(1, "ST1TEST");
    contract.submitAudit(2000, 10, 5000, "CityA", 1);
    contract.generateRecommendation(0, "Install LED bulbs", "lighting", 200, 3);
    const result = contract.markRecommendationImplemented(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const rec = contract.getRecommendation(1);
    expect(rec?.implemented).toBe(true);
  });

  it("rejects marking non-existent recommendation", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.markRecommendationImplemented(99);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets min savings threshold successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setMinSavingsThreshold(300);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.minSavingsThreshold).toBe(300);
  });
});