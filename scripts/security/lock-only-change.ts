const PACKAGES_START = /^ {2}"packages": \{$/mu;

export const LOCK_ONLY_REASON =
  "bun.lock has new package versions, but no package.json asks for them. The next lockfile refresh can lose them. Fix: restore bun.lock, raise the package in the package.json that has it, or add the fixed version of a transitive package to `overrides` in the root package.json. Then run `bun install`. Do not edit bun.lock by hand.";

const splitLock = (lock: string) => {
  const start = lock.search(PACKAGES_START);

  if (start === -1) {
    throw new Error('bun.lock has no "packages" section');
  }

  return { packages: lock.slice(start), requested: lock.slice(0, start) };
};

export const isLockOnlyChange = (base: string, current: string): boolean => {
  const before = splitLock(base);
  const after = splitLock(current);

  return (
    before.packages !== after.packages && before.requested === after.requested
  );
};
