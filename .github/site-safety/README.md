# VetWel site protection

Reference: c0219320ab9f484a31ad51efac758f43072906a7 — 397 clinics, 23 cities, known-good production snapshot.
Backup branch: backup-stable-2026-12-16-397-clinics.

- Make all changes on site-safety-preview (or a new preview branch) first. Validate before releasing.
- Clinic source is clinic-data-live-20260921.js. Keep its JSON array format and never replace it with a subset. Append new clinics; preserve all other records.
- The validator checks every clinic from the baseline and all valid later versions; names, cities, districts, non-empty contact fields and duplicate identities are protected.
- Every existing public HTML/JS/CSS/image/PDF/QR path in the baseline and the previous revision must still exist and not be severely truncated.
- Intentionally changing a protected identity or deleting a public path requires explicit owner approval and a reviewed modification to the protection rules, not disabling the checker.
- Cloudflare public deployment must pass the validator before it is allowed to publish. Run node .github/site-safety/validate.mjs locally with complete git history.
- After passing the preview, verify production in a browser (home, product pages, clinic total and search). If an issue appears, stop the release and restore the last known-good version, retaining any newer valid clinic records.
- This is a source integrity guard; it is not a guarantee against provider outages, arbitrary malicious edits, or every possible design regression.
