## Context
Reader heading IDs and preview text matching can disagree with the editor.
## Decisions
Assign IDs to real sections first, then retain unique board anchors. Resolve rendered targets before removing the preview title and stripping IDs.
## Risks
Keep title and link sanitization, preview size limits and existing board source editing.
