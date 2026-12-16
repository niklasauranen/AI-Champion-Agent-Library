## Document checks
H-01 eq=AHU-01 doc=operating-manual | ix_line="AHU-01,operating-manual,SYN-DOC-101,final" ix_status=final | status_final=Y | status=complete | closeout=complete
H-02 eq=AHU-01 doc=maintenance-plan | ix_line="AHU-01,maintenance-plan,SYN-DOC-102,reviewed" ix_status=reviewed | status_final=N | status=incomplete | closeout=in_progress
H-03 eq=PMP-02 doc=warranty-certificate | ix_line=NONE ix_status=NONE | status_final=- | status=missing | closeout=not_started
H-04 eq=FAN-03 doc=as-built-drawing | ix_line=NONE ix_status=NONE | status_final=- | status=missing | closeout=not_started
H-05 eq=PMP-02 doc=operating-manual | ix_line="PMP-02,operating-manual,SYN-DOC-302,final" ix_status=final | status_final=Y | status=complete | closeout=complete
H-06 eq=AHU-01 doc=commissioning-report | ix_line=NONE ix_status=NONE | status_final=- | status=missing | closeout=not_started

## Document rows
req_id | asset_tag | asset_name | system | location | doc_type | skill_type | index_line | status | closeout | review | note
H-01 | AHU-01 | Air handling unit 1 | ilmanvaihto | Plant room 1 | operating-manual | manual | AHU-01,operating-manual,SYN-DOC-101,final | complete | complete | NO | -
H-02 | AHU-01 | Air handling unit 1 | ilmanvaihto | Plant room 1 | maintenance-plan | manual | AHU-01,maintenance-plan,SYN-DOC-102,reviewed | incomplete | in_progress | YES | status reviewed not final
H-03 | PMP-02 | Heating pump 2 | lämmitys | Plant room 1 | warranty-certificate | warranty | NONE | missing | not_started | YES | not in delivered index
H-04 | FAN-03 | Exhaust fan 3 | ilmanvaihto | Roof | as-built-drawing | drawing | NONE | missing | not_started | YES | not in delivered index
H-05 | PMP-02 | Heating pump 2 | lämmitys | Plant room 1 | operating-manual | manual | PMP-02,operating-manual,SYN-DOC-302,final | complete | complete | NO | superseded line skipped
H-06 | AHU-01 | Air handling unit 1 | ilmanvaihto | Plant room 1 | commissioning-report | commissioning | NONE | missing | not_started | YES | not in delivered index

## Open items for the handover engineer
H-02, incomplete, status reviewed not final
H-03, missing, not in delivered index
H-04, missing, not in delivered index
H-06, missing, not in delivered index

Draft for handover engineer review. Statuses come only from the supplied checklist and index; document content was not checked.
