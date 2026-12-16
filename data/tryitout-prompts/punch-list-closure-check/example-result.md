## Item checks
P-01 status=closed resp=Painter Oy due=2026-04-25 as_of=2026-05-01 closed_date=2026-04-20 verified_by=Inspector A | resp_empty=N | closure_missing=N | due_before_asof=- | verdict=closed-ok
P-02 status=closed resp=Floor Oy due=2026-04-28 as_of=2026-05-01 closed_date=2026-04-22 verified_by=EMPTY | resp_empty=N | closure_missing=Y | due_before_asof=- | verdict=closed-unverified
P-03 status=open resp=Carpenter Oy due=2026-04-10 as_of=2026-05-01 closed_date=EMPTY verified_by=EMPTY | resp_empty=N | closure_missing=- | due_before_asof=Y | verdict=overdue
P-04 status=open resp=Roof Oy due=2026-05-20 as_of=2026-05-01 closed_date=EMPTY verified_by=EMPTY | resp_empty=N | closure_missing=- | due_before_asof=N | verdict=open-ok
P-05 status=open resp=EMPTY due=2026-05-15 as_of=2026-05-01 closed_date=EMPTY verified_by=EMPTY | resp_empty=Y | closure_missing=- | due_before_asof=N | verdict=no-responsible
P-06 status=closed resp=Electric Oy due=2026-04-30 as_of=2026-05-01 closed_date=EMPTY verified_by=Inspector B | resp_empty=N | closure_missing=Y | due_before_asof=- | verdict=closed-unverified

## Punch item rows
item_id | location | responsible | due | status | verdict | review | note
P-01 | Level 1 corridor | Painter Oy | 2026-04-25 | closed | closed-ok | NO | -
P-02 | Level 1 lobby | Floor Oy | 2026-04-28 | closed | closed-unverified | YES | verified_by missing
P-03 | Level 2 office | Carpenter Oy | 2026-04-10 | open | overdue | YES | due 2026-04-10 before as_of 2026-05-01
P-04 | Level 2 roof | Roof Oy | 2026-05-20 | open | open-ok | NO | -
P-05 | Level 3 hall | - | 2026-05-15 | open | no-responsible | YES | responsible missing
P-06 | Level 3 stair | Electric Oy | 2026-04-30 | closed | closed-unverified | YES | closed_date missing

## Open items for the engineer
P-02, closed-unverified, verified_by missing
P-03, overdue, due 2026-04-10 before as_of 2026-05-01
P-05, no-responsible, responsible missing
P-06, closed-unverified, closed_date missing

Draft for engineer review. Verdicts come only from the supplied punch list and as_of date using placeholder closure rules.
