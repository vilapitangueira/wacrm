import { describe, expect, it } from "vitest";
import { generateVisitorId, generateSessionId, generateSlug, generateProtocol } from "./ids";

describe("generateVisitorId / generateSessionId", () => {
  it("produce distinct UUID-v4-shaped strings", () => {
    const a = generateVisitorId();
    const b = generateVisitorId();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(generateSessionId()).not.toBe(generateSessionId());
  });
});

describe("generateSlug", () => {
  it("produces a 24-char url-safe string with no collisions in a batch", () => {
    const slugs = new Set(Array.from({ length: 500 }, () => generateSlug()));
    expect(slugs.size).toBe(500);
    for (const slug of slugs) {
      expect(slug).toHaveLength(24);
      expect(slug).toMatch(/^[a-zA-Z0-9]+$/);
    }
  });
});

describe("generateProtocol", () => {
  it("produces a 9-digit numeric string that never starts with 0, with no collisions in a batch", () => {
    const protocols = new Set(Array.from({ length: 500 }, () => generateProtocol()));
    expect(protocols.size).toBe(500);
    for (const p of protocols) {
      expect(p).toHaveLength(9);
      expect(p).toMatch(/^[1-9][0-9]{8}$/);
    }
  });
});
