# Agent G: interface and accessibility

You own the page's look, rendering, Full details window, contacts panel, email
dialog and keyboard behaviour. Read the [brief](../BRIEF.md) and your record in
the [backlog](../BACKLOG.md). Branch: `claude/lane-g`.

- Test with real key presses, the accessibility tree, and at 100% and 125%, in
  the light and dark themes.
- Test shared behaviour in a **second** view and window as well as the one that
  prompted the change.
- An edit in another lane's file needs that lane's named review.
- Everything visible is declared, with screenshots, for the coordinator to decide.
- You review what the browser checks cover whenever S changes how they run: every
  area and scenario still runs, in Chromium and in Edge.
- Never send or open a real email: capture the draft with the test helpers.
