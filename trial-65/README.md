# TRIAL-65-G (D-51): no copying from a permit number

Synthetic data. `before` is 7.48 (`fd963d6`), `after` is this change. `100` is a
1920x1080 window at 100%, `125` the same screen at 125% scaling.

| Picture | What to look at |
|---|---|
| building-hover | The menu under a permit number under the mouse is gone |
| building-focus | The same number reached with Tab: focus ring, no menu |
| issued-nolink-hover | A number without an Accela link: no menu either |
| siteplan-hover, inspections-hover, earlier-day-hover | The other sections |
| details | Full details, unchanged: its Copy Permit Number button stays |
