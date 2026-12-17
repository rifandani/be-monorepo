import type { DetectorOptions } from "hono/language";

export const languageDetectorOptions = {
  caches: false,
  fallbackLanguage: "en",
  supportedLanguages: ["en", "id"],
} satisfies Partial<DetectorOptions>;
