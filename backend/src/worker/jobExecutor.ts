/**
 * Job handlers registry. In a real system, each `type` would map to actual
 * business logic (send-email, generate-report, resize-image, ...). This
 * registry is deliberately pluggable so new job types are a one-line addition.
 */
type Handler = (payload: Record<string, unknown>) => Promise<unknown>;

const handlers: Record<string, Handler> = {
  "echo": async (payload) => {
    return { echoed: payload };
  },
  "sleep": async (payload) => {
    const ms = Number(payload.ms ?? 1000);
    await new Promise((resolve) => setTimeout(resolve, ms));
    return { sleptMs: ms };
  },
  "fail-randomly": async (payload) => {
    const failureRate = Number(payload.failureRate ?? 0.5);
    if (Math.random() < failureRate) {
      throw new Error("Simulated random failure");
    }
    return { ok: true };
  },
  "send-email": async (payload) => {
    // Placeholder for a real email integration.
    return { sent: true, to: payload.to ?? "unknown" };
  },
};

export function registerHandler(type: string, handler: Handler) {
  handlers[type] = handler;
}

export async function executeJob(type: string, payload: Record<string, unknown>): Promise<unknown> {
  const handler = handlers[type];
  if (!handler) {
    throw new Error(`No handler registered for job type "${type}"`);
  }
  return handler(payload);
}
