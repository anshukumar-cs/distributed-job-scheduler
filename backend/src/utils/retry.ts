export type RetryStrategy = "FIXED" | "LINEAR" | "EXPONENTIAL";

export interface RetryPolicyInput {
  strategy: RetryStrategy;
  baseDelayMs: number;
  maxDelayMs: number;
  multiplier: number;
}

/**
 * Computes the delay (ms) to wait before the next retry attempt.
 * `attempt` is 1-indexed: attempt 1 = the first retry after the original failure.
 *
 * FIXED:       delay = baseDelayMs
 * LINEAR:      delay = baseDelayMs * attempt
 * EXPONENTIAL: delay = baseDelayMs * multiplier^(attempt - 1)
 *
 * All strategies are capped at maxDelayMs so a runaway exponential curve
 * can never produce an unreasonably long wait.
 */
export function computeBackoffDelayMs(policy: RetryPolicyInput, attempt: number): number {
  if (attempt < 1) throw new Error("attempt must be >= 1");

  let delay: number;
  switch (policy.strategy) {
    case "FIXED":
      delay = policy.baseDelayMs;
      break;
    case "LINEAR":
      delay = policy.baseDelayMs * attempt;
      break;
    case "EXPONENTIAL":
      delay = policy.baseDelayMs * Math.pow(policy.multiplier, attempt - 1);
      break;
    default:
      throw new Error(`Unknown retry strategy: ${policy.strategy}`);
  }

  return Math.min(delay, policy.maxDelayMs);
}

/** Returns true if the job should be retried, false if it should go to the DLQ. */
export function shouldRetry(attempts: number, maxAttempts: number): boolean {
  return attempts < maxAttempts;
}
