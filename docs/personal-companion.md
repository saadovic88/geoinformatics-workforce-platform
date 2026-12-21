# Personal companion

Each employee gets a full-body cartoon sprite based on their own account photo. The supplied Tohfous sprite sheet is the visual reference. Character styling is illustration only; the application does not infer personality from a face. Messages use concise professional work-related wording.

## Private assets

The authenticated browser downloads `avatars/<current-user-uuid>/companion-v1.png`. The existing avatar storage policies restrict this to the owner and authorized administrators. No generated employee images belong in `public/`, a public manifest, or Git. Account changes revoke the old object URL. An unavailable sheet falls back to that employee's existing photo or initials.

The sheet has three equal rows and columns, with consistent character scale and a transparent background:

| Row | Left | Center | Right |
| --- | --- | --- | --- |
| 1 | Office, idle | Office, wave | Office, celebrate |
| 2 | Casual, idle | Casual, wave | Casual, celebrate |
| 3 | Laptop | Coffee | Phone |

Images were generated with the built-in image generation tool using the employee photo as the identity reference and the supplied Tohfous sheet as the style reference. Prompt template:

> Create one transparent 3×3 sprite sheet of the person in the identity photo, in the full-body friendly 3D chibi illustration style of the separate Tohfous reference. Preserve this person's distinctive visible facial features, hair, beard and glasses if present; do not copy the reference character's identity. Keep the same person and scale in all nine equal cells, centered with complete feet and clear cell margins. Row 1: office idle, wave, celebrate. Row 2: smart casual idle, wave, celebrate. Row 3: laptop, coffee, phone. Genuine alpha transparency. No labels, grid borders or text.

After validating generated files in a private local folder, an administrator can upload them with:

```powershell
node scripts/upload-private-companions.mjs "C:\private-folder\companion-assets"
```

The script uses server credentials from local environment files only. It verifies the private bucket, active employee identity, PNG format, size and downloaded file digest. It never replaces a different existing sprite, changes a profile photo, deletes a file, or modifies attendance. A revised likeness needs a newly generated asset and a coordinated new versioned object name; changing a profile photo does not automatically generate a new cartoon.

## Messages and storage

The companion works inside the application. Actual work notifications use the existing notification/push system; their displayed content remains Arabic and opens the appropriate task or request. They are not marked read merely because the character animates.

Midday check-ins appear between 12:00 and 15:00 Cairo time, at most once per employee/device/day, while the application is visible and attendance is active. Quiet mode, a completed day, full-day approved vacation and the technical administrator suppress them. Check-ins are local prompts, not scheduled closed-app push messages.

Outfit and reminder preferences are isolated per account on that device and available through the settings button. Legacy tone preferences remain stored for compatibility but are not exposed or used for casual wording. Personal thoughts are explicitly device-local, tied to the original date and not sent to management or payroll. Existing checkout notes remain the separate route for HR report notes. Reduced-motion settings disable decorative movement.

## Professional interface

The default panel presents work tasks and notifications. Outfit and daily reminder preferences are behind the header settings button; casual questionnaire controls have been removed. Existing notes remain available under a collapsed notes disclosure, with their original date and storage keys preserved. All reminder copy is work-related. The renderer only displays safe standing, waving and activity frames (0, 1, 3, 4, 6, 7, 8); jumping/celebration frames are retained in the historical private image sheets but never displayed. Decorative movement no longer includes bouncing or rotation.

### Pose selection

Assistant settings include six preview cards: automatic, standing, waving, working, coffee and phone. Cards reuse the signed-in employee's single private sprite download. Manual choices persist per account/device and are not overridden by panel opening or incoming notifications; automatic mode uses standing/waving only. A canonical frame whitelist excludes jumping frames 2 and 5 in both previews and the launcher. Outfit selection explicitly applies to standing and waving; the three activity frames have their own illustrated clothing. Existing legacy settings default to automatic without erasing outfit, reminder or note values.
