# Design
## Context
The archive step can fail independently after issue creation. The filesystem watcher also sees our own writes.
## Decisions
Store the source entry path and revision with the issue so retries can reuse it after restart. Compare recent writes with disk revisions and refresh on uncertainty. Use exact paths for drafts. Resolve missing note titles through the index and filter Journal paths before backlink resolution. Navigate out of Archived before focusing.
## Risks
Keep ordinary issue creation unchanged. Avoid transferring full note bodies or bypassing stale-write checks.
