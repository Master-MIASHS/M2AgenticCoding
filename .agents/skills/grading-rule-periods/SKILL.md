---
name: grading-rule-periods
description: How the user grades student contributions per period (PERIODS.md) — inactive periods = 0, cap × quality
metadata:
  type: feedback
---

Grading of a student over N elapsed periods (PERIODS.md), each worth 20/N:
- A period with no activity, or only a micro-comment (identity, "merci", "rien à signaler"), a micro-commit, a micro-PR, etc., scores 0. Count GitHub commits, PRs, issues, reviews, comments AND Discussions.
- Cap = (number of active periods) × 20/N.
- Final = cap × Q/20, where Q is a quality grade on active periods (code merged in main, tests, substantive reviews/discussions; penalise unmerged code and thin discussions).

**How to apply:** when asked to grade or compare students, apply this rule directly rather than relative deltas.

## Periods

Times are Europe/Paris local time. Each period is `[start, end)`: an event exactly at a boundary belongs to the next period. N counts only the periods that have started; flag the current period as in progress.

| # | Start | End |
|---|---|---|
| 1 | 2026-08-26 11:00 | 2026-08-31 06:15 |
| 2 | 2026-08-31 06:15 | 2026-09-03 08:30 |
| 3 | 2026-09-03 08:30 | 2026-09-21 06:15 |
| 4 | 2026-09-21 06:15 | 2026-09-29 11:45 |
| 5 | 2026-09-29 11:45 | 2026-10-02 13:45 |
| 6 | 2026-10-02 13:45 | 2026-10-19 13:45 |
| 7 | 2026-10-19 13:45 | 2026-11-16 09:30 |
| 8 | 2026-11-16 09:30 | 2026-11-17 15:00 |
| 9 | 2026-11-17 15:00 | 2026-11-23 07:15 |
| 10 | 2026-11-23 07:15 | 2026-11-27 07:15 |
| 11 | 2026-11-27 07:15 | 2026-12-11 14:00 |

GitHub returns UTC timestamps: convert them to Europe/Paris before bucketing. Daylight saving time ends on 2026-10-25, so the offset is UTC+2 before that date and UTC+1 after it. To collect the activity, use the `audit-activite-projet` skill.

## Output

For each period, list the student's activity and mark it active or 0. Then show N, the number of active periods, the cap, Q with a short justification, and the final grade.
