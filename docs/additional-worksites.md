# Additional workplace geofences

**Current policy:** headquarters is the only active attendance zone. The five additional locations were deactivated by migration `0075_headquarters_only_attendance.sql`; their rows and all operational records are retained. Headquarters coordinates and its current 250m radius are preserved. Off-site work uses the existing approved remote-work request flow and does not consume vacation balance. The historic addition script below is not the current policy.

Five workplace centers, checked against the named Google Maps place pages, are configured with a 500m radius. These are office locations, not city centroids. The Ministry of Transport point matches the exact link supplied by the user.

| Workplace | Latitude | Longitude | Map source |
| --- | --- | --- | --- |
| جهاز مدينة 15 مايو | 29.8258876 | 31.3645385 | [Google Maps](https://www.google.com/maps?cid=3159827497847469582) |
| جهاز مدينة العبور الجديدة — المقر الدائم | 30.2705377 | 31.4923342 | [Google Maps](https://www.google.com/maps?cid=11140249494216367135) |
| جهاز مدينة الصالحية الجديدة | 30.6279655 | 31.9506884 | [Google Maps](https://www.google.com/maps?cid=5696786620722038387) |
| جهاز مدينة السويس الجديدة | 29.911233 | 32.4521734 | [Google Maps](https://www.google.com/maps?cid=1976395298692316898) |
| وزارة النقل — العاصمة الإدارية الجديدة | 30.0098436 | 31.7520907 | [Google Maps](https://www.google.com/maps?cid=9769339904507094518) |

The New Obour location uses the permanent administrative headquarters; the alternate listing is nearby. Additional address checks: [15 May authority directory](https://yellowpages.com.eg/ar/profile/جهاز-مدينة-15-مايو/228111), [New Obour headquarters opening](https://almawq3.com/افتتاح-المقر-الجديد-لجهاز-مدينة-العبو/), and [transport building address](https://www.nat.gov.eg/ContactUs.aspx). Google Maps place coordinates take priority over older third-party directory coordinates.

`scripts/add-approved-worksites.mjs` backs up zone rows locally, inserts only missing offices in one statement, verifies all five active zones, and confirms all prior zone payloads remain unchanged. It never updates the headquarters radius or employee records. Migration `0074_additional_approved_worksites.sql` carries the same additions for repeatable setup and does nothing when the same IDs/names already exist.


## Workplace cards and attendance location

The settings page displays active sites as stacked cards, each with its own lazy-loaded map, names, coordinates and radius. Add/edit dialogs use independent drafts; cancellation does not update the site. Deactivation keeps the stored zone and retains the primary/last-active-site protections.

Attendance location is derived from valid saved check-in coordinates against the active site radii. When radii overlap, the closest containing site wins. Outside distances refer to the nearest registered site, rather than always headquarters. Missing coordinates never infer a site from a legacy distance or attendance status. A later location verification is explicitly labeled and does not replace check-in evidence.

The location column, map telemetry, attendance CSV, report Excel and employee Word location fields retain the existing full-access restriction. This display change does not rewrite attendance records, approval decisions, payroll hours, site coordinates or radius settings. No database migration is required for the cards or derived column.
