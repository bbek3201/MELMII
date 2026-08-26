// Pure decision logic for "has the backend gone quiet on us?", deliberately
// kept free of React Native imports so it can be unit tested in plain Node
// (see __tests__/connection.test.ts). Same split as motionGate.ts.

/** What the user should be told, if anything, after this tick. */
export type ConnectionAnnouncement = "lost" | "restored" | null;

export interface ConnectionHealth {
  recordSuccess(): ConnectionAnnouncement;
  recordFailure(): ConnectionAnnouncement;
}

/**
 * Watch ticks fail silently on purpose — one dropped frame shouldn't nag
 * someone who never asked for anything. But a backend that is *down* sounds
 * exactly like a quiet room to a blind user, and that ambiguity is what this
 * tracker exists to break: once `failureThreshold` ticks in a row have
 * failed, say so once, then stay quiet until the connection comes back.
 *
 * Announcing at most one transition in each direction is the whole point. A
 * flaky connection that fails every other tick must not turn the app into a
 * stream of connection warnings over the thing the user actually wants to
 * hear.
 */
export function createConnectionHealth(failureThreshold: number): ConnectionHealth {
  let consecutiveFailures = 0;
  let announcedLost = false;

  return {
    recordSuccess() {
      consecutiveFailures = 0;
      if (!announcedLost) return null;
      announcedLost = false;
      return "restored";
    },

    recordFailure() {
      consecutiveFailures++;
      if (announcedLost) return null;
      if (consecutiveFailures < failureThreshold) return null;
      announcedLost = true;
      return "lost";
    },
  };
}
