# Contributing to After-School Pick-Up System

How work moves from an idea to production. It applies to every change, however small.

## Workflow

1. **Issue first.** Every unit of work starts as a GitHub issue: features, fixes, docs, chores and spikes. The issue says why the work is needed and what done looks like. It carries one `type:*` label (`type:feat`, `type:fix`, `type:docs`, `type:chore`, `type:refactor`, `type:test`) and, where the project uses them, one `area:*` label and a milestone.
2. **Branch per issue.** Branch from `main` as `<issue>-<slug>`, for example `42-follow-up-filters`.
3. **Pull request per issue.** The PR targets `main`, includes `Closes #<issue>`, and is assigned to its author. Large tasks are split into follow-up issues so each PR stays reviewable.
4. **Verification in the PR body.** List the checks that were run with their results (pass counts, timings) and what was checked by hand: which screen, which input, what was seen. "Tests pass" alone is not enough.
5. **Squash merge** once CI is green. The squashed commit uses the PR title and number, for example `feat: filter follow-ups by staff (#43)`.

## Commits

- [Conventional Commits](https://www.conventionalcommits.org/): `feat: ...`, `fix: ...`, `docs: ...`, `chore: ...`, `refactor: ...`, `test: ...`, with a scope when it helps (`feat(intros): ...`).
- Imperative mood, subject at most 72 characters. The body explains why.
- One logical change per commit.

## Definition of done

A change is done when all of these hold:

1. All checks are green on the branch (`npm run lint && npm run lint:biome && npm run typecheck && npm test`), and the PR body reports the results.
2. Docs are updated where behaviour changed: README, `docs/`, or a new ADR.
3. `CHANGELOG.md` has an entry under `Unreleased` for user-visible changes.
4. The PR body says what was verified by hand.

## Decisions

Lasting technical decisions are recorded as short ADRs in [`docs/adr/`](docs/adr/). A new decision, or a reversal of an old one, gets a new ADR; old ADRs are superseded, never rewritten.
