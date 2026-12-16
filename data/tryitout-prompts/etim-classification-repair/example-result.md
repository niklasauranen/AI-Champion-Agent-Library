element_id | issue | current | proposed class | confidence | evidence | review
--- | --- | --- | --- | --- | --- | ---
E-101 | missing |  | SYN-EC001 | high | description "Wet rotor circulation pump..." and ifc_type IfcPump | YES
E-102 | missing |  | SYN-EC002 | high | description "Recessed LED downlight..." and ifc_type IfcLamp | YES
E-103 | missing |  | SYN-EC003 | high | description "Floor distribution board..." and ifc_type IfcElectricDistributionBoard | YES
E-104 | wrong | SYN-EC002 | SYN-EC001 | high | description "Circulation pump..." and ifc_type IfcPump | YES
E-105 | wrong | SYN-EC007 | SYN-EC005 | high | description "Four-pipe fan coil unit..." and ifc_type IfcAirTerminal | YES
E-106 | unknown-code | SYN-EC099 | NONE | low | current class SYN-EC099 unknown in excerpt | YES
E-107 | unknown-code | SYN-EC100 | NONE | low | current class SYN-EC100 unknown in excerpt | YES
E-108 | ok | SYN-EC004 | SYN-EC004 | high | description "Air handling unit..." and ifc_type IfcUnitaryEquipment | NO
E-109 | ok | SYN-EC006 | SYN-EC006 | high | description "Floor drain..." and ifc_type IfcSanitaryTerminal | NO
E-110 | ok | SYN-EC008 | SYN-EC008 | high | description "Motorised fire damper..." and ifc_type IfcDamper | NO
E-111 | ambiguous |  | SYN-EC008 | low | description "Actuated unit ... 24 V motor" and ifc_type IfcFlowController, could be damper or something else; alternate SYN-EC004 plausible | YES
E-112 | ambiguous |  | SYN-EC005 | low | description "Ceiling cassette 3.5 kW cooling..." ifc_type IfcUnitaryEquipment, could be fan coil or air handling unit; alternate SYN-EC004 plausible | YES
E-113 | no-match |  | NONE | low | description "Wall-mounted EV charging point..." no excerpt class fits | YES
E-114 | ok | SYN-EC001 | SYN-EC001 | high | description "Inline pump..." and ifc_type IfcPump | NO

## Needs engineer decision
- E-101 missing because it lacks a current classification but fits SYN-EC001 clearly
- E-102 missing because it lacks a current classification but fits SYN-EC002 clearly
- E-103 missing because it lacks a current classification but fits SYN-EC003 clearly
- E-104 wrong because its current class SYN-EC002 is for LED luminaires, not pumps
- E-105 wrong because its current class SYN-EC007 is for cable trays, not fan coil units
- E-106 unknown-code due to unknown class SYN-EC099
- E-107 unknown-code due to unknown class SYN-EC100
- E-111 ambiguous classification between motorised damper SYN-EC008 and air handling unit SYN-EC004
- E-112 ambiguous classification between fan coil unit SYN-EC005 and air handling unit SYN-EC004
- E-113 no-match because no excerpt class fits EV charging point

## Counts
issue counts: ok 4, missing 3, wrong 2, unknown-code 2, ambiguous 2, no-match 1

Draft for engineer review. Classes come only from the supplied synthetic excerpt; no ETIM lookup was made.
