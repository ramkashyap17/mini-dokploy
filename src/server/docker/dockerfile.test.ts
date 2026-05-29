import { describe, expect, it } from "vitest";
import {
  dockerfileContentUsesBuildKitFeatures,
  inferPortFromDockerfile,
  parseDockerfileEnvPort,
} from "./dockerfile";

describe("dockerfileContentUsesBuildKitFeatures", () => {
  it("detects syntax directive", () => {
    expect(
      dockerfileContentUsesBuildKitFeatures("# syntax=docker/dockerfile:1\nFROM alpine")
    ).toBe(true);
  });

  it("detects RUN --mount", () => {
    expect(
      dockerfileContentUsesBuildKitFeatures("FROM node\nRUN --mount=type=cache npm ci")
    ).toBe(true);
  });

  it("detects platform variables", () => {
    expect(
      dockerfileContentUsesBuildKitFeatures("FROM --platform=$BUILDPLATFORM golang")
    ).toBe(true);
  });

  it("returns false for simple Dockerfiles", () => {
    expect(
      dockerfileContentUsesBuildKitFeatures("FROM nginx:alpine\nEXPOSE 80")
    ).toBe(false);
  });
});

describe("parseDockerfileEnvPort", () => {
  it("reads ENV PORT=3000", () => {
    expect(parseDockerfileEnvPort("ENV PORT=3000\nCMD npm start")).toBe(3000);
  });

  it("reads ARG PORT with ENV PORT=${PORT}", () => {
    const content = "ARG PORT=8080\nENV PORT=${PORT}\nCMD ./app";
    expect(parseDockerfileEnvPort(content)).toBe(8080);
  });
});

describe("inferPortFromDockerfile", () => {
  it("infers Next.js default", () => {
    expect(inferPortFromDockerfile("CMD npm run build && next start\n")).toEqual({
      port: 3000,
      hint: "Next.js default port 3000",
    });
  });

  it("infers nginx default", () => {
    expect(
      inferPortFromDockerfile("FROM nginx\nCMD nginx -g 'daemon off;'")
    ).toEqual({
      port: 80,
      hint: "nginx default HTTP port 80",
    });
  });
});
