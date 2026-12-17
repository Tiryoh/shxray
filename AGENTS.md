# AGENTS.md

Design and requirements are documented under `docs/`. ADRs are in `docs/adr/` (see `docs/adr/README.md`).

## Workflow

- Before starting, restate the goal and make only the minimum change that meets it.
- When changing code, reconsider the design from scratch and keep the change minimal.
- First check whether any code has become unnecessary and whether the code can be kept small.
- After a change, always verify that it actually works.
- Fix the root cause of a bug, not the symptom.
- Make reversible changes without asking, and explain why you chose them. Ask for confirmation only before irreversible operations, such as deleting data, deploying, pushing, merging, or force-pushing.

## Tests

- Understand the requirements and turn the expected behavior into tests. Do not test implementation details.

## Comments and Documentation

- Keep comments to a minimum, and write only what explains the intent of the code.
- Do not write the history of discussions, decisions, or the reasons for choices in code. Record them only in the PR and in documents under `docs/` (ADRs in `docs/adr/`).

## Pull Requests

- Open pull requests as ready for review, not as drafts.
- Use `type(scope): subject` for the title.
- Fill in `.github/pull_request_template.md`. Keep its `##` headings in order and each section to at most 40 lines:
  1. Related Issue
  2. Rationale
  3. What Changed
  4. Scope
  5. Trade-offs
  6. Verification
  7. AI Disclosure
- Under "Verification", attach the logs and command history used for verification.
- Under "AI Disclosure", list the models used. The harness is not required there.
- Leave the "A human has reviewed all changes" checkbox unchecked. Only a human checks it.
- This project uses squash merges. Collect the `Assisted-by` trailers from all PR commits, remove exact duplicate lines, and place them at the end of the PR body, separated from the preceding text by a blank line. PR-only additions are allowed; commits without trailers do not require one.
- Before confirming a squash merge, verify that the resulting commit message retains the PR trailer block.

## ADRs

Use an Architecture Decision Record when a change needs to preserve the reason behind a design choice, not just the implementation details.
When reviewing changes, explicitly check whether the PR introduces or materially changes a design or policy decision that should be captured as an ADR, and flag it if the rationale is not documented.

- Store ADRs in `docs/adr/` (follow `docs/adr/README.md`: English title, Japanese body)
- Use file names like `NNNN-short-kebab-case.md`
- Prefer `Proposed` while implementation is in progress, then update to `Accepted` once shipped
- Keep the ADR focused on one decision

### ADR Template

```md
# ADR: <short decision title>

- Status: Proposed
- Date: YYYY-MM-DD

## Context

Describe the technical background, current constraints, and the specific problem that requires a decision.

## Decision

State the decision clearly and directly.

## Decision Details

Document the concrete rules, scope, and implementation-facing behavior that follow from the decision.

## Alternatives Considered

List the main alternatives and why they were not chosen.

## Consequences

Describe the positive effects, negative effects, and ongoing maintenance cost.

## Verification / Guardrails

Capture the invariants, tests, and checks that should hold after the decision is implemented.
```

## Commit Provenance

Follow https://github.com/Tiryoh/commit-provenance/blob/main/commit-provenance.md for commit provenance.
When AI assisted a commit, add one line per harness and model at the end of the message:

```text
Assisted-by: harness=<harness-id>/<version> model=<provider>/<model-id>
```

Run `prek install` once after cloning to enable the `commit-msg` hook that checks this format.
