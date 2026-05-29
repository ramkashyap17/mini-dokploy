import { describe, expect, it } from "vitest";
import { sanitizeCustomTraefikLabels } from "./custom-labels";

const slug = "app-test1234";

describe("sanitizeCustomTraefikLabels", () => {
  it("allows extra traefik middleware labels", () => {
    const out = sanitizeCustomTraefikLabels(slug, {
      "traefik.http.middlewares.compress.compress": "true",
    });
    expect(out).toEqual({
      "traefik.http.middlewares.compress.compress": "true",
    });
  });

  it("rejects non-traefik keys", () => {
    expect(() =>
      sanitizeCustomTraefikLabels(slug, { "com.example.foo": "bar" })
    ).toThrow(/traefik\./i);
  });

  it("rejects overriding traefik.enable", () => {
    expect(() =>
      sanitizeCustomTraefikLabels(slug, { "traefik.enable": "false" })
    ).toThrow(/reserved/i);
  });

  it("rejects overriding this deployment router labels", () => {
    expect(() =>
      sanitizeCustomTraefikLabels(slug, {
        "traefik.http.routers.md-app-test1234.rule": "Host(`evil`)",
      })
    ).toThrow(/routing label/i);
  });
});
