import { computeBackoffDelayMs, shouldRetry } from "../src/utils/retry";

describe("computeBackoffDelayMs", () => {
  it("FIXED strategy always returns the base delay", () => {
    const policy = { strategy: "FIXED" as const, baseDelayMs: 2000, maxDelayMs: 60000, multiplier: 2 };
    expect(computeBackoffDelayMs(policy, 1)).toBe(2000);
    expect(computeBackoffDelayMs(policy, 5)).toBe(2000);
  });

  it("LINEAR strategy grows delay proportionally to attempt number", () => {
    const policy = { strategy: "LINEAR" as const, baseDelayMs: 1000, maxDelayMs: 60000, multiplier: 2 };
    expect(computeBackoffDelayMs(policy, 1)).toBe(1000);
    expect(computeBackoffDelayMs(policy, 3)).toBe(3000);
  });

  it("EXPONENTIAL strategy grows delay by multiplier^(attempt-1)", () => {
    const policy = { strategy: "EXPONENTIAL" as const, baseDelayMs: 1000, maxDelayMs: 60000, multiplier: 2 };
    expect(computeBackoffDelayMs(policy, 1)).toBe(1000);
    expect(computeBackoffDelayMs(policy, 2)).toBe(2000);
    expect(computeBackoffDelayMs(policy, 3)).toBe(4000);
  });

  it("caps the delay at maxDelayMs regardless of strategy", () => {
    const policy = { strategy: "EXPONENTIAL" as const, baseDelayMs: 1000, maxDelayMs: 5000, multiplier: 2 };
    expect(computeBackoffDelayMs(policy, 10)).toBe(5000);
  });

  it("throws for an attempt number below 1", () => {
    const policy = { strategy: "FIXED" as const, baseDelayMs: 1000, maxDelayMs: 5000, multiplier: 2 };
    expect(() => computeBackoffDelayMs(policy, 0)).toThrow();
  });
});

describe("shouldRetry", () => {
  it("returns true while attempts are below the max", () => {
    expect(shouldRetry(2, 5)).toBe(true);
  });

  it("returns false once attempts reach the max", () => {
    expect(shouldRetry(5, 5)).toBe(false);
    expect(shouldRetry(6, 5)).toBe(false);
  });
});
