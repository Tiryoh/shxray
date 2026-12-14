import type { AnalysisReport, FlowStep } from "@shxray/analyze";
import { escapeControls } from "@shxray/escape";
import { mentionsEscalation } from "./format";

export function escapeHtml(text: string): string {
  return escapeControls(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderFlowChildrenHtml(children: FlowStep[]): string {
  if (children.length === 0) return "";
  return `<ul class="wb-flow__children">${
    children
      .map((child) => {
        const childEsc = mentionsEscalation(child.text);
        const childBtn = child.line
          ? `<button type="button" class="wb-line-link" data-jump-line="${child.line}">L${child.line}</button>`
          : "";
        const childNote = child.unresolved
          ? `<span class="wb-flow__note">${escapeHtml(child.unresolved)}</span>`
          : "";
        const nested = renderFlowChildrenHtml(child.children);
        return `<li class="wb-flow__child${
          childEsc ? " wb-flow__item--escalation" : ""
        }">
          <div class="wb-flow__main">
            <span class="wb-flow__text">${escapeHtml(child.text)}</span>
            ${childNote}
            ${nested}
          </div>
          ${childBtn}
        </li>`;
      })
      .join("")
  }</ul>`;
}

export function renderFlowItemsHtml(steps: FlowStep[], startIndex = 0): string {
  return steps
    .map((step, i) => {
      const esc = mentionsEscalation(step.text);
      const lineBtn = step.line
        ? `<button type="button" class="wb-line-link" data-jump-line="${step.line}">L${step.line}</button>`
        : "";
      const note = step.unresolved
        ? `<span class="wb-flow__note">${escapeHtml(step.unresolved)}</span>`
        : "";
      const children = renderFlowChildrenHtml(step.children);
      return `<li class="wb-flow__item${esc ? " wb-flow__item--escalation" : ""}">
        <span class="wb-flow__idx">${startIndex + i + 1}.</span>
        <div class="wb-flow__main">
          <span class="wb-flow__text">${escapeHtml(step.text)}</span>
          ${note}
          ${children}
        </div>
        ${lineBtn}
      </li>`;
    })
    .join("");
}

export function renderDetailsHtml(
  report: AnalysisReport,
  headings: Record<string, string>,
  noItems: string,
): string {
  const sections: Array<{ title: string; items: string[] }> = [
    {
      title: headings.platforms ?? "Platforms",
      items: [
        ...(report.platforms.operatingSystems.length > 0
          ? [`OS: <code>${escapeHtml(report.platforms.operatingSystems.join(", "))}</code>`]
          : []),
        ...(report.platforms.architectures.length > 0
          ? [`Arch: <code>${escapeHtml(report.platforms.architectures.join(", "))}</code>`]
          : []),
      ],
    },
    {
      title: headings.installs ?? "Install paths",
      items: report.installs.map(
        (fact) =>
          `<code>${escapeHtml(fact.action)}</code> <code>${escapeHtml(fact.destination)}</code> <button type="button" class="wb-line-link" data-jump-line="${fact.evidence.line}">L${fact.evidence.line}</button>`,
      ),
    },
    {
      title: headings.privileges ?? "Privileges",
      items: report.privileges.map((fact) => {
        const isEsc = fact.kind !== "root-check";
        return `<span class="${isEsc ? "wb-text--danger" : ""}"><code>${escapeHtml(fact.kind)}</code> ${escapeHtml(fact.detail)}</span> <button type="button" class="wb-line-link" data-jump-line="${fact.evidence.line}">L${fact.evidence.line}</button>`;
      }),
    },
    {
      title: headings.downloads ?? "Downloads",
      items: report.network.downloads.map((fact) => {
        const targets = [...fact.urls, ...fact.references].join(", ");
        return `<code>${escapeHtml(fact.tool)}</code> <code>${escapeHtml(targets)}</code> <button type="button" class="wb-line-link" data-jump-line="${fact.evidence.line}">L${fact.evidence.line}</button>`;
      }),
    },
    {
      title: headings.integrity ?? "Integrity checks",
      items: report.network.integrity.map(
        (fact) =>
          `<code>${escapeHtml(fact.tool)}</code> ${escapeHtml(fact.detail)} <button type="button" class="wb-line-link" data-jump-line="${fact.evidence.line}">L${fact.evidence.line}</button>`,
      ),
    },
    {
      title: headings.sideEffects ?? "Side effects",
      items: report.sideEffects.map((fact) => {
        const danger = fact.severity === "high" || fact.severity === "medium";
        return `<span class="${danger ? "wb-text--danger" : ""}"><code>${escapeHtml(fact.kind)}</code> (${escapeHtml(fact.severity)}) ${escapeHtml(fact.detail)}</span> <button type="button" class="wb-line-link" data-jump-line="${fact.evidence.line}">L${fact.evidence.line}</button>`;
      }),
    },
    {
      title: headings.options ?? "CLI flags",
      items: report.interface.options.map(
        (fact) =>
          `<code>${escapeHtml(fact.flags.join(", "))}</code> <button type="button" class="wb-line-link" data-jump-line="${fact.evidence.line}">L${fact.evidence.line}</button>`,
      ),
    },
    {
      title: headings.environment ?? "Environment variables",
      items: report.interface.environment.map((fact) => {
        const def = fact.defaultValue ? ` = <code>${escapeHtml(fact.defaultValue)}</code>` : "";
        return `<code>${escapeHtml(fact.name)}</code>${def} <button type="button" class="wb-line-link" data-jump-line="${fact.evidence.line}">L${fact.evidence.line}</button>`;
      }),
    },
  ];

  return sections
    .map(
      (sec) => `<div class="wb-detail-group">
      <h3 class="wb-detail-group__title">${escapeHtml(sec.title)}</h3>
      ${
        sec.items.length === 0
          ? `<p class="wb-detail-group__empty">${escapeHtml(noItems)}</p>`
          : `<ul class="wb-detail-list">${sec.items.map((item) => `<li>${item}</li>`).join("")}</ul>`
      }
    </div>`,
    )
    .join("");
}
