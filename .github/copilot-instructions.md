# Copilot Code Review Instructions

## ADR Review

Check whether the change should be documented as an ADR (see `docs/adr/README.md` and the ADR section in `AGENTS.md`).
Flag missing ADR coverage when a PR introduces or materially changes an architectural or policy-level decision whose rationale should be preserved, not just its implementation.
Typical examples include:

- Recovery or failure-handling policy changes
- Runtime-boundary decisions
- Data format compatibility or parsing strategy changes
- Cross-cutting behavior contracts that multiple modules must follow

Do not ask for an ADR for routine bug fixes, local refactors, isolated UI tweaks, or test-only changes unless they also introduce a lasting design decision.
