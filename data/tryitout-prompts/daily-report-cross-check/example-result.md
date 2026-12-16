## Line checks
D-01 date=2026-03-02 trade=formwork rep_workers=8 rep_hours=64 delay_hours=0 reason=EMPTY | ts_line="2026-03-02,formwork,8,64" ts_workers=8 ts_hours=64 | workers_same=Y | hours_same=Y | delay_open=N | verdict=consistent
D-02 date=2026-03-02 trade=electrical rep_workers=4 rep_hours=32 delay_hours=0 reason=EMPTY | ts_line="2026-03-02,electrical,4,32" ts_workers=4 ts_hours=32 | workers_same=Y | hours_same=Y | delay_open=N | verdict=consistent
D-03 date=2026-03-02 trade=plumbing rep_workers=5 rep_hours=40 delay_hours=0 reason=EMPTY | ts_line="2026-03-02,plumbing,6,40" ts_workers=6 ts_hours=40 | workers_same=N | hours_same=Y | delay_open=N | verdict=mismatch
D-04 date=2026-03-02 trade=concrete rep_workers=6 rep_hours=48 delay_hours=0 reason=EMPTY | ts_line="2026-03-02,concrete,6,44" ts_workers=6 ts_hours=44 | workers_same=Y | hours_same=N | delay_open=N | verdict=mismatch
D-05 date=2026-03-02 trade=hvac rep_workers=3 rep_hours=24 delay_hours=4 reason=EMPTY | ts_line="2026-03-02,hvac,3,24" ts_workers=3 ts_hours=24 | workers_same=Y | hours_same=Y | delay_open=Y | verdict=delay-unexplained
D-06 date=2026-03-02 trade=scaffolding rep_workers=2 rep_hours=16 delay_hours=0 reason=EMPTY | ts_line=NONE ts_workers=NONE ts_hours=NONE | workers_same=- | hours_same=- | delay_open=N | verdict=not-in-timesheet

## Report line rows
line_id | date | trade | reported | timesheet_line | verdict | review | note
D-01 | 2026-03-02 | formwork | 8 workers, 64 h | 2026-03-02,formwork,8,64 | consistent | NO | -
D-02 | 2026-03-02 | electrical | 4 workers, 32 h | 2026-03-02,electrical,4,32 | consistent | NO | -
D-03 | 2026-03-02 | plumbing | 5 workers, 40 h | 2026-03-02,plumbing,6,40 | mismatch | YES | workers differ 5 vs 6
D-04 | 2026-03-02 | concrete | 6 workers, 48 h | 2026-03-02,concrete,6,44 | mismatch | YES | hours differ 48 vs 44
D-05 | 2026-03-02 | hvac | 3 workers, 24 h | 2026-03-02,hvac,3,24 | delay-unexplained | YES | delay hours given, no reason
D-06 | 2026-03-02 | scaffolding | 2 workers, 16 h | NONE | not-in-timesheet | YES | not in timesheet

## Open items for the site manager
D-03, mismatch, workers differ
D-04, mismatch, hours differ
D-05, delay-unexplained, delay hours given, no reason
D-06, not-in-timesheet, not in timesheet

Draft for site manager review. Verdicts come only from the supplied report lines and timesheet extract.
