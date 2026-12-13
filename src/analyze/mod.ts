export { analyze } from "./analyze.ts";
export type { AnalyzeOptions } from "./analyze.ts";
export { escapeControls, stringifySafeJson } from "./invisible.ts";
export type { EscapeControlsOptions } from "./invisible.ts";
export { parseLocale } from "./locale.ts";
export type {
  AnalysisReport,
  DownloadFact,
  EnvFact,
  Evidence,
  FlowStep,
  InstallControl,
  InstallFact,
  IntegrityFact,
  Locale,
  OptionFact,
  PlatformDetection,
  PrivilegeFact,
  Severity,
  ShellVariant,
  SideEffectFact,
  SideEffectKind,
} from "./types.ts";
export { REPORT_VERSION } from "./types.ts";
