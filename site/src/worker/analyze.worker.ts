import { analyze } from "@shxray/analyze";
import type { AnalysisReport, Locale, ShellVariant } from "@shxray/analyze";

export interface AnalyzeRequest {
  id: number;
  source: string;
  name?: string;
  variant: ShellVariant;
  locale: Locale;
}

export type AnalyzeResponse =
  | {
    id: number;
    ok: true;
    report: AnalysisReport;
    durationMs: number;
  }
  | {
    id: number;
    ok: false;
    error: string;
  };

self.addEventListener("message", async (event: MessageEvent<AnalyzeRequest>) => {
  const { id, source, name, variant, locale } = event.data;
  const started = performance.now();
  try {
    const report = await analyze(source, {
      name: name ?? "pasted.sh",
      variant,
      locale,
    });
    const response: AnalyzeResponse = {
      id,
      ok: true,
      report,
      durationMs: Math.round(performance.now() - started),
    };
    self.postMessage(response);
  } catch (error) {
    const response: AnalyzeResponse = {
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
    self.postMessage(response);
  }
});
