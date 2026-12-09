# API (all routes need a session cookie; POST/PUT need an allowed Origin)

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | /api/admin/cohorts | admin | Create a class from a template. Body: `courseCode, facultyName, slot, semester, courseType (theory/lab/embedded), embeddedRatio (3:1/1:1, embedded only), gradingMode, absoluteCutoffs?`. 409 if course+faculty+slot+semester exists. |
| GET | /api/cohorts?courseCode&slot&semester&faculty | student | Find a class. Returns configuration only. |
| GET | /api/cohorts/:id | student | Cohort config + whether you are enrolled. |
| POST | /api/cohorts/:id/enroll | student | Idempotent. Voluntary enrolment for now (`rosterVerified` is the later hook). |
| GET | /api/cohorts/:id/marks | enrolled | Your own marks only. |
| PUT | /api/cohorts/:id/marks/:code | enrolled | `{ rawMark }`. 0..maxMark. A changed value pushes the old one onto `revisions`. Returns `outcome: created/updated/unchanged`. |
| POST | /api/cohorts/:id/whatif | enrolled | `{ hypothetical: { CAT2: 40 } }` -> `current, withHypothetical, maxPotential`. |
| GET | /api/cohorts/:id/standing | enrolled | Estimated grade, percentile, z-score, class mean/SD and grade cutoffs, plus per-assessment class averages. |
| POST | /api/cohorts/:id/target | enrolled | `{ grade: S-E, cutoff? }`. Points and marks needed in the remaining assessments, plus what changes if the cutoff moves by 5. |
| POST | /api/cohorts/:id/simulate | enrolled | `{ rho?, myExpectedPercent?, runs?, seed? }`. Monte Carlo grade probabilities, final-score range and cutoff ranges. Rate limited (12/min). |

### How the simulation works
- **Who is simulated:** the same comparison group as standing (students who entered everything you have), so the group is only as good as the sample (>= `MIN_PEERS`, else 409 `too_few_peers`). Absolute grading doesn't need a class to define cutoffs, so it still runs for you alone.
- **Each run:** every student's remaining assessments are drawn, final aggregates formed, the relative cutoffs (incl. the special S rule) recomputed from scratch, and your grade recorded. So cutoffs move run to run, unlike the target calculator.
- **Remaining assessments:** mean/spread come from class data when >= `MIN_PEERS` students entered that assessment, otherwise they are assumed from the class's performance so far (spread at least 10 points). Results are clamped to 0-100%.
- **Correlation `rho`:** a student's result on a later test is pulled towards how they did so far, `mu + sigma * (rho*z + sqrt(1-rho^2)*noise)`, where z is how far above/below the class they have been. Default 0.6; it is not fitted from data, so the UI offers low/moderate/high. Higher means rankings stay stable.
- **`myExpectedPercent`:** replaces the regression-to-the-mean estimate for you only.
- **Not modelled:** students who haven't submitted (the sample may be stronger than the class), assessments others entered that you haven't, and anything that changes weights or rules. Work is bounded (peers x assessments x runs <= ~5M).

### How the target calculator works
- Cutoff source, in order: your manual `cutoff`; the fixed table for absolute grading; the class's current relative cutoff (needs `MIN_PEERS`, otherwise 409 `needs_cutoff`).
- VIT ceilings final marks, so a cutoff of c is met by anything above c-1. The target aimed at is c-1+0.01, which avoids overstating what you need by up to a point.
- For relative grading it assumes the class keeps roughly its present spread, so the cutoff stays near today's. It is an estimate, which is why the response includes cutoff -5/0/+5.
- Two views of what's needed: the average percentage across everything remaining, and per assessment the least you could score there if all the others are full marks.

### How standing is computed
- You are compared only with students who entered **all the same assessments** you have. Everyone's total on those assessments is rescaled to /100 of the weight they cover, then the relative grading rules (mean, SD, A-E cutoffs, special S rule) run on that scaled population.
- Nothing is shown unless at least `MIN_PEERS` (default 10) students are in the comparison. Per-assessment class stats follow the same threshold, and you only see them for assessments you entered yourself.
- Responses contain summary numbers only: no min/max, no ids, no individual marks.
- Confidence label by comparison size: under 25 low, 25-49 moderate, 50+ good. It does not correct for self-selection bias.

Known limitation: the special-S cutoff is the Kth-highest scaled score, so it is an actual peer's (scaled) score; and anyone who can watch the statistics change as one named person submits could infer that person's mark. The threshold reduces but does not remove this.

Privacy: `DataStore` has no method that returns other users' marks. Aggregate statistics will be added as
a separate, counts-and-summaries-only method with a minimum-submissions threshold.
