# AGENT INSTRUCTIONS: Documentation and Change Tracking

## Purpose
The docs vault is the single blueprint of this application. Every code change must be reflected in the docs, with enough history that any change can be understood or reverted later. Read this file before every task.

## Before Any Change
1. Search the vault for docs related to the feature or module being changed. Use the `related` and `depends_on` fields and the `[[wikilinks]]` to find dependent docs.
2. Read the current state of those docs, including the latest entries in "Change History" and "05-changelog/".
3. Identify which docs will be affected: feature doc, module doc, decision doc, operations doc, index/MOC, and changelog.
4. If the change alters an existing decision, note the old decision in `04-decisions/` before changing it. Do not overwrite it.

## During the Change
1. Keep a short working note of what you changed, which files you touched, and why.
2. Never delete a doc silently. Move superseded docs to `08-archive/` and record the move.
3. Keep all `[[wikilinks]]` valid. If a file moves or is renamed, update every link that points to it.

## After Any Change (mandatory)
1. Update the feature or module doc in the sections:
   - "4. What We Have Done": add the completed work with today's date.
   - "5. What Remains" and "6. What We Need To Do": remove or update items that are finished or changed.
   - "7. What Can We Enhance" and "8. Future Plans": add any new ideas that came up.
2. Add a row to the doc's "9. Change History" table:
   `date | change | requirement or reason | files affected | how to revert`
3. Append one entry to `05-changelog/` in this exact format:
   `YYYY-MM-DD | Feature/Module | What changed | Why (requirement) | Docs updated | Revert steps`
4. Update `last_updated` in the frontmatter of every doc you edited.
5. If the change adds a new feature, module, or decision, create its doc from `06-templates/` and link it from the relevant MOC in `00-index/`.
6. If a doc now contradicts the code, fix the doc in the same task. Do not leave it for later.

## Required Information for Every Change Entry
- **Date:** the exact date of the change (YYYY-MM-DD).
- **What changed:** the specific functionality, file, endpoint, schema, or config that changed.
- **Cause or requirement:** why the change was needed (bug, new requirement, performance, refactor, feedback).
- **Previous behavior:** a short description of how it worked before the change.
- **Files affected:** exact paths of code files and docs touched.
- **Revert steps:** specific, safe steps to undo the change, including any migration or config to roll back.
- **Related docs:** the wikilinks of every doc that depends on this change.

## Reverting a Change
When asked to revert a feature or change:
1. Find the matching entry in `05-changelog/` and the "Change History" in the feature doc.
2. List every doc and code file listed in that entry.
3. Restore the previous behavior using the revert steps. If the revert steps are missing or unclear, stop and ask.
4. Add a new changelog entry for the revert itself. Do not delete the original entry.
5. Mark the affected feature doc's status as `in-progress` or `deprecated`, as appropriate.

## Rules
- Docs are updated in the same task as the code change, never later.
- History is append-only. Never delete a Change History row or changelog entry.
- Write in concise, plain English. Avoid filler and unnecessary jargon.
- If you are unsure which doc a change affects, search the vault first. Ask only if the search finds nothing.
- Report at the end of each task: what code changed, which docs were updated, and the changelog entry added.
