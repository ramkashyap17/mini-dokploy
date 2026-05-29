import { describe, expect, it } from "vitest";
import { normalizeGitUrl, pickDefaultDockerfile } from "./inspect";

describe("normalizeGitUrl", () => {
  it("normalizes GitHub tree links to clone URL", () => {
    expect(
      normalizeGitUrl(
        "https://github.com/traefik/whoami/tree/master"
      )
    ).toBe("https://github.com/traefik/whoami.git");
  });

  it("normalizes GitHub blob links to clone URL", () => {
    expect(
      normalizeGitUrl(
        "https://github.com/user/repo/blob/main/Dockerfile"
      )
    ).toBe("https://github.com/user/repo.git");
  });

  it("adds .git to https URLs", () => {
    expect(normalizeGitUrl("https://github.com/user/repo")).toBe(
      "https://github.com/user/repo.git"
    );
  });

  it("adds .git to ssh URLs", () => {
    expect(normalizeGitUrl("git@github.com:user/repo")).toBe(
      "git@github.com:user/repo.git"
    );
  });

  it("rejects invalid input", () => {
    expect(normalizeGitUrl("")).toBeNull();
    expect(normalizeGitUrl("not-a-url")).toBeNull();
  });
});

describe("pickDefaultDockerfile", () => {
  it("prefers Dockerfile at repo root", () => {
    expect(
      pickDefaultDockerfile(["vote/Dockerfile", "Dockerfile", "worker/Dockerfile"])
    ).toBe("Dockerfile");
  });

  it("keeps current selection when valid", () => {
    expect(
      pickDefaultDockerfile(["a/Dockerfile", "b/Dockerfile"], "b/Dockerfile")
    ).toBe("b/Dockerfile");
  });

  it("returns null for empty list", () => {
    expect(pickDefaultDockerfile([])).toBeNull();
  });
});
