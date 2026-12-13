import type { AnalysisReport } from "../analyze/types.ts";
import { stringifySafeJson } from "./escape.ts";

export function renderJson(report: AnalysisReport): string {
  return stringifySafeJson(report, 2) + "\n";
}
