# Moves that break nothing

A page move breaks its **path users**: the files that open, pack, serve or name its path. `scripts/move_docs.py` fixes the links and the full repo paths, and lists the lines that still name a moved file by its bare name or a partial path. It cannot see the path users below. Find them before the first move.

- **Tests that open a doc, or that scan the docs and assert they found something.** A split can take away the one example a scan counts on. Make the scan read the real page rather than keep a copy for it.
- **Build and release scripts that pack docs** (a kit or release pack). They fail only when someone packs, so build a pack after the move. Change the script, the list of contents the pack documents, and the pack's own README in the same commit. Keep the pack's inner paths equal to the repo's, so the links inside the pack resolve.
- **Servers that serve docs by path** (a `/docs/` route, a docs site). Move no served file.
- **Tests and tools that pick pages by folder** (for example to skip "records"). Make them pick by kind: a dated path is a record. A folder list goes stale at the next move.
- **Agent files and agent memory** (`CLAUDE.md`, `AGENTS.md`, memory files) that name a page. They do not fail; they mislead. Update them in the same change.
- **Section names quoted as pointers** (`section 5, "Standard 1.4"`). A heading is a pointer too: rename it together with every quote of it, records included, the same as a path.
- **Markdown text that names a root file** (no `/` in its path). The script fixes the links to that file, but not its name in the text, because `git show <tag>:FILE` must keep the old name. It lists such a line only when the file gets a new base name. Fix the other mentions by hand.
