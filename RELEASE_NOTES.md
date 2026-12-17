# CAP Readiness Hub 1.12.0

The Hub now covers reporting as well as readiness: a Scorecard, Insights and Operations tabs, drill-downs from the ES cards, training and due-date tracking, and a clearer view of who is an appointed Skills Evaluator.

After updating, **sync CAPWATCH again** (or re-import your ZIP). This release reads several CAPWATCH tables that earlier versions ignored.

## New

- **Scorecard tab.** The monthly scorecard, current period and history. Past months are rebuilt from the dates in CAPWATCH (joins, expirations, awards, qualifications). Cadet Protection and TLC can't be rebuilt, so the Hub saves those each time you open it. It includes:
  - ES tables for every counted position, grouped by team, with GBD and AOBD under Mission Base staff.
  - A cadet table showing, per squadron, the share of new cadets who earned their first achievement within 8 weeks of joining.
  - CSV export.
- **Insights and Operations tabs.** Reports built from CAPWATCH tables the Hub didn't use before: safety briefings, attendance, transfers, commanders, aircraft, vehicles, equipment and property.
- **Training Progress and Upcoming Due Dates** on Unit Overview, covering everything that is coming due.
- **ES drill-downs.** Clicking an ES readiness card or a unit row opens the members behind the number. Team cards in the ES modal are clickable too.
- **Skills Evaluators: appointed vs eligible.** A silver star means the member holds an active "Skills Evaluator" appointment for that qualification. A gold star means they are eligible but not appointed: the qualification is active, they hold an active SET, and they first earned it 1+ year ago. The Unit Overview card, ES roster, badges and qualification detail all show the difference, and the card lists qualifications with no appointed evaluator.

## Changed

- **Unit 000 is excluded everywhere** in the app.
- "First earned" for Skills Evaluator eligibility counts any higher qualification that requires it. A member who held GTL since 2007 is treated as having held GTM3 since then, even when CAPWATCH only has a recent GTM3 record. Training and not-approved records don't count.
- UASMP can now have Skills Evaluators.

## Fixed

- GTM counts, and HQ rows in ES by Unit.
- Wing Staff Insights now shows with or without "include subordinate units", counts members assigned to the wing as an additional duty, and View Details opens the staff list.
- HFZ placeholder rows (no events recorded) no longer inflate "not passed".

## Notes

- Qualification dates come from CAPWATCH. When eServices shows an older date that CAPWATCH doesn't export, the Hub can differ from eServices.
- The Hub only reads CAPWATCH. It never changes eServices.
