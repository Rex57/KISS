# pdf

`pdf <name>` puts a PDF copy of one page into `docs/pdf/<kind>/`. kiss-docs wrote all the content; kami and
diagram-design only render it. The Markdown page stays as it is.

Tested with kami 1.21.0 and diagram-design 2.6.194.

## Before the build

1. **The page.** `<name>` is a path, or the one brief, FSD or design doc whose file name holds `<name>`; ask
   when more than one matches. Its kind is `brief`, `fsd` or `design` (the end of its file name; a living FSD is
   `fsd`). Any other page: say that `pdf` takes a brief, an FSD or a design doc, and stop.
2. **The plugins.** The page needs kami, and diagram-design when it has a Mermaid figure (Claude Code and Codex:
   the skills `kami:kami` and `diagram-design:diagram-design`). One is missing: say that the PDF needs it, with its
   link (SKILL.md, "Outside plugins"), change no file, and stop. The Markdown is already complete.
3. **The Python packages** (weasyprint, pypdf, pymupdf, and playwright for diagram-design's export): for each one
   `python3 -c "import <pkg>"` fails on, run that script as `uv run --no-project --with <pkg> python3 <script>` when
   `uv` exists; else stop and print `python3 -m pip install <pkg>` in the report. Never download a browser
   (`playwright install`) or install a system package: name it in the report for the owner.
4. **The build folder** `.kiss/docs-build/<name>/`: when `git check-ignore -q .kiss/docs-build/x` fails, add the line
   `.kiss/docs-build/` to the file that `git rev-parse --git-path info/exclude` names, and say so. Every build file
   goes there, never into `docs/`.

## The build

1. **Figures.** For each Mermaid block, call diagram-design's import-mermaid (`--format=svg --size=fit`: its one
   size option whose `viewBox` follows the content; every fixed preset is 960 or more wide) with
   [kami-look.md](kami-look.md) as its style ("(b) installed skill"). The `viewBox` width must be at most the
   template's text width in pt x 8/9 (long-doc: 418), so diagram-design's smallest 8 px label prints at 9 pt. Check
   each exported SVG's `viewBox` width, kami-look.md's size rule and its one mono font before it goes into the HTML.
   A figure that does not fit at that width is split into two figures (diagram-design: above 9 nodes it is two
   diagrams), each with its `Figure:` line; it is never drawn by hand outside diagram-design, and never with smaller text. Keep each figure's `Figure:` line under it.
2. **Typeset with kami**: the one-pager template for a brief, the long-doc template for an FSD and a design doc
   (`one-pager-en.html`, `long-doc-en.html`; the language's own template for another language). The page's Summary
   gives kami's takeaways and its sections the chapters; tables go into the HTML, never invented content to pass
   kami's schema. Fill `{{AUTHOR}}` (or `KAMI_AUTHOR`) with the product or repo name, never the git user name. The
   first page shows the build date as YYYY-MM-DD and the short commit (`git rev-parse --short HEAD`). In the copied template, point the font
   path (`../fonts/`) at kami's own `assets/fonts/` folder. Then run kami's `scripts/build.py --deliver`.
3. **kami's verdict.** Two coverage failures are false: an inline SVG listed in `required_assets` (kami reads only
   `src` and `href`: leave inline SVGs out of `required_assets`), and inline `<code>`. When these are kami's only
   failures, go on, and name each in the report. Any other failure: stop; `docs/pdf/` stays as it was.
4. **Copy.** Only after a build that passed: copy the PDF to `docs/pdf/<kind>/<page file name>.pdf` (the page's file
   name without `.md`), replacing an older one. Nothing else goes under `docs/pdf/`.

## Report

The PDF path, kami's verdict with each warning and each false failure named, each figure and its smallest printed
text size, and each missing package or tool with its install command.
