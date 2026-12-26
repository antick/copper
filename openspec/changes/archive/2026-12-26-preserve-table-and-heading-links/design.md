## Context
Table cells lack line ranges. Reference definitions can appear below their headings.
## Decisions
Process source rows one cell at a time, keeping escaped separators and whitespace. Collect definitions once per document lookup for headings that may reference them.
## Risks
Test adjacent unmatched backticks, escaped pipes, duplicate labels and missing definitions.
