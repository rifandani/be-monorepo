import { describe, expect, it } from "vitest";

import { isLockOnlyChange } from "./lock-only-change.ts";

const lockWith = (version: string, overrides = "") => `{
  "lockfileVersion": 1,
  "workspaces": {
    "": {
      "name": "example",
      "dependencies": {
        "parent": "^1.0.0",
      },
    },
  },
${overrides}  "packages": {
    "child": ["child@${version}", "", {}, "sha512-example"],
  }
}
`;

const OVERRIDES = `  "overrides": {
    "child": "2.0.0",
  },
`;

describe(isLockOnlyChange, () => {
  it("should find a new version that no package.json asks for", () => {
    const result = isLockOnlyChange(lockWith("1.0.0"), lockWith("2.0.0"));

    expect(result).toBeTruthy();
  });

  it("should accept a new version that comes from an override", () => {
    const result = isLockOnlyChange(
      lockWith("1.0.0"),
      lockWith("2.0.0", OVERRIDES)
    );

    expect(result).toBeFalsy();
  });

  it("should accept a new version that comes from a raised dependency", () => {
    const result = isLockOnlyChange(
      lockWith("1.0.0"),
      lockWith("2.0.0").replace("^1.0.0", "^1.1.0")
    );

    expect(result).toBeFalsy();
  });

  it("should accept a lockfile with no change", () => {
    const result = isLockOnlyChange(lockWith("1.0.0"), lockWith("1.0.0"));

    expect(result).toBeFalsy();
  });

  it("should refuse a lockfile that it cannot read", () => {
    expect(() => isLockOnlyChange("{}", lockWith("1.0.0"))).toThrow(
      'bun.lock has no "packages" section'
    );
  });
});
