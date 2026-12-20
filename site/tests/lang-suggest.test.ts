import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type AlternatePage,
  LANG_SUGGEST_STORAGE_KEY,
  type StorageLike,
  detectPreferredLocale,
  evaluateLanguageSuggestion,
  getBrowserLanguages,
  readSuggestionState,
  writeSuggestionState,
} from "../src/lib/lang-suggest.ts";

function createMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string) {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

describe("getBrowserLanguages", () => {
  it("prefers navigator.languages in priority order", () => {
    assert.deepEqual(
      getBrowserLanguages({ languages: ["ja-JP", "en-US"], language: "en-US" }),
      ["ja-JP", "en-US"],
    );
  });

  it("falls back to navigator.language when navigator.languages is unavailable or empty", () => {
    assert.deepEqual(
      getBrowserLanguages({ languages: [], language: "ja-JP" }),
      ["ja-JP"],
    );
    assert.deepEqual(
      getBrowserLanguages({ languages: ["   "], language: "de-DE" }),
      ["de-DE"],
    );
    assert.deepEqual(
      getBrowserLanguages({ language: "en-GB" }),
      ["en-GB"],
    );
  });

  it("returns an empty array when no language info is available", () => {
    assert.deepEqual(getBrowserLanguages(null), []);
    assert.deepEqual(getBrowserLanguages({}), []);
  });
});

describe("detectPreferredLocale", () => {
  it("picks the first supported locale according to browser priority and maps regional tags", () => {
    assert.equal(detectPreferredLocale(["ja-JP", "en-US"], ["en", "ja"]), "ja");
    assert.equal(detectPreferredLocale(["en-GB", "ja-JP"], ["en", "ja"]), "en");
    assert.equal(detectPreferredLocale(["fr-FR", "de-AT", "ja"], ["en", "ja"]), "ja");
    assert.equal(detectPreferredLocale(["JA_jp"], ["en", "ja"]), "ja");
    assert.equal(detectPreferredLocale(["fr-FR", "es-ES"], ["en", "ja"]), null);
  });

  it("distinguishes Simplified and Traditional Chinese across script and region tags", () => {
    const scriptSupported = ["en", "zh-Hans", "zh-Hant"];
    assert.equal(detectPreferredLocale(["zh-CN"], scriptSupported), "zh-Hans");
    assert.equal(detectPreferredLocale(["zh-SG"], scriptSupported), "zh-Hans");
    assert.equal(detectPreferredLocale(["zh-Hans-CN"], scriptSupported), "zh-Hans");
    assert.equal(detectPreferredLocale(["zh"], scriptSupported), "zh-Hans");
    assert.equal(detectPreferredLocale(["zh-TW"], scriptSupported), "zh-Hant");
    assert.equal(detectPreferredLocale(["zh-HK"], scriptSupported), "zh-Hant");
    assert.equal(detectPreferredLocale(["zh-MO"], scriptSupported), "zh-Hant");
    assert.equal(detectPreferredLocale(["zh-Hant-TW"], scriptSupported), "zh-Hant");

    const regionSupported = ["en", "zh", "zh-tw"];
    assert.equal(detectPreferredLocale(["zh-CN"], regionSupported), "zh");
    assert.equal(detectPreferredLocale(["zh-Hans"], regionSupported), "zh");
    assert.equal(detectPreferredLocale(["zh-HK"], regionSupported), "zh-tw");
    assert.equal(detectPreferredLocale(["zh-Hant"], regionSupported), "zh-tw");

    // Do not suggest the wrong Chinese script when only one variant is supported
    assert.equal(detectPreferredLocale(["zh-TW"], ["en", "zh-Hans"]), null);
    assert.equal(detectPreferredLocale(["zh-TW", "en-US"], ["en", "zh-Hans"]), "en");
    assert.equal(detectPreferredLocale(["zh-CN"], ["en", "zh-Hant"]), null);
    assert.equal(detectPreferredLocale(["zh-Hans", "ja-JP"], ["en", "zh-Hant", "ja"]), "ja");
  });

  it("does not conflate other explicit scripts such as sr-Latn and sr-Cyrl", () => {
    assert.equal(detectPreferredLocale(["sr-Latn-RS"], ["en", "sr-Cyrl", "sr-Latn"]), "sr-Latn");
    assert.equal(detectPreferredLocale(["sr-Latn"], ["en", "sr-Cyrl"]), null);
  });
});

describe("evaluateLanguageSuggestion", () => {
  const enAlternates: AlternatePage[] = [{ lang: "ja", href: "/ja/", label: "日本語" }];
  const jaAlternates: AlternatePage[] = [{ lang: "en", href: "/", label: "English" }];

  it("suggests the translated page when browser language differs from current page", () => {
    assert.deepEqual(
      evaluateLanguageSuggestion({
        currentLang: "en",
        supportedLocales: ["en", "ja"],
        alternates: enAlternates,
        browserLanguages: ["ja-JP", "en-US"],
        state: null,
      }),
      { lang: "ja", href: "/ja/", label: "日本語" },
    );

    assert.deepEqual(
      evaluateLanguageSuggestion({
        currentLang: "ja",
        supportedLocales: ["en", "ja"],
        alternates: jaAlternates,
        browserLanguages: ["en-US", "ja-JP"],
        state: null,
      }),
      { lang: "en", href: "/", label: "English" },
    );
  });

  it("does not suggest when current page already matches preferred language", () => {
    assert.equal(
      evaluateLanguageSuggestion({
        currentLang: "en",
        supportedLocales: ["en", "ja"],
        alternates: enAlternates,
        browserLanguages: ["en-US", "ja-JP"],
        state: null,
      }),
      null,
    );
  });

  it("does not suggest when no translated page exists for the detected language", () => {
    assert.equal(
      evaluateLanguageSuggestion({
        currentLang: "en",
        supportedLocales: ["en", "ja", "de"],
        alternates: enAlternates,
        browserLanguages: ["de-DE", "en-US"],
        state: null,
      }),
      null,
    );
  });

  it("suppresses suggestion after explicit dismissal or explicit language selection for the same preferred language", () => {
    assert.equal(
      evaluateLanguageSuggestion({
        currentLang: "en",
        supportedLocales: ["en", "ja"],
        alternates: enAlternates,
        browserLanguages: ["ja-JP"],
        state: { status: "dismissed", preferredLang: "ja" },
      }),
      null,
    );

    assert.equal(
      evaluateLanguageSuggestion({
        currentLang: "en",
        supportedLocales: ["en", "ja"],
        alternates: enAlternates,
        browserLanguages: ["ja-JP"],
        state: { status: "selected", preferredLang: "ja", selectedLang: "en" },
      }),
      null,
    );

    assert.equal(
      evaluateLanguageSuggestion({
        currentLang: "ja",
        supportedLocales: ["en", "ja"],
        alternates: jaAlternates,
        browserLanguages: ["en-US"],
        state: { status: "selected", preferredLang: "en", selectedLang: "ja" },
      }),
      null,
    );
  });

  it("re-evaluates suggestion when browser preferred language changes", () => {
    assert.deepEqual(
      evaluateLanguageSuggestion({
        currentLang: "ja",
        supportedLocales: ["en", "ja"],
        alternates: jaAlternates,
        browserLanguages: ["en-US"],
        state: { status: "dismissed", preferredLang: "ja" },
      }),
      { lang: "en", href: "/", label: "English" },
    );

    assert.deepEqual(
      evaluateLanguageSuggestion({
        currentLang: "en",
        supportedLocales: ["en", "ja", "de"],
        alternates: [
          { lang: "ja", href: "/ja/", label: "日本語" },
          { lang: "de", href: "/de/", label: "Deutsch" },
        ],
        browserLanguages: ["de-DE"],
        state: { status: "selected", preferredLang: "ja", selectedLang: "en" },
      }),
      { lang: "de", href: "/de/", label: "Deutsch" },
    );
  });
});

describe("storage persistence", () => {
  it("round-trips valid states via storage", () => {
    const storage = createMemoryStorage();
    assert.equal(
      writeSuggestionState(storage, { status: "dismissed", preferredLang: "ja" }),
      true,
    );
    assert.deepEqual(readSuggestionState(storage), {
      status: "dismissed",
      preferredLang: "ja",
    });

    assert.equal(
      writeSuggestionState(storage, {
        status: "selected",
        preferredLang: "en",
        selectedLang: "ja",
      }),
      true,
    );
    assert.deepEqual(readSuggestionState(storage), {
      status: "selected",
      preferredLang: "en",
      selectedLang: "ja",
    });
  });

  it("degrades safely when storage is unavailable, throws, or holds invalid JSON", () => {
    assert.equal(readSuggestionState(null), null);
    assert.equal(
      writeSuggestionState(null, { status: "dismissed", preferredLang: "ja" }),
      false,
    );

    const throwingStorage: StorageLike = {
      getItem() {
        throw new Error("SecurityError");
      },
      setItem() {
        throw new Error("QuotaExceededError");
      },
    };
    assert.equal(readSuggestionState(throwingStorage), null);
    assert.equal(
      writeSuggestionState(throwingStorage, { status: "dismissed", preferredLang: "ja" }),
      false,
    );

    const corrupted = createMemoryStorage();
    corrupted.data.set(LANG_SUGGEST_STORAGE_KEY, "{not valid json");
    assert.equal(readSuggestionState(corrupted), null);

    corrupted.data.set(LANG_SUGGEST_STORAGE_KEY, JSON.stringify({ status: "unknown" }));
    assert.equal(readSuggestionState(corrupted), null);
  });
});
