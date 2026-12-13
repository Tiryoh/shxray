import type { AnalysisReport, Locale, ShellVariant } from "@shxray/analyze";
import { escapeControls, stringifySafeJson } from "@shxray/escape";
import type { AnalyzeRequest, AnalyzeResponse } from "../worker/analyze.worker";
import { buildAiPrompt, mentionsEscalation, renderPlainTerminal, riskLabel } from "../lib/format";
import { parseScriptFragment } from "../lib/fragment";
import { escapeHtml, renderDetailsHtml, renderFlowItemsHtml } from "../lib/report-html";
import AnalyzeWorker from "../worker/analyze.worker.ts?worker";

export interface BootstrapPreset {
  id: string;
  filename: string;
  variant: ShellVariant;
  source: string;
  heroExcerpt: Array<{ ln: number; text: string; hot: boolean }>;
  report: AnalysisReport;
}

export interface PortalBootstrap {
  locale: Locale;
  labels: {
    copy: string;
    copied: string;
    linesUnit: string;
    statusReady: string;
    statusLoading: string;
    statusAnalyzing: string;
    statusParsed: string;
    statusError: string;
    noItems: string;
    copyPrompt: string;
    copiedPrompt: string;
    geminiNotice: string;
    trimmedNotice: string;
    detailsHeadings: Record<string, string>;
  };
  presets: BootstrapPreset[];
}

export function initPortalClient(): void {
  const dataEl = document.getElementById("portal-bootstrap");
  if (!dataEl?.textContent) return;
  const bootstrap = JSON.parse(dataEl.textContent) as PortalBootstrap;

  initCopyButtons(bootstrap.labels.copied);
  initHeroTabs(bootstrap);
  initMappingTrace();
  initWorkbench(bootstrap);
}

const flashTimers = new WeakMap<HTMLButtonElement, ReturnType<typeof setTimeout>>();

function flashButtonLabel(
  btn: HTMLButtonElement,
  nextLabel: string,
  durationMs = 1400,
): void {
  const original = btn.dataset.originalLabel ?? btn.textContent ?? "";
  btn.dataset.originalLabel = original;
  const lockedWidth = Math.ceil(btn.getBoundingClientRect().width);
  if (lockedWidth > 0) {
    btn.style.minWidth = `${lockedWidth}px`;
  }
  btn.textContent = nextLabel;
  const existingTimer = flashTimers.get(btn);
  if (existingTimer) globalThis.clearTimeout(existingTimer);
  const timer = globalThis.setTimeout(() => {
    btn.textContent = original;
    btn.style.removeProperty("min-width");
    flashTimers.delete(btn);
  }, durationMs);
  flashTimers.set(btn, timer);
}

function initCopyButtons(copiedLabel: string): void {
  document.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const text = btn.dataset.copy;
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        flashButtonLabel(btn, copiedLabel, 1400);
      } catch {
        // clipboard unavailable
      }
    });
  });
}

function initHeroTabs(bootstrap: PortalBootstrap): void {
  const tabs = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-hero-preset]"),
  );
  const sourceNameEl = document.getElementById("hero-source-name");
  const sourceVariantEl = document.getElementById("hero-source-variant");
  const sourceLinesNode = document.getElementById("hero-source-lines");
  const platformsEl = document.getElementById("hero-platforms");
  const reportBodyNode = document.getElementById("hero-report-body");

  if (tabs.length === 0 || !sourceLinesNode || !reportBodyNode) return;
  const sourceLinesEl: HTMLElement = sourceLinesNode;
  const reportBodyEl: HTMLElement = reportBodyNode;

  function renderHeroPreset(id: string) {
    const preset = bootstrap.presets.find((p) => p.id === id);
    if (!preset) return;

    tabs.forEach((tab) => {
      const selected = tab.dataset.heroPreset === id;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.tabIndex = selected ? 0 : -1;
    });

    if (sourceNameEl) sourceNameEl.textContent = escapeControls(preset.filename);
    if (sourceVariantEl) sourceVariantEl.textContent = preset.variant;
    if (platformsEl) {
      platformsEl.textContent =
        preset.report.platforms.operatingSystems.join(", ") || "any os";
    }

    sourceLinesEl.innerHTML = preset.heroExcerpt
      .map(
        (row) => `<li class="xray-code__line${row.hot ? " xray-code__line--hot" : ""}">
        <span class="xray-code__ln">${row.ln}</span>
        <code class="xray-code__text">${escapeHtml(row.text)}</code>
      </li>`,
      )
      .join("");

    const topSteps = preset.report.flow.steps.slice(0, 5);
    const r = preset.report;
    reportBodyEl.innerHTML = `
      <div class="xray-risk">
        <span class="xray-risk__badge" data-risk="${escapeHtml(r.summary.risk)}">
          ${escapeHtml(riskLabel(r.summary.risk, bootstrap.locale))}
        </span>
        <span class="xray-risk__meta">${r.source.lines} ${escapeHtml(bootstrap.labels.linesUnit)}</span>
      </div>
      <p class="xray-summary">${escapeHtml(r.summary.sentences[0] ?? r.summary.headline)}</p>
      <ol class="xray-flow">
        ${topSteps
          .map((step, idx) => {
            const esc = mentionsEscalation(step.text);
            return `<li class="xray-flow__item${esc ? " xray-flow__item--escalation" : ""}">
              <span class="xray-flow__idx">${idx + 1}.</span>
              <span class="xray-flow__text">${escapeHtml(step.text)}</span>
              ${step.line ? `<span class="xray-flow__ln">L${step.line}</span>` : ""}
            </li>`;
          })
          .join("")}
      </ol>
    `;
  }

  tabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => {
      if (tab.dataset.heroPreset) renderHeroPreset(tab.dataset.heroPreset);
    });
    tab.addEventListener("keydown", (ev) => {
      if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
      ev.preventDefault();
      const next =
        ev.key === "ArrowRight"
          ? tabs[(idx + 1) % tabs.length]
          : tabs[(idx - 1 + tabs.length) % tabs.length];
      if (next?.dataset.heroPreset) {
        renderHeroPreset(next.dataset.heroPreset);
        next.focus();
      }
    });
  });
}

function initMappingTrace(): void {
  const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-map-key]"));
  const tabs = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-mapping-tab]"),
  );
  const view = document.getElementById("mapping-view");
  const outputs = Array.from(
    document.querySelectorAll<HTMLElement>("[data-mapping-out]"),
  );

  function setMode(mode: string) {
    if (view) view.dataset.mappingMode = mode;
    tabs.forEach((tab) => {
      const active = tab.dataset.mappingTab === mode;
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.tabIndex = active ? 0 : -1;
    });
    outputs.forEach((el) => {
      el.hidden = el.dataset.mappingOut !== mode;
    });
  }

  tabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => {
      if (tab.dataset.mappingTab) setMode(tab.dataset.mappingTab);
    });
    tab.addEventListener("keydown", (ev) => {
      if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
      ev.preventDefault();
      const next =
        ev.key === "ArrowRight"
          ? tabs[(idx + 1) % tabs.length]
          : tabs[(idx - 1 + tabs.length) % tabs.length];
      if (next?.dataset.mappingTab) {
        setMode(next.dataset.mappingTab);
        next.focus();
      }
    });
  });

  if (rows.length === 0) return;

  function setActive(key: string | null) {
    rows.forEach((el) => {
      el.classList.toggle("is-mapped", Boolean(key && el.dataset.mapKey === key));
    });
  }

  rows.forEach((el) => {
    const key = el.dataset.mapKey ?? null;
    el.addEventListener("pointerenter", () => setActive(key));
    el.addEventListener("focus", () => setActive(key));
    el.addEventListener("pointerleave", () => setActive(null));
    el.addEventListener("blur", () => setActive(null));
  });
}

function initWorkbench(bootstrap: PortalBootstrap): void {
  const textareaNode = document.getElementById("wb-editor") as HTMLTextAreaElement | null;
  const gutter = document.getElementById("wb-gutter");
  const statusEl = document.getElementById("wb-status");
  const fileInput = document.getElementById("wb-file-input") as HTMLInputElement | null;
  const dropZone = document.getElementById("wb-drop-zone");
  const activeFileEl = document.getElementById("wb-active-file");
  const summaryPanelNode = document.getElementById("wb-panel-summary");
  const detailsPanelNode = document.getElementById("wb-panel-details");
  const jsonCodeNode = document.getElementById("wb-json-code");
  const terminalCodeNode = document.getElementById("wb-terminal-code");
  const copyOutBtn = document.getElementById("wb-copy-output") as HTMLButtonElement | null;
  const chatGptLink = document.getElementById("wb-ask-chatgpt") as HTMLAnchorElement | null;
  const claudeLink = document.getElementById("wb-ask-claude") as HTMLAnchorElement | null;
  const geminiBtn = document.getElementById("wb-ask-gemini") as HTMLButtonElement | null;
  const copyPromptBtn = document.getElementById("wb-copy-prompt") as HTMLButtonElement | null;
  const aiFeedbackEl = document.getElementById("wb-ai-feedback");

  if (!textareaNode || !summaryPanelNode || !detailsPanelNode || !jsonCodeNode || !terminalCodeNode) {
    return;
  }
  const textarea: HTMLTextAreaElement = textareaNode;
  const summaryPanel: HTMLElement = summaryPanelNode;
  const detailsPanel: HTMLElement = detailsPanelNode;
  const jsonCode: HTMLElement = jsonCodeNode;
  const terminalCode: HTMLElement = terminalCodeNode;

  const presetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-wb-preset]"),
  );
  const variantButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-wb-variant]"),
  );
  const localeButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-wb-locale]"),
  );
  const tabButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-wb-tab]"),
  );
  const tabPanels = Array.from(
    document.querySelectorAll<HTMLElement>("[data-wb-panel]"),
  );

  let currentFilename = bootstrap.presets[0]?.filename ?? "installer.sh";
  let currentVariant: ShellVariant = bootstrap.presets[0]?.variant ?? "bash";
  let currentLocale: Locale = bootstrap.locale;
  let currentTab = "summary";
  let currentReport: AnalysisReport = bootstrap.presets[0]!.report;
  let worker: Worker | null = null;
  let requestCounter = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let highlightedLine: number | null = null;

  function renderGutter() {
    if (!gutter || !textarea) return;
    const count = Math.max(1, textarea.value.split("\n").length);
    const items: string[] = [];
    for (let i = 1; i <= count; i++) {
      const cls =
        highlightedLine === i
          ? "wb-gutter__ln wb-gutter__ln--active"
          : "wb-gutter__ln";
      items.push(`<span class="${cls}">${i}</span>`);
    }
    gutter.innerHTML = items.join("");
  }

  function syncGutterScroll() {
    if (!gutter || !textarea) return;
    gutter.scrollTop = textarea.scrollTop;
  }

  function jumpToLine(lineNumber: number) {
    if (!textarea) return;
    const lines = textarea.value.split("\n");
    const target = Math.max(1, Math.min(lineNumber, lines.length));
    let offset = 0;
    for (let i = 0; i < target - 1; i++) {
      offset += (lines[i]?.length ?? 0) + 1;
    }
    const lineLen = lines[target - 1]?.length ?? 0;
    highlightedLine = target;
    renderGutter();
    textarea.focus();
    textarea.setSelectionRange(offset, offset + lineLen);
    const lineHeight = 22;
    textarea.scrollTop = Math.max(0, (target - 4) * lineHeight);
    syncGutterScroll();
  }

  function ensureWorker(): Worker {
    if (!worker) {
      if (statusEl) statusEl.textContent = bootstrap.labels.statusLoading;
      worker = new AnalyzeWorker();
      worker.addEventListener("message", (event: MessageEvent<AnalyzeResponse>) => {
        const res = event.data;
        if (res.id !== requestCounter) return;
        if (!res.ok) {
          if (statusEl) statusEl.textContent = `${bootstrap.labels.statusError}: ${res.error}`;
          return;
        }
        currentReport = res.report;
        renderReport(res.report, res.durationMs);
      });
    }
    return worker;
  }

  function renderReport(report: AnalysisReport, durationMs?: number) {
    const loc = report.locale ?? currentLocale;
    const riskText = riskLabel(report.summary.risk, loc);
    const parseErrHtml = report.parse.error
      ? `<div class="wb-parse-error">
          <strong>${escapeHtml(bootstrap.labels.statusError)}</strong>: ${escapeHtml(report.parse.error.message)}
          ${
            report.parse.error.line
              ? `<button type="button" class="wb-line-link" data-jump-line="${report.parse.error.line}">L${report.parse.error.line}</button>`
              : ""
          }
        </div>`
      : "";

    const sentencesHtml = report.summary.sentences
      .map((s) => {
        const esc = mentionsEscalation(s);
        return `<p class="wb-summary-line${esc ? " wb-text--danger" : ""}">${escapeHtml(s)}</p>`;
      })
      .join("");

    const flowNoteHtml = report.flow.note
      ? `<p class="wb-flow__note">${escapeHtml(report.flow.note)}</p>`
      : "";

    const flowHtml =
      report.flow.steps.length > 0
        ? `<ol class="wb-flow">${renderFlowItemsHtml(report.flow.steps)}</ol>`
        : `<p class="wb-detail-group__empty">${escapeHtml(bootstrap.labels.noItems)}</p>`;

    summaryPanel.innerHTML = `
      <div class="wb-report-head">
        <span class="xray-risk__badge" data-risk="${escapeHtml(report.summary.risk)}">${escapeHtml(riskText)}</span>
        <span class="xray-risk__meta">${report.source.lines} ${escapeHtml(bootstrap.labels.linesUnit)}</span>
      </div>
      ${parseErrHtml}
      <div class="wb-summary-block">${sentencesHtml}</div>
      ${flowNoteHtml}
      ${flowHtml}
    `;

    detailsPanel.innerHTML = renderDetailsHtml(
      report,
      bootstrap.labels.detailsHeadings,
      bootstrap.labels.noItems,
    );

    jsonCode.textContent = stringifySafeJson(report, 2);
    terminalCode.textContent = renderPlainTerminal(report);
    syncAiLinks(report, loc);

    if (statusEl) {
      if (!report.parse.ok) {
        statusEl.textContent = bootstrap.labels.statusError;
      } else if (typeof durationMs === "number") {
        statusEl.textContent = `${bootstrap.labels.statusParsed} (${durationMs} ms)`;
      } else {
        statusEl.textContent = bootstrap.labels.statusReady;
      }
    }
  }

  let aiFeedbackTimer: ReturnType<typeof setTimeout> | undefined;
  let lastPromptWasTrimmed = false;

  function showAiFeedback(message: string) {
    if (!aiFeedbackEl) return;
    aiFeedbackEl.textContent = message;
    globalThis.clearTimeout(aiFeedbackTimer);
    aiFeedbackTimer = globalThis.setTimeout(() => {
      aiFeedbackEl.textContent = "";
    }, 5000);
  }

  function syncAiLinks(report: AnalysisReport, loc: Locale) {
    const built = buildAiPrompt(report, loc, 2400);
    lastPromptWasTrimmed = built.trimmed;
    const encoded = encodeURIComponent(built.text);
    if (chatGptLink) chatGptLink.href = `https://chatgpt.com/?q=${encoded}`;
    if (claudeLink) claudeLink.href = `https://claude.ai/new?q=${encoded}`;
  }

  function scheduleAnalyze(immediate = false) {
    globalThis.clearTimeout(debounceTimer);
    const run = () => {
      const w = ensureWorker();
      requestCounter += 1;
      if (statusEl) statusEl.textContent = bootstrap.labels.statusAnalyzing;
      const req: AnalyzeRequest = {
        id: requestCounter,
        source: textarea.value,
        name: currentFilename,
        variant: currentVariant,
        locale: currentLocale,
      };
      w.postMessage(req);
    };
    if (immediate) {
      run();
    } else {
      debounceTimer = globalThis.setTimeout(run, 180);
    }
  }

  function setPressedGroup(
    buttons: HTMLButtonElement[],
    attr: "wbPreset" | "wbVariant" | "wbLocale",
    value: string,
  ) {
    buttons.forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.dataset[attr] === value ? "true" : "false");
    });
  }

  presetButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.wbPreset;
      const preset = bootstrap.presets.find((p) => p.id === id);
      if (!preset) return;
      currentFilename = preset.filename;
      currentVariant = preset.variant;
      highlightedLine = null;
      textarea.value = preset.source;
      if (activeFileEl) activeFileEl.textContent = preset.filename;
      setPressedGroup(presetButtons, "wbPreset", preset.id);
      setPressedGroup(variantButtons, "wbVariant", preset.variant);
      renderGutter();
      if (currentLocale === bootstrap.locale) {
        globalThis.clearTimeout(debounceTimer);
        requestCounter += 1;
        currentReport = preset.report;
        renderReport(preset.report);
      } else {
        scheduleAnalyze(true);
      }
    });
  });

  variantButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = btn.dataset.wbVariant as ShellVariant | undefined;
      if (!v || v === currentVariant) return;
      currentVariant = v;
      setPressedGroup(variantButtons, "wbVariant", v);
      scheduleAnalyze(true);
    });
  });

  localeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const l = btn.dataset.wbLocale as Locale | undefined;
      if (!l || l === currentLocale) return;
      currentLocale = l;
      setPressedGroup(localeButtons, "wbLocale", l);
      scheduleAnalyze(true);
    });
  });

  tabButtons.forEach((btn, idx) => {
    const activate = (targetBtn: HTMLButtonElement) => {
      const tab = targetBtn.dataset.wbTab;
      if (!tab) return;
      currentTab = tab;
      tabButtons.forEach((b) => {
        const active = b.dataset.wbTab === tab;
        b.setAttribute("aria-selected", active ? "true" : "false");
        b.tabIndex = active ? 0 : -1;
      });
      tabPanels.forEach((panel) => {
        panel.hidden = panel.dataset.wbPanel !== tab;
      });
    };

    btn.addEventListener("click", () => activate(btn));
    btn.addEventListener("keydown", (ev) => {
      if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
      ev.preventDefault();
      const next =
        ev.key === "ArrowRight"
          ? tabButtons[(idx + 1) % tabButtons.length]
          : tabButtons[(idx - 1 + tabButtons.length) % tabButtons.length];
      if (next) {
        activate(next);
        next.focus();
      }
    });
  });

  textarea.addEventListener("input", () => {
    highlightedLine = null;
    currentFilename = "pasted.sh";
    if (activeFileEl) activeFileEl.textContent = escapeControls(currentFilename);
    presetButtons.forEach((b) => b.setAttribute("aria-pressed", "false"));
    renderGutter();
    scheduleAnalyze(false);
  });
  textarea.addEventListener("scroll", syncGutterScroll, { passive: true });

  document.getElementById("workbench")?.addEventListener("click", (ev) => {
    const target = ev.target;
    if (!(target instanceof HTMLElement)) return;
    const btn = target.closest<HTMLButtonElement>("[data-jump-line]");
    if (!btn?.dataset.jumpLine) return;
    const line = Number.parseInt(btn.dataset.jumpLine, 10);
    if (Number.isFinite(line)) jumpToLine(line);
  });

  function loadLocalFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      currentFilename = file.name || "local.sh";
      highlightedLine = null;
      textarea.value = reader.result;
      if (activeFileEl) activeFileEl.textContent = escapeControls(currentFilename);
      presetButtons.forEach((b) => b.setAttribute("aria-pressed", "false"));
      renderGutter();
      scheduleAnalyze(true);
    };
    reader.readAsText(file);
  }

  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) loadLocalFile(file);
    fileInput.value = "";
  });

  if (dropZone) {
    dropZone.addEventListener("dragover", (ev) => {
      ev.preventDefault();
      dropZone.classList.add("is-dragover");
    });
    dropZone.addEventListener("dragleave", () => {
      dropZone.classList.remove("is-dragover");
    });
    dropZone.addEventListener("drop", (ev) => {
      ev.preventDefault();
      dropZone.classList.remove("is-dragover");
      const file = ev.dataTransfer?.files?.[0];
      if (file) loadLocalFile(file);
    });
  }

  copyOutBtn?.addEventListener("click", async () => {
    const text =
      currentTab === "json"
        ? stringifySafeJson(currentReport, 2)
        : renderPlainTerminal(currentReport);
    try {
      await navigator.clipboard.writeText(text);
      flashButtonLabel(copyOutBtn, bootstrap.labels.copied, 1400);
    } catch {
      // clipboard unavailable
    }
  });

  [chatGptLink, claudeLink].forEach((link) => {
    link?.addEventListener("click", async () => {
      syncAiLinks(currentReport, currentLocale);
      if (lastPromptWasTrimmed) {
        try {
          const full = buildAiPrompt(currentReport, currentLocale, 8000).text;
          await navigator.clipboard.writeText(full);
          showAiFeedback(bootstrap.labels.trimmedNotice);
        } catch {
          // clipboard unavailable
        }
      }
    });
  });

  geminiBtn?.addEventListener("click", async () => {
    const full = buildAiPrompt(currentReport, currentLocale, 8000).text;
    try {
      await navigator.clipboard.writeText(full);
    } catch {
      // clipboard unavailable
    }
    showAiFeedback(bootstrap.labels.geminiNotice);
    globalThis.open("https://gemini.google.com/app", "_blank", "noopener,noreferrer");
  });

  copyPromptBtn?.addEventListener("click", async () => {
    const full = buildAiPrompt(currentReport, currentLocale, 8000).text;
    try {
      await navigator.clipboard.writeText(full);
      flashButtonLabel(copyPromptBtn, bootstrap.labels.copiedPrompt, 1600);
    } catch {
      // clipboard unavailable
    }
  });

  async function applyFragmentIfPresent() {
    const hash = globalThis.location?.hash ?? "";
    const payload = await parseScriptFragment(hash);
    if (!payload) return;

    currentFilename = payload.name;
    if (payload.variant) {
      currentVariant = payload.variant;
      setPressedGroup(variantButtons, "wbVariant", payload.variant);
    }
    highlightedLine = null;
    textarea.value = payload.source;
    if (activeFileEl) activeFileEl.textContent = escapeControls(currentFilename);
    presetButtons.forEach((b) => b.setAttribute("aria-pressed", "false"));
    renderGutter();
    scheduleAnalyze(true);

    try {
      globalThis.history.replaceState(null, "", "#workbench");
    } catch {
      // history API unavailable
    }
    document.getElementById("workbench")?.scrollIntoView({ behavior: "auto" });
  }

  globalThis.addEventListener("hashchange", () => {
    void applyFragmentIfPresent();
  });

  syncAiLinks(currentReport, currentLocale);
  renderGutter();
  void applyFragmentIfPresent();
}
