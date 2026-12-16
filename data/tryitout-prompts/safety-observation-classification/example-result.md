## Observation checks
S-01 text="Worker on scaffold without harness at grid C" | hits=harness | first_line="harness,fall-protection,high" cat=fall-protection sev=high | multi=N | high=Y | status=matched
S-02 text="Extension cord frayed near wet area" | hits=cord,wet | first_line="cord,electrical,high" cat=electrical sev=high | multi=Y | high=N | status=multi-match
S-03 text="Debris blocking stair exit" | hits=debris | first_line="debris,housekeeping,low" cat=housekeeping sev=low | multi=N | high=N | status=matched
S-04 text="Forklift reversing without spotter" | hits=NONE | first_line=NONE cat=UNCLASSIFIED sev=NONE | multi=N | high=N | status=no-match
S-05 text="Visitor entered without hard hat" | hits=hard hat | first_line="hard hat,ppe,medium" cat=ppe sev=medium | multi=N | high=N | status=matched
S-06 text="Excavation edge unprotected and no barrier" | hits=excavation | first_line="excavation,excavation,high" cat=excavation sev=high | multi=N | high=Y | status=matched

## Observation rows
obs_id | location | category | severity_hint | matched_keyword | status | review | note
S-01 | Level 3 scaffold | fall-protection | high | harness | matched | YES | -
S-02 | Level 1 plant room | electrical | high | cord | multi-match | YES | also matches wet (housekeeping)
S-03 | Level 2 stair | housekeeping | low | debris | matched | NO | -
S-04 | Yard | UNCLASSIFIED | NONE | NONE | no-match | YES | -
S-05 | Gate | ppe | medium | hard hat | matched | NO | -
S-06 | North trench | excavation | high | excavation | matched | YES | -

## Open items for the safety officer
S-01, matched, high, severity hint high
S-02, multi-match, high, also matches another keyword
S-04, no-match, NONE, no keyword in table
S-06, matched, high, severity hint high

Draft for safety officer review. Categories and severity hints come only from the supplied placeholder table; no safety assessment was made.
