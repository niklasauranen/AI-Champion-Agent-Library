## QC record check
| record_id | hold_point | status | sign_off_present | result_present | defect_complete | ncr_status | ncr_response_present | verdict |
|---|---|---|---|---|---|---|---|---|
| Q-01 | Y | passed | Y | Y | - | - | - | record-ok |
| Q-02 | N | pending | N | N | - | - | - | still-open |
| Q-03 | N | passed | N | N | - | - | - | result-missing |
| Q-04 | Y | passed | N | Y | - | - | - | hold-point-unsigned |
| Q-05 | N | failed | N | Y | N | - | - | defect-incomplete |
| Q-06 | Y | failed | N | Y | Y | accepted | N | ncr-no-response |
| Q-07 | N | failed | N | Y | Y | in_remediation | Y | record-ok |

## Records needing attention
Q-02: still-open
Q-03: result-missing
Q-04: hold-point-unsigned
Q-05: defect-incomplete
Q-06: ncr-no-response

Draft for engineer review. Synthetic input; only the presence of fields was checked, no work was approved, rejected or closed.
