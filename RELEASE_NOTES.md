# CAP Readiness Hub 1.13.2

## New

- **Sort by menu on the Senior and Cadet dashboards.** Pick what to sort on and flip the direction with the arrow button.
  - Seniors: Name, Rank, Unit, E&T level, Time in grade, Promotion readiness.
  - Cadets: Name, Rank, Achievement, Promotion status, Time in grade, Unit.
  - Equal values fall back to name order.

## Changed

- Both dashboards now sort by **last name, then first name** by default. The Senior dashboard had no sort and showed members in CAPWATCH record order, which looked random. The Cadet dashboard sorted by last name only, so cadets sharing a last name could appear in either order.

## Fixed

- **The Sync time in the header is now in your own time zone.** eServices stamps each CAPWATCH download in US Central time with no time zone, and the Hub was reading that as your computer's time, so for example a 7:40 PM Eastern sync showed as 6:40 PM. The "Last synced" line in the CAPWATCH panel was already correct.

---

# CAP Readiness Hub 1.13.1

## Fixed

- The Senior Dashboard no longer shows Commander, Chaplain and Character Development Instructor duties in red. The red looked like an alert but had no meaning or explanation. Those duties now look like every other duty. The warning triangle for a duty without its specialty track is unchanged.

---

# CAP Readiness Hub 1.13.0

This release works through the open requests from the original Readiness Hub project: safety currency, attendance, commander terms, unit location and a specialty track view, plus two bug fixes and a change to the Skills Evaluator stars.

After updating, **sync CAPWATCH again** (or re-import your ZIP). Unit location reads a CAPWATCH table that earlier versions ignored.

## New

- **Safety briefing currency.** A Safety badge on senior and cadet cards, lists and profiles: green when briefed this month, amber when not yet this month, red when there is no briefing in 90+ days. Both dashboards also show the share of members briefed this month.
- **Commander term limits.** A command term is 3 years from the date assigned. Operations shows each commander's term end, how many are past term or end within 6 months, and a list of changeovers in the next 12 months. A commander's duty assignment in their profile shows when the term ends.
- **Attendance log.** Senior and cadet profiles show 90-day and 12-month attendance rates, meetings attended, how many were missed in a row, and the meeting log. Excused absences don't count against the rate.
- **Unit location.** Unit Overview shows the unit's city, the group above it, that group's ES officer, and the units within 40 miles by distance.
- **Specialty track view.** Click any specialty track to see the rating ladder (Technician, Senior, Master), the next rating, and whether eServices shows each rating's Professional Development task as complete, pending or not complete. CAPWATCH does not include the track-specific requirements for each rating (courses and time in grade), so those are not listed.

## Changed

- **Skills Evaluator stars are swapped:** a **silver** star means appointed, a **gold** star means eligible but not appointed.

## Fixed

- The Recruiting and Retention and Information Technology track warning ("Enrolled (NONE) but no Duty Position assigned") no longer appears for members who hold the duty. "Director of Recruiting" and "Web Security Administrator" now map to their tracks too.
- The Orientation Flights report no longer counts cadets 18 and over who never flew as missing. They are grayed out, listed last, and shown as "Aged Out (18+)".

## Notes

- Qualification dates come from CAPWATCH. When eServices shows an older date that CAPWATCH doesn't export, the Hub can differ from eServices.
- The Hub only reads CAPWATCH. It never changes eServices.

---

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
