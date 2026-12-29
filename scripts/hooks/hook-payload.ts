/* oxlint-disable anti-slop/no-known-value-widening, anti-slop/no-runtime-typeof, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type -- a guard hook must also run in a checkout with no installed packages, so it cannot load a schema library */
type Fields = Readonly<Partial<Record<string, unknown>>>;

const NO_FIELDS: Fields = {};

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const fieldsOf = (value: unknown): Fields =>
  isFields(value) ? value : NO_FIELDS;

export const textOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

export const parsePayload = (raw: string): Fields => {
  try {
    return fieldsOf(JSON.parse(raw));
  } catch {
    return NO_FIELDS;
  }
};
