Your sort rules for review round $ROUND of $TITLE. You sort yourself and change no code. The findings: $FINDINGS

The reviewer reported every issue on purpose; you decide which need a fix now. The fix rounds have caps (SKILL.md step 9), so put in "fix" only what the bar below asks for.

- Merge duplicates (the same cause in two findings) into one, keeping both evidence lines.
- Drop a finding only when its evidence is wrong in W = $W (read-only), and say why.
- Put each one in a bucket, with the rulings in $R/decisions.md:
  - "fix", always, at any severity: a wrong result, a broken command or link, data, security, a guard, an owner rule (a ruling or a project rule), a broken acceptance line, a test that cannot fail; and any other finding with an effect on a user.
  - "owner": a choice only the owner can make (the spec or decisions do not settle it).
  - "log": a low finding with no effect on a user, data or an owner rule (wording, style, an edge no user meets). It stays in the sort file, and you show it at the merge gate.
- A finding of medium or higher severity that fits none of these is a "fix": only a low finding goes to the log.
- A finding on work an owner decision added touches an owner rule only when it breaks that ruling or its acceptance line.
- Each triage fix-now line found after this review (the Triage part of $R/decisions.md) joins "fix" as a finding with a severity; a guard or data change is high, so its fix gets a recheck.
- After a recheck, a low finding that touches no guard, data or owner rule opens no fix round, also when it lies inside the round's own fix and at the cap: it joins the round that another finding opens, else the merge gate's kiss-mini offer.

Write $R/sort-$ROUND.json:
{"fix": [<findings, highest severity first>], "owner": [{"id": "", "question": ""}], "log": [], "dropped": [{"id": "", "why": ""}]}

Then ask each "owner" item as a decision, write the "fix" findings to $R/fix-$ROUND.md and start fix round $ROUND (SKILL.md step 9; after a risky ticket's solo review, at the implementer's next stop). With no "fix" finding that opens a round: after a risky ticket's solo review, nothing more (the implementer builds on); after the final review, go on to the close.
