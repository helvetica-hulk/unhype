# Privacy data map (DPDP Act 2023)

| Data | Why | Where | Kept for | Who can see it |
|---|---|---|---|---|
| Google account email / id | Sign-in | Supabase Auth | Until account deletion | User, service role |
| Display name | Shown on badges | `profiles` | Until deletion | User (public if they share) |
| Check-in location + time | Prove the visit | `visits` | Until deletion | User, service role |
| Receipt / UPI screenshot image | Read merchant + time + items | **Phone only**; never stored raw on server | Deleted after verification | Nobody |
| Extracted receipt fields (merchant, time, items) | Match venue, attach dish verdicts | `visits.proof_fields` | Until deletion | User, service role |
| Receipt fingerprint | Block reuse | `visits.proof_fingerprint` | Until deletion | Service role |
| Verdicts and notes | The product | `verdicts` (only aggregates are public) | Until deletion | User; public sees aggregates |
| Analytics events | Improve the product | PostHog | 12 months | Team |

Rules
- Ask consent on first launch in plain language (English, Telugu, Hindi). Location permission only when checking in.
- Strip phone numbers and card digits from extracted receipt text before upload.
- Account deletion deletes profile, visits and verdicts (cascades) and is available in-app.
- Publish a grievance officer contact in the app and on the website.
- All drafts to be reviewed by a lawyer before public launch.
