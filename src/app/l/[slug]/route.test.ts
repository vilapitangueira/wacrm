import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetRateLimitForTests } from "@/lib/rate-limit";

vi.mock("@/lib/tracking/admin-client", () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }),
        }),
      }),
    }),
  }),
}));

const getTrackingLinkBySlug = vi.fn();
const recordClick = vi.fn();
vi.mock("@/lib/tracking/links", () => ({
  getTrackingLinkBySlug: (...args: unknown[]) => getTrackingLinkBySlug(...args),
  recordClick: (...args: unknown[]) => recordClick(...args),
}));

describe("GET /l/:slug", () => {
  beforeEach(() => {
    __resetRateLimitForTests();
    getTrackingLinkBySlug.mockReset();
    recordClick.mockReset();
  });
  afterEach(() => vi.resetModules());

  it("404s for an unknown slug", async () => {
    getTrackingLinkBySlug.mockResolvedValue(null);
    const { GET } = await import("./route");
    const res = await GET(new Request("https://wacrm.test/l/unknown"), {
      params: Promise.resolve({ slug: "unknown" }),
    });
    expect(res.status).toBe(404);
  });

  it("redirects (302) to the built WhatsApp URL for a known slug", async () => {
    getTrackingLinkBySlug.mockResolvedValue({
      id: "link-1",
      account_id: "acct-1",
      slug: "abc123",
      destination_phone: "5511999998888",
      message_template: null,
      active: true,
    });
    recordClick.mockResolvedValue({ id: "click-1", protocol: "123456789" });

    const { GET } = await import("./route");
    const res = await GET(new Request("https://wacrm.test/l/abc123"), {
      params: Promise.resolve({ slug: "abc123" }),
    });

    expect(res.status).toBe(302);
    const location = res.headers.get("location")!;
    expect(location).toContain("https://api.whatsapp.com/send");
    expect(location).toContain("phone=5511999998888");
    expect(decodeURIComponent(location)).toContain("123456789");
  });

  it("still redirects even when recordClick fails outright (never blocks the customer)", async () => {
    getTrackingLinkBySlug.mockResolvedValue({
      id: "link-1",
      account_id: "acct-1",
      slug: "abc123",
      destination_phone: "5511999998888",
      message_template: null,
      active: true,
    });
    recordClick.mockRejectedValue(new Error("db down"));

    const { GET } = await import("./route");
    const res = await GET(new Request("https://wacrm.test/l/abc123"), {
      params: Promise.resolve({ slug: "abc123" }),
    });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("https://api.whatsapp.com/send");
  });
});
