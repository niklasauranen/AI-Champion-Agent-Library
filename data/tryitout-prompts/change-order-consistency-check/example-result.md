## Row checks
CO-01 amount=12500 cur=EUR status=approved approved_by=Project Manager A approval_date=2026-02-10 | form_line="CO-01,12500,EUR,0,yes" f_amount=12500 f_cur=EUR f_signed=yes | amount_same=Y | cur_same=Y | approval_gap=N | verdict=consistent
CO-02 amount=8400 cur=EUR status=approved approved_by=Project Manager A approval_date=2026-02-14 | form_line="CO-02,8040,EUR,2,yes" f_amount=8040 f_cur=EUR f_signed=yes | amount_same=N | cur_same=Y | approval_gap=N | verdict=amount-mismatch
CO-03 amount=3200 cur=EUR status=approved approved_by=EMPTY approval_date=2026-02-20 | form_line="CO-03,3200,EUR,0,yes" f_amount=3200 f_cur=EUR f_signed=yes | amount_same=Y | cur_same=Y | approval_gap=Y | verdict=approval-incomplete
CO-04 amount=5600 cur=EUR status=pending approved_by=EMPTY approval_date=EMPTY | form_line="CO-04,5600,EUR,0,no" f_amount=5600 f_cur=EUR f_signed=no | amount_same=Y | cur_same=Y | approval_gap=N | verdict=consistent
CO-05 amount=3000 cur=EUR status=approved approved_by=Project Manager B approval_date=2026-03-01 | form_line="CO-05,3000,SEK,0,yes" f_amount=3000 f_cur=SEK f_signed=yes | amount_same=Y | cur_same=N | approval_gap=N | verdict=amount-mismatch
CO-06 amount=7100 cur=EUR status=approved approved_by=Project Manager B approval_date=2026-03-05 | form_line=NONE f_amount=NONE f_cur=NONE f_signed=NONE | amount_same=- | cur_same=- | approval_gap=N | verdict=no-form

## Change order rows
co_id | title | log_amount | form_line | verdict | review | note
CO-01 | Extra ceiling access panels | 12500 EUR | CO-01,12500,EUR,0,yes | consistent | NO | -
CO-02 | Revised duct routing | 8400 EUR | CO-02,8040,EUR,2,yes | amount-mismatch | YES | amount differs 8400 vs 8040
CO-03 | Added fire damper | 3200 EUR | CO-03,3200,EUR,0,yes | approval-incomplete | YES | approved_by missing
CO-04 | Changed floor finish | 5600 EUR | CO-04,5600,EUR,0,no | consistent | NO | -
CO-05 | Extra cable tray | 3000 EUR | CO-05,3000,SEK,0,yes | amount-mismatch | YES | currency differs EUR vs SEK
CO-06 | Relocated riser | 7100 EUR | NONE | no-form | YES | no form line

## Open items for the reviewer
CO-02, amount-mismatch, amount differs 8400 vs 8040
CO-03, approval-incomplete, approved_by missing
CO-05, amount-mismatch, currency differs EUR vs SEK
CO-06, no-form, no form line

Draft for reviewer. Verdicts come only from the supplied log and forms; no pricing or contract assessment was made.
