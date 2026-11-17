---
name: pr-review
description: Rigorous review of a GitHub pull request (or local branch diff) covering code quality, duplication, project integration (is the code actually wired in, documented, tested, discoverable by humans and agents?), bugs, completeness, security, performance and scope. Use this skill whenever the user asks to review, audit, check, validate, critique or "look at" a PR, a branch, a diff or a merge request, pastes a github.com/.../pull/N link, asks "is this ready to merge?", or wants to verify that agent-generated code is really integrated and not dead code. Trigger even if the user only says "check this PR" or "what do you think of this change".
---

# PR Review

Review a pull request the way a demanding maintainer would. The goal is not to
list style nits; it is to answer one question: **should this be merged as is,
merged after changes, or not merged — and why?**

This matters most for agent-generated PRs. Agents readily produce code that
compiles, passes its own tests, and looks plausible, yet is never called,
duplicates something that already exists, has no documentation, and quietly
skips half of the task. The review therefore puts as much weight on
**integration and completeness** as on code quality.

## Workflow

### 1. Gather context (do not review blind)

Run `scripts/gather_pr_context.sh <PR-url-or-number> [repo]` when `gh` is
available. It collects metadata, the diff, changed files, CI status and
existing review comments into a working directory. If `gh` is unavailable, use
`git diff <base>...HEAD`, or `web_fetch` the PR page / `.diff` URL.

Then read, in this order:
1. PR title, description, linked issues: this is the **intent contract**.
2. Repo guidance: `README`, `CONTRIBUTING`, `AGENTS.md`, `CLAUDE.md`,
   `docs/`, `skills/`, lint/format configs, CI workflows.
3. The diff, file by file. For every non-trivial changed file, also open the
   **surrounding unchanged code** (callers, siblings, the module it lives in).
   A diff alone hides duplication and integration problems.

Reviewing only the diff is the single most common reason reviews miss real
problems. Search the repo (`grep`/`rg`) to answer questions instead of guessing.

### 2. Establish intent

State in 2-3 sentences what the PR claims to do and what the linked issue
asked for. Every later finding is judged against this. If the description is
missing or vague, say so; that is itself a finding.

### 3. Run the checks below

Work through every dimension. Skip none, but spend time proportionally: a
docs-only PR needs little on performance, a core-algorithm PR needs a lot on
bugs. Mark a dimension "N/A" explicitly rather than silently dropping it.

### 4. Verify, don't assume

Where possible, actually run things: build, tests, linter, type-checker, and
the new feature itself. A claim like "tests pass" in the PR body is not
evidence. If you cannot run the code (no checkout, no network), say which
findings are static-analysis-only so the reader can weigh them.

### 5. Report

Use the output format at the bottom. Lead with the verdict.

---

## The checks

### A. Integration: is it really part of the project?

This is the check that distinguishes a real review from a lint pass. For each
new function, module, class, CLI flag, config key, endpoint, or component:

- **Reachability.** Is it called/imported/registered from somewhere that runs
  in production or in a documented entry point? Search for usages
  (`rg -n "symbol_name"`). Code referenced only by its own tests is dead code.
- **Wiring.** Is it exported (`mod.rs`/`__init__.py`/`index.ts`), registered
  (router, plugin registry, CLI subcommand, DI container, feature flag),
  added to build files (`Cargo.toml`, `pyproject.toml`, `package.json`, CI)?
- **Entry points.** Can a user actually trigger the feature (UI, CLI, API,
  config) without editing source?
- **Documentation.** Is there a README section, docstring, docs page, or
  changelog entry explaining *what it is, when to use it, how to use it*? A
  feature nobody can discover or understand is not integrated.
- **Agent discoverability.** If the repo uses agent guidance (`AGENTS.md`,
  `CLAUDE.md`, `skills/`, `.cursor/rules`), does the PR update it when it
  changes conventions, commands, or architecture? Does a new capability that
  agents should use have a skill or doc entry?
- **Examples.** For libraries and tools: at least one runnable example, or a
  test that doubles as one.
- **Conventions.** File placement, naming, error-handling style, logging,
  config mechanism, and dependency choices match the rest of the project, not
  a generic pattern the model preferred.
- **Migration and compatibility.** Public API, schema, config or file-format
  changes: are they versioned, migrated, and noted as breaking if needed?
- **Dependencies.** New dependency added? Is it justified, maintained,
  license-compatible, and not duplicating an existing one?

Typical red flags: new `utils`/`helpers` file nobody imports; a "service" with
no caller; a script not mentioned in any README or CI; a config option read
nowhere; tests that only exercise mocks of the new code itself.

### B. Duplication

- Search for **existing** implementations of the same behavior before
  accepting new code: `rg` on function names, distinctive literals, error
  messages, and domain terms. Agents often re-implement what is already in the
  repo under a different name.
- Look for **internal duplication** within the PR: copy-pasted blocks,
  near-identical functions differing by one parameter, repeated constants,
  parallel structs/classes that should share a trait/base/generic.
- Look for **re-invented standard library / framework features** (hand-rolled
  retry, argument parsing, date handling, serialization, caching).
- Flag duplicated *tests* and *docs* too.
- For each finding give the location of the original and a concrete
  consolidation suggestion (reuse X, extract Y, generalize Z). Do not flag
  trivial similarity (a few lines, idiomatic boilerplate) as duplication.

### C. Code quality

- **Readability.** Clear names, small focused functions, shallow nesting, no
  cleverness without a comment explaining why.
- **Design.** Single responsibility, sensible abstraction level, no premature
  generalization, no leaky abstractions, no god objects, no circular
  dependencies. Public surface area is minimal.
- **Error handling.** No swallowed errors, no bare `except`/`unwrap()` on
  fallible paths in non-test code, errors carry context, failure modes are
  explicit rather than silent defaults.
- **Consistency.** Passes the repo's formatter and linter; matches local idioms.
- **Comments and docs in code.** Explain *why*, not *what*. No stale or
  misleading comments, no commented-out code, no leftover `TODO`/debug prints/
  `dbg!`/`console.log` without an issue reference.
- **Types and contracts.** Type hints / strong types where the project uses
  them; invariants stated and checked at boundaries.
- **Size.** A PR that mixes unrelated changes or is too large to review should
  be split; say so.
- **Magic values.** Hard-coded paths, URLs, hyperparameters, thresholds, seeds
  that should be config or constants.

### D. Bugs and correctness

Read the changed logic as if you were the compiler and a hostile user.

- Off-by-one, boundary and empty-input cases; integer overflow/truncation;
  float comparison; unit and dtype/shape mismatches.
- Null/None/Option handling; unchecked indexing; unwrapped results.
- Concurrency: shared mutable state, races, deadlocks, missing `await`,
  blocking calls in async code, unsynchronized file access.
- Resource handling: unclosed files/connections/handles, leaks, missing
  cleanup on error paths.
- State and ordering: initialization order, idempotency, retries, partial
  failure leaving inconsistent state.
- Logic inversions, wrong operator, wrong variable (copy-paste errors),
  shadowed names, mutated arguments or default mutable arguments.
- Time, locale, encoding, timezone, path separators, platform differences.
- Behavior change in **untouched callers** of modified code. Grep callers.
- Does the code do what the PR description claims, or only look like it does?
  Trace one realistic end-to-end input through the new path.
- Domain-specific correctness (numerical stability, data leakage, wrong loss
  or metric, train/test contamination, nondeterminism, un-seeded RNG): see
  `references/domain-notes.md`.

For each suspected bug give: location, a concrete triggering input or
scenario, observed vs. expected behavior, and your confidence. Separate
**confirmed** (reproduced or provable from the code) from **suspected**.

### E. Completeness

- Compare the diff to the stated intent and linked issue: every requirement
  and acceptance criterion addressed? List anything missing.
- **Tests.** New behavior covered, including edge cases and failure paths;
  bug fixes include a regression test that fails without the fix; tests assert
  real behavior rather than merely executing code; no tests disabled, skipped,
  or loosened to go green; flaky patterns (sleep, network, wall-clock) avoided.
- **Stubs and placeholders.** `todo!()`, `unimplemented!()`, `pass`, `...`,
  `NotImplementedError`, fake data, hard-coded return values, mocked-out
  production paths, "for now" comments.
- **Surrounding artifacts.** Docs, changelog, migration, type stubs, schema,
  CI config, Dockerfile, env/config templates, i18n, and generated files
  updated as needed.
- **Cleanup.** Removed what the change obsoletes (old code paths, flags,
  docs); no stray files, debug artifacts, large binaries, or notebooks with
  outputs committed.
- **Failure and rollback.** Observable (logs/metrics) and reversible where
  that matters.

### F. Security and safety

Secrets or tokens committed; injection (SQL, shell, path traversal, template);
unsafe deserialization; unvalidated external input; overly broad permissions;
`unsafe` blocks without a justified safety comment; new network calls or data
exfiltration paths; PII in logs; dependency risks and unpinned install scripts;
CI workflow changes that expand token permissions or run untrusted code
(`pull_request_target`).

### G. Performance and scalability

Only where relevant to the change: accidental O(n²), repeated work in loops,
N+1 queries, needless copies/allocations, blocking I/O on hot paths, unbounded
memory growth, missing batching/caching/indexes. Ask for a benchmark rather
than speculating when the impact is unclear.

### H. Scope, hygiene and process

- Diff matches the title and description; no unrelated refactors or drive-by
  reformatting hiding real changes.
- Commits are coherent; the PR description explains *why*, how it was tested,
  and any trade-offs. Breaking changes are flagged.
- CI is green *and meaningful* (are the new tests actually run in CI?).
- Generated or vendored code is labeled as such.
- If the PR is agent-authored: look for hallucinated APIs, imports of
  nonexistent functions or crates/packages, invented config keys, plausible
  but wrong signatures, and overconfident docs that describe behavior the code
  does not have. Verify every external API call against the real library
  version pinned in the repo.

### I. Anything else

Add a section for any concern that does not fit above: licensing, accessibility,
UX, observability, reproducibility, backward compatibility, ethics/data
governance. Do not leave a real concern unreported because it lacks a category.

---

## Severity scale

Use consistently, and say why for each finding.

- **Blocker**: must fix before merge: bug, data loss, security hole, dead or
  unintegrated code, missing core requirement, broken build/tests.
- **Major**: should fix before merge: duplication of existing code, missing
  tests for key paths, missing docs for a user-facing feature, design problem.
- **Minor**: worth fixing, can follow up: readability, naming, small cleanup.
- **Nit**: purely stylistic; batch these, never let them bury real findings.
- **Praise**: say what is done well; it calibrates the review and is useful
  to the author.

## Calibration rules

- **Evidence over opinion.** Every finding cites `file:line` and, where
  possible, a command or snippet that proves it. No vague "could be better".
- **Don't invent problems.** If a dimension is clean, say so in one line.
  A review with ten invented nits is worse than one with two real blockers.
- **Distinguish certainty.** Mark confirmed vs. suspected vs. needs-author-input.
- **Be actionable.** Each finding includes a concrete suggested fix or the
  question the author must answer.
- **Respect the project's own standards** over personal taste; when the repo is
  silent, prefer the language's mainstream conventions.
- **Stay in scope.** Pre-existing problems not touched by the PR go in a
  separate "out of scope observations" list, not in the verdict.
- **Never approve what you could not verify.** State what was and was not run.

## Output format

Use this structure.

```
# PR Review: <title> (#<number>)

## Verdict
<Merge | Merge after changes | Do not merge> — one or two sentences why.

## Intent
<What the PR claims to do / what the issue asked for.>

## What was verified
<Commands run (build/test/lint/run) and results; what could not be run.>

## Scorecard
| Dimension          | Status (OK / Concerns / Fail / N/A) | Summary |
|--------------------|-------------------------------------|---------|
| Integration        |  |  |
| Duplication        |  |  |
| Code quality       |  |  |
| Bugs / correctness |  |  |
| Completeness       |  |  |
| Security           |  |  |
| Performance        |  |  |
| Scope / hygiene    |  |  |

## Findings
### Blockers
1. **<short title>** — `path/file.ext:LINE` — <what, why it matters,
   evidence, suggested fix> (confirmed | suspected)
### Major
...
### Minor / Nits
...

## Integration checklist
- [ ] Reachable from a real entry point
- [ ] Registered / exported / built / in CI
- [ ] Documented (README / docs / docstrings)
- [ ] Agent guidance updated (AGENTS.md / skills) if applicable
- [ ] Example or usage shown
- [ ] Tests exercise real behavior

## Missing for completeness
<Bulleted list of requirements, tests, docs or cleanup still absent.>

## Praise
<What is done well.>

## Out-of-scope observations
<Pre-existing issues noticed but not caused by this PR.>
```

If the user asks to post the review on GitHub, offer to submit it with
`gh pr review <n> --comment|--request-changes|--approve --body-file <file>`
and, for line-level comments, `gh api`. Never post or approve without explicit
confirmation: a review published under the user's name is hard to retract.

## Handling common situations

- **Huge PR**: review in layers (architecture and integration first, then
  per-module). Recommend splitting; don't pretend to have reviewed everything
  at the same depth.
- **No tests exist in the repo**: still flag missing tests, but propose the
  smallest useful test rather than demanding a framework.
- **Only a diff pasted, no repo**: say that integration and duplication checks
  are limited to what is visible, list exactly what you would need to confirm
  them, and keep those findings as "suspected".
- **Draft or WIP PR**: adjust tone and severity (completeness gaps are
  expected), but still report them as a to-do list.
- **Re-review after changes**: check each prior finding explicitly as
  resolved / partially resolved / open, then review only the new delta.
