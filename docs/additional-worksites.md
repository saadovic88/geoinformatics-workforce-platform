# Additional workplace geofences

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
