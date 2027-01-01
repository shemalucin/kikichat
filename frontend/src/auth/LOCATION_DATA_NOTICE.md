# KikiChat location data attribution

The signup country and first-level administrative-area reference data in `location-data.ts`
is derived from the public **Countries States Cities Database** maintained at:

- Source: https://github.com/dr5hn/countries-states-cities-database
- Country records: `json/countries.json`
- Country + state/region records: `json/countries+states.json`
- Source snapshot date: **30 December 2026**
- Data license: **Open Database License (ODbL) 1.0**
- License text: https://opendatacommons.org/licenses/odbl/1-0/

This snapshot contains 250 countries and territories and 5,359 first-level administrative-area entries
(states, provinces, regions, municipalities and comparable divisions). The upstream data is
community-maintained and may contain omissions or naming differences for individual jurisdictions.
KikiChat displays only subdivision names included in the selected snapshot. Where the snapshot
contains no subdivision list, the picker clearly says so; a person may enter the official local
name themselves. KikiChat does not generate or invent subdivision names.

A full copy of the ODbL 1.0 license is included in `ODbL-1.0.txt`. Please retain this attribution
and comply with the ODbL 1.0 requirements when redistributing the database or a derivative database.
