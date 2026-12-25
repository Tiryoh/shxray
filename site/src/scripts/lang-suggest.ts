import {
  type AlternatePage,
  LANG_SUGGEST_STORAGE_KEY,
  type StorageLike,
  detectPreferredLocale,
  evaluateLanguageSuggestion,
  getBrowserLanguages,
  readSuggestionState,
  writeSuggestionState,
} from "../lib/lang-suggest";

function getSafeLocalStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function parseAlternates(raw: string | undefined): AlternatePage[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AlternatePage =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as AlternatePage).lang === "string" &&
        typeof (item as AlternatePage).href === "string" &&
        typeof (item as AlternatePage).label === "string",
    );
  } catch {
    return [];
  }
}

function parseSupportedLocales(
  raw: string | undefined,
  currentLang: string,
  alternates: readonly AlternatePage[],
): string[] {
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const list = parsed.filter(
          (item): item is string => typeof item === "string" && item.trim().length > 0,
        );
        if (list.length > 0) return list;
      }
    } catch {
      // fall back to page locales
    }
  }
  return [currentLang, ...alternates.map((alt) => alt.lang)];
}

export function initLanguageSuggestion(): void {
  const bubble = document.getElementById("lang-suggest");
  if (!bubble || bubble.dataset.langSuggestInit === "true") return;
  bubble.dataset.langSuggestInit = "true";

  const currentLang = bubble.dataset.currentLang ?? document.documentElement.lang ?? "";
  if (!currentLang) return;

  const alternates = parseAlternates(bubble.dataset.alternates);
  if (alternates.length === 0) return;

  const supportedLocales = parseSupportedLocales(
    bubble.dataset.supportedLangs,
    currentLang,
    alternates,
  );

  const link = bubble.querySelector<HTMLAnchorElement>("[data-lang-suggest-link]");
  const labelEl = bubble.querySelector<HTMLElement>("[data-lang-suggest-label]");
  const closeBtn = bubble.querySelector<HTMLButtonElement>("[data-lang-suggest-close]");
  const anchor = bubble.parentElement?.querySelector<HTMLElement>(".nav-lang") ?? null;

  if (!link || !labelEl || !closeBtn) return;

  let inMemoryState: ReturnType<typeof readSuggestionState> = null;

  const currentPreferred = (): string | null =>
    detectPreferredLocale(getBrowserLanguages(globalThis.navigator), supportedLocales);

  const positionCaret = (): void => {
    if (!anchor || bubble.hidden) return;
    const anchorWidth = anchor.offsetWidth;
    const bubbleWidth = bubble.offsetWidth;
    if (anchorWidth <= 0 || bubbleWidth <= 0) return;
    const inset = 16;
    const raw = anchorWidth / 2;
    const clamped = Math.min(Math.max(raw, inset), Math.max(inset, bubbleWidth - inset));
    bubble.style.setProperty("--lang-suggest-caret-x", `${Math.round(clamped)}px`);
  };

  const render = (): void => {
    const storedState = readSuggestionState(getSafeLocalStorage());
    const effectiveState = storedState ?? inMemoryState;

    const suggestion = evaluateLanguageSuggestion({
      currentLang,
      supportedLocales,
      alternates,
      browserLanguages: getBrowserLanguages(globalThis.navigator),
      state: effectiveState,
    });

    if (!suggestion) {
      bubble.hidden = true;
      return;
    }

    link.href = suggestion.href;
    link.hreflang = suggestion.lang;
    link.lang = suggestion.lang;
    labelEl.textContent = suggestion.label;
    bubble.hidden = false;
    positionCaret();
  };

  const recordSelection = (selectedLang?: string): void => {
    const nextState = {
      status: "selected" as const,
      preferredLang: currentPreferred(),
      selectedLang,
    };
    inMemoryState = nextState;
    bubble.hidden = true;
    writeSuggestionState(getSafeLocalStorage(), nextState);
  };

  const dismiss = (restoreFocus: boolean): void => {
    const nextState = {
      status: "dismissed" as const,
      preferredLang: currentPreferred(),
    };
    inMemoryState = nextState;
    bubble.hidden = true;
    writeSuggestionState(getSafeLocalStorage(), nextState);
    if (restoreFocus && anchor) {
      anchor.focus();
    }
  };

  document.querySelectorAll<HTMLAnchorElement>("[data-lang-switch]").forEach((switchLink) => {
    const onSelect = () => {
      recordSelection(switchLink.dataset.langSwitch || switchLink.hreflang || undefined);
    };
    switchLink.addEventListener("click", onSelect);
    switchLink.addEventListener("auxclick", (e) => {
      if (e.button === 1) onSelect();
    });
  });

  link.addEventListener("click", () => {
    recordSelection(link.hreflang || undefined);
  });
  link.addEventListener("auxclick", (e) => {
    if (e.button === 1) recordSelection(link.hreflang || undefined);
  });

  closeBtn.addEventListener("click", (e) => {
    dismiss(e.detail === 0);
  });

  bubble.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      dismiss(true);
    }
  });

  globalThis.addEventListener("languagechange", render);

  globalThis.addEventListener("storage", (e) => {
    if (!e.key || e.key === LANG_SUGGEST_STORAGE_KEY) {
      inMemoryState = null;
      render();
    }
  });

  globalThis.addEventListener("pageshow", (e) => {
    if (e.persisted) render();
  });

  globalThis.addEventListener("resize", () => {
    if (!bubble.hidden) positionCaret();
  });

  render();
}
