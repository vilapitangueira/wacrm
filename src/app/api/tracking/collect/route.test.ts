import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetRateLimitForTests } from "@/lib/rate-limit";

let visitorRows: Record<string, unknown>[] = [];
const inserts: Array<{ table: string; row: Record<string, unknown> }> = [];

vi.mock("@/lib/tracking/admin-client", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: table === "visitors" ? (visitorRows[0] ?? null) : null,
                error: null,
              }),
          }),
        }),
      }),
      insert: (row: Record<string, unknown>) => {
        inserts.push({ table, row });
        return {
          select: () => ({
            single: () => Promise.resolve({ data: { id: `${table}-1` }, error: null }),
          }),
        };
      },
      update: () => ({ eq: () => Promise.resolve({ data: null, error: null }) }),
    }),
  }),
}));

const VALID_ACCOUNT = "11111111-1111-1111-1111-111111111111";

describe("POST /api/tracking/collect", () => {
  beforeEach(() => {
    __resetRateLimitForTests();
    visitorRows = [];
    inserts.length = 0;
  });
  afterEach(() => vi.resetModules());

  it("rejects a payload missing required fields", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("https://wacrm.test/api/tracking/collect", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("rejects a non-UUID account_id", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("https://wacrm.test/api/tracking/collect", {
        method: "POST",
        body: JSON.stringify({ account_id: "not-a-uuid", visitor_id: "v1", session_id: "s1" }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("accepts a valid payload and sets permissive CORS headers", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("https://wacrm.test/api/tracking/collect", {
        method: "POST",
        body: JSON.stringify({
          account_id: VALID_ACCOUNT,
          visitor_id: "v1",
          session_id: "s1",
          url: "https://example.com/",
          utm_source: "google",
        }),
      }),
    );
    expect(res.status).toBe(202);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("rate-limits repeated calls from the same IP", async () => {
    const { POST } = await import("./route");
    const makeReq = () =>
      new Request("https://wacrm.test/api/tracking/collect", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.5" },
        body: JSON.stringify({ account_id: VALID_ACCOUNT, visitor_id: "v1", session_id: "s1" }),
      });

    let last;
    for (let i = 0; i < 121; i++) {
      last = await POST(makeReq());
    }
    expect(last!.status).toBe(429);
  });
});
