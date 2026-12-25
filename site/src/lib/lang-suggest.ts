export interface AlternatePage {
  lang: string;
  href: string;
  label: string;
}

export interface LangSuggestionState {
  status: "dismissed" | "selected";
  preferredLang: string | null;
  selectedLang?: string;
}

export interface EvaluateSuggestionInput {
  currentLang: string;
  supportedLocales?: readonly string[];
  alternates: readonly AlternatePage[];
  browserLanguages: readonly string[];
  state: LangSuggestionState | null;
}

export interface SuggestedLanguage {
  lang: string;
  href: string;
  label: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface NavigatorLike {
  languages?: readonly string[] | null;
  language?: string | null;
}

export const LANG_SUGGEST_STORAGE_KEY = "shxray:lang-suggestion";

const ZH_TRADITIONAL_REGIONS = new Set(["tw", "hk", "mo"]);
const ZH_SIMPLIFIED_REGIONS = new Set(["cn", "sg", "my"]);

interface ParsedTag {
  raw: string;
  normalized: string;
  language: string;
  script: string | null;
  inferredScript: string | null;
  region: string | null;
}

function parseBcp47(raw: string): ParsedTag | null {
  const cleaned = raw.trim().replaceAll("_", "-").toLowerCase();
  if (!cleaned) return null;
  const parts = cleaned.split("-").filter(Boolean);
  const language = parts[0];
  if (!language || !/^[a-z]{2,3}$/.test(language)) return null;

  let script: string | null = null;
  let region: string | null = null;

  for (let i = 1; i < parts.length; i++) {
    const subtag = parts[i];
    if (!subtag) continue;
    // Stop at singleton extensions (e.g. -u-, -t-, -x-)
    if (subtag.length === 1) break;
    if (!script && /^[a-z]{4}$/.test(subtag)) {
      script = subtag;
      continue;
    }
    if (!region && (/^[a-z]{2}$/.test(subtag) || /^[0-9]{3}$/.test(subtag))) {
      region = subtag;
    }
  }

  let inferredScript = script;
  if (!inferredScript && language === "zh") {
    if (region && ZH_TRADITIONAL_REGIONS.has(region)) {
      inferredScript = "hant";
    } else if (!region || ZH_SIMPLIFIED_REGIONS.has(region)) {
      inferredScript = "hans";
    }
  }

  return {
    raw,
    normalized: parts.join("-"),
    language,
    script,
    inferredScript,
    region,
  };
}

function scriptsConflict(a: ParsedTag, b: ParsedTag): boolean {
  return (
    a.inferredScript !== null &&
    b.inferredScript !== null &&
    a.inferredScript !== b.inferredScript
  );
}

function matchSingleTag(
  candidate: ParsedTag,
  supported: readonly ParsedTag[],
): string | null {
  for (const sup of supported) {
    if (sup.normalized === candidate.normalized) return sup.raw;
  }

  if (candidate.region) {
    for (const sup of supported) {
      if (
        sup.language === candidate.language &&
        sup.region === candidate.region &&
        !scriptsConflict(candidate, sup)
      ) {
        return sup.raw;
      }
    }
  }

  if (candidate.inferredScript) {
    for (const sup of supported) {
      if (
        sup.language === candidate.language &&
        sup.inferredScript === candidate.inferredScript
      ) {
        return sup.raw;
      }
    }
  }

  let fallbackWithRegion: string | null = null;
  for (const sup of supported) {
    if (sup.language !== candidate.language) continue;
    if (scriptsConflict(candidate, sup)) continue;
    if (candidate.language === "zh" && sup.inferredScript !== candidate.inferredScript) {
      continue;
    }
    if (!sup.region && !sup.script) return sup.raw;
    if (fallbackWithRegion === null) fallbackWithRegion = sup.raw;
  }

  return fallbackWithRegion;
}

export function getBrowserLanguages(nav?: NavigatorLike | null): string[] {
  if (!nav) return [];
  if (Array.isArray(nav.languages) && nav.languages.length > 0) {
    const filtered = nav.languages.filter(
      (lang): lang is string => typeof lang === "string" && lang.trim().length > 0,
    );
    if (filtered.length > 0) return filtered;
  }
  if (typeof nav.language === "string" && nav.language.trim().length > 0) {
    return [nav.language];
  }
  return [];
}

export function detectPreferredLocale(
  browserLanguages: readonly string[],
  supportedLocales: readonly string[],
): string | null {
  const parsedSupported = supportedLocales
    .map(parseBcp47)
    .filter((tag): tag is ParsedTag => tag !== null);
  if (parsedSupported.length === 0) return null;

  for (const rawLang of browserLanguages) {
    const candidate = parseBcp47(rawLang);
    if (!candidate) continue;
    const matched = matchSingleTag(candidate, parsedSupported);
    if (matched !== null) return matched;
  }
  return null;
}

export function evaluateLanguageSuggestion(
  input: EvaluateSuggestionInput,
): SuggestedLanguage | null {
  const supported =
    input.supportedLocales && input.supportedLocales.length > 0
      ? input.supportedLocales
      : [input.currentLang, ...input.alternates.map((alt) => alt.lang)];

  const preferredLang = detectPreferredLocale(input.browserLanguages, supported);
  if (!preferredLang) return null;
  if (preferredLang === input.currentLang) return null;

  const target = input.alternates.find((alt) => alt.lang === preferredLang);
  if (!target || !target.href || !target.label) return null;

  if (input.state && input.state.preferredLang === preferredLang) {
    return null;
  }

  return {
    lang: target.lang,
    href: target.href,
    label: target.label,
  };
}

export function readSuggestionState(
  storage: StorageLike | null | undefined,
): LangSuggestionState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(LANG_SUGGEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (record.status !== "dismissed" && record.status !== "selected") {
      return null;
    }
    if (
      record.preferredLang !== null &&
      typeof record.preferredLang !== "string"
    ) {
      return null;
    }
    const state: LangSuggestionState = {
      status: record.status,
      preferredLang: record.preferredLang,
    };
    if (typeof record.selectedLang === "string") {
      state.selectedLang = record.selectedLang;
    }
    return state;
  } catch {
    return null;
  }
}

export function writeSuggestionState(
  storage: StorageLike | null | undefined,
  state: LangSuggestionState,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(LANG_SUGGEST_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
