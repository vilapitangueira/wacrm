import { describe, expect, it } from "vitest";
import { encodeInvisible, decodeInvisible } from "./invisible-encoding";

describe("encodeInvisible / decodeInvisible", () => {
  it("round-trips a digits-only protocol", () => {
    const encoded = encodeInvisible("Olá, tenho uma dúvida.", "991100768");
    expect(decodeInvisible(encoded)).toBe("991100768");
  });

  it("leaves the visible text byte-for-byte unchanged", () => {
    const visible = "(Protocolo nº: 991100768) Olá, gostaria de iniciar meu atendimento.";
    const encoded = encodeInvisible(visible, "991100768");
    expect(encoded.startsWith(visible)).toBe(true);
    expect(encoded.length).toBeGreaterThan(visible.length);
  });

  it("returns null when no invisible payload is present", () => {
    expect(decodeInvisible("just a plain message, no markers here")).toBeNull();
    expect(decodeInvisible("")).toBeNull();
  });

  it("returns the original text unchanged when payload has no digits", () => {
    const text = "hello world";
    expect(encodeInvisible(text, "")).toBe(text);
    expect(encodeInvisible(text, "abc")).toBe(text);
  });

  it("round-trips several distinct protocols without collision", () => {
    for (const protocol of ["000000001", "123456789", "999999999", "1"]) {
      const encoded = encodeInvisible("msg", protocol);
      expect(decodeInvisible(encoded)).toBe(protocol);
    }
  });
});
