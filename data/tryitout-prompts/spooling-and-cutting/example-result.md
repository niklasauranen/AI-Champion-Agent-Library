# Spooling and cutting (draft)

## Segment checks
P-01 spool=SP-A grp=22|copper len=1850 stock=5000 len_le_stock=Y rem=none => cut-list
P-02 spool=SP-A grp=22|copper len=720 stock=5000 len_le_stock=Y rem=none => cut-list
P-03 spool=SP-A grp=28|copper len=2400 stock=5000 len_le_stock=Y rem=none => cut-list
P-04 spool=SP-B grp=28|copper len=6200 stock=5000 len_le_stock=N rem=none => to compute (tool)
P-05 spool=SP-B grp=22|copper len=950 stock=5000 len_le_stock=Y rem=300 => cut-list
P-06 spool=SP-C grp=50|steel len=3100 stock=6000 len_le_stock=Y rem=none => cut-list

## Cut list
| seg_id | spool_id | dn | material | length_mm | stock_mm | remainder_mm | cut_status |
|---|---|---|---|---|---|---|---|
| P-01 | SP-A | 22 | copper | 1850 | 5000 | - | cut-list |
| P-02 | SP-A | 22 | copper | 720 | 5000 | - | cut-list |
| P-03 | SP-A | 28 | copper | 2400 | 5000 | - | cut-list |
| P-04 | SP-B | 28 | copper | 6200 | 5000 | - | to compute (tool) |
| P-05 | SP-B | 22 | copper | 950 | 5000 | 300 | cut-list |
| P-06 | SP-C | 50 | steel | 3100 | 6000 | - | cut-list |

## Spool groups
| spool_id | segments |
|---|---|
| SP-A | P-01, P-02, P-03 |
| SP-B | P-04, P-05 |
| SP-C | P-06 |

## Cut groups
| dn | material | segments | lengths_mm | stock_pieces |
|---|---|---|---|---|
| 22 | copper | P-01, P-02, P-05 | 1850, 720, 950 | to compute (tool) |
| 28 | copper | P-03, P-04 | 2400, 6200 | to compute (tool) |
| 50 | steel | P-06 | 3100 | to compute (tool) |

## Open items for the engineer
- P-04: length exceeds stock; needs joint or longer stock; to compute (tool)
- Stock pieces and cut nesting per group: to compute (tool); use a cut-optimiser or the fabricator's software
- P-05: remainder 300 copied, not used

Draft for fabricator review. Grouping and lengths are copied from the supplied synthetic segment list; cutting quantities and nesting are left to the tool.
