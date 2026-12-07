# The kami look for diagram-design figures

Give this file to diagram-design each run, as the answer to its style question ("(b) installed skill": kami). It
holds kami's design tokens, so a figure looks like the page around it. No profile goes into the user's home folder.

| Token | Value | Use |
|---|---|---|
| Page | `#f5f4ed` | the figure's background (kami's parchment) |
| Quiet fill | `#faf9f5` | node fill |
| Border | `#e8e6dc` | node border, divider |
| Accent | `#1B365D` | one accent only: the focal node or path, key labels (at most 5% of the surface) |
| Text | `#141413` | node names |
| Secondary text | `#3d3d3a` | edge labels, sublabels |
| Tertiary | `#6b6a64` | notes, metadata |

- All greys are warm (a yellow-brown undertone); no cool blue-grey.
- Fonts: one serif for every label, `Charter, Georgia, Palatino, "Times New Roman", serif`, weight 400 (500 for a
  heading), no bold. One mono font for code and IDs: `"JetBrains Mono", "SF Mono", Consolas, monospace`, and no
  other mono font.
- Size: no text under 9pt as printed. A figure is printed at the page's text width, so the smallest `font-size`
  in the SVG, times the text width in points divided by the SVG's `viewBox` width, must be 9 or more.

The values above are copied from kami (https://github.com/tw93/kami), under its MIT license:

> MIT License
>
> Copyright (c) 2026 Tw93
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
> documentation files (the "Software"), to deal in the Software without restriction, including without limitation
> the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
> permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of
> the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
> THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
> TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
