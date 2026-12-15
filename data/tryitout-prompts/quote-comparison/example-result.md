# Quote comparison (draft)

## Quote basis
| quote | supplier | currency | vat | delivery_terms | lead_time_days | basis_vs_first | rankable |
|---|---|---|---|---|---|---|---|
| A | SynSupplier A | EUR | excluded | DAP site | 14 | first | Y |
| B | SynSupplier B | EUR | excluded | DAP site | 10 | same | Y |
| C | SynSupplier C | SEK | included 25.5 percent | EXW | 7 | differs: currency, vat, delivery_terms | N |

## Line checks
R-01 A: quoted=Y unit=m/m unit_same=Y qty=120/120 qty_same=Y code=22/22 code_same=Y rankable=Y => OK
R-01 B: quoted=Y unit=m/m unit_same=Y qty=120/120 qty_same=Y code=22/22 code_same=Y rankable=Y => OK
R-01 C: quoted=Y unit=m/m unit_same=Y qty=120/120 qty_same=Y code=22/22 code_same=Y rankable=N => BASIS-DIFF
R-01 ok_letters=A,B prices A=9.80 B=9.45 lowest=B
R-02 A: quoted=Y unit=pcs/pcs unit_same=Y qty=8/8 qty_same=Y code=DN22/DN22 code_same=Y rankable=Y => OK
R-02 B: quoted=Y unit=pcs/pcs unit_same=Y qty=8/8 qty_same=Y code=DN22/DN22 code_same=Y rankable=Y => OK
R-02 C: quoted=Y unit=pcs/pcs unit_same=Y qty=8/8 qty_same=Y code=DN22/DN22 code_same=Y rankable=N => BASIS-DIFF
R-02 ok_letters=A,B prices A=18.50 B=19.20 lowest=A
R-03 A: quoted=Y unit=m/m unit_same=Y qty=120/120 qty_same=Y code=22/22 code_same=Y rankable=Y => OK
R-03 B: quoted=N => NOT-QUOTED
R-03 C: quoted=Y unit=m/m unit_same=Y qty=120/120 qty_same=Y code=22/22 code_same=Y rankable=N => BASIS-DIFF
R-03 ok_letters=A lowest=n/a
R-04 A: quoted=Y unit=pcs/pcs unit_same=Y qty=2/2 qty_same=Y code=25-60/25-60 code_same=Y rankable=Y => OK
R-04 B: quoted=Y unit=pcs/pcs unit_same=Y qty=2/2 qty_same=Y code=25-60/25-60 code_same=Y rankable=Y => OK
R-04 C: quoted=Y unit=pcs/pcs unit_same=Y qty=2/2 qty_same=Y code=25-60/25-80 code_same=N rankable=N => ITEM-SUBSTITUTE, BASIS-DIFF
R-04 ok_letters=A,B prices A=289.00 B=301.00 lowest=A
R-05 A: quoted=Y unit=pcs/pcs unit_same=Y qty=100/100 qty_same=Y code=22/22 code_same=Y rankable=Y => OK
R-05 B: quoted=Y unit=pcs/pack10 unit_same=N qty=100/10 qty_same=N code=22/22 code_same=Y rankable=Y => UNIT-DIFF
R-05 C: quoted=Y unit=pcs/100pcs unit_same=N qty=100/1 qty_same=N code=22/22 code_same=Y rankable=N => UNIT-DIFF, BASIS-DIFF
R-05 ok_letters=A lowest=n/a

## Per-line comparison
| rfq_line | description | qty | unit | A_price | A_flag | B_price | B_flag | C_price | C_flag | lowest_comparable |
|---|---|---|---|---|---|---|---|---|---|---|
| R-01 | Copper pipe 22 mm | 120 | m | 9.80 | OK | 9.45 | OK | 108.00 | BASIS-DIFF | B |
| R-02 | Ball valve DN22 brass | 8 | pcs | 18.50 | OK | 19.20 | OK | 205.00 | BASIS-DIFF | A |
| R-03 | Mineral wool pipe insulation 22 mm | 120 | m | 3.10 | OK | - | NOT-QUOTED | 34.00 | BASIS-DIFF | n/a |
| R-04 | Circulation pump 25-60 | 2 | pcs | 289.00 | OK | 301.00 | OK | 3350.00 | ITEM-SUBSTITUTE, BASIS-DIFF | A |
| R-05 | Pipe clamp 22 | 100 | pcs | 0.85 | OK | 8.20 | UNIT-DIFF | 82.00 | UNIT-DIFF, BASIS-DIFF | n/a |

## Criteria and scores
| criterion | weight | A | B | C |
|---|---|---|---|---|
| price | 50 | to compute (tool) | to compute (tool) | to compute (tool) |
| delivery_time | 20 | to compute (tool) | to compute (tool) | to compute (tool) |
| technical_compliance | 20 | to compute (tool) | to compute (tool) | to compute (tool) |
| references | 10 | 8 | 3 | 4 |
| total | - | to compute (tool) | to compute (tool) | to compute (tool) |

## Scope gaps
gap: R-03 B NOT-QUOTED | quote B has no offer for the pipe insulation
gap: R-04 C ITEM-SUBSTITUTE, BASIS-DIFF | offered pump code differs from RFQ
gap: R-05 B UNIT-DIFF | offered in packs of 10, not per piece
gap: R-05 C UNIT-DIFF, BASIS-DIFF | priced per 100 pieces, not per piece
basis: C differs: currency, vat, delivery_terms | non-comparable

## Draft recommendation (for engineer review)
DRAFT recommendation for engineer review. This is not a decision.
Eligible quotes (rankable=Y): A, B
Excluded as non-comparable (BASIS-DIFF): C
Leader among eligible quotes: pending tool totals
Open scope gaps to resolve before any selection:
gap: R-03 B NOT-QUOTED | quote B has no offer for the pipe insulation
gap: R-05 B UNIT-DIFF | offered in packs of 10, not per piece

## Notes for the engineer
Scores for price, delivery_time and technical_compliance, the totals and the ranking come from the tool (weights applied, scale 0-10); other scores are the engineer's. Prices and weights above are copied from the input. Conversions are not computed here: recompute per quote after normalising basis, units and items (script or engineer).

Draft for engineer review. Prices, weights and the engineer's scores are copied from the supplied synthetic input; scores and totals are the tool's; no conversion or supplier decision was made.
