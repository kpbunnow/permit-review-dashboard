# Email Template Studio

[Open the editor file on GitHub](../tools/Email_Template_Studio.html). Select **Download raw file** (the down arrow above the code). Save **Email_Template_Studio.html** and open the saved file in Edge. You can use it offline. It needs no install, dashboard login or Git.

## Write and test a message

1. Change a message staff have now, or choose **New template**. The current messages are in the list, marked **In the dashboard**. Three of them (Additional Information Needed, twice, and Plans Approved) are disabled in the dashboard and have no text until you write it. The 12 examples are drafts for discussion. Use fictional information only.
2. Give it a short name that staff can recognize. Then choose where staff see it:
   - **Main view:** Building Code Review or Site Plan Review.
   - **Sub view:** Building Code, Zoning, Sign/Letter, Historic, Online Permits, Issued Permits or Certificate Of Occupancy. **All Views** reaches every one of them.
   - **Filter:** the queues and status cards of that sub view, such as Online Permits → Intake → Waiting On Building Permit. Staff see the message only on records that filter would list. **Any Record** offers it on every record there. Three older choices are checks the dashboard makes: every review still in line, ready to issue or balance due, and new online submission.

   Staff, department, district and task type are lists that change with the data, so a message cannot be tied to them.
3. Choose **Insert field**. Select **Subject** or **Message**, then search or browse the list. Every view offers the same fields. Use the request field when staff need to type missing items. Staff fill in any bracketed values before opening the draft. The payment paragraph goes on its own line in the message. It disappears unless the record has a positive balance. Only two choices use the online payment wording: the filter **New online submission, with the online payment text**, and the dashboard's own **In Line For Review** message while its filter is unchanged.
4. Choose **Insert link** and then **Add a link**. Enter the text the applicant should see and the full public HTTPS address. Choose **Save and insert**. Keep the code on its own line. Select **Edit** beside a custom link to update it across this library. You can remove it once no messages use it. Leave out private records, sign-in tokens and personal details.
5. Check the preview with a complete record, no balance and missing details. **Download Outlook test** creates an unsent sample with no recipients. Discard the test after checking the layout. The sample uses fictional contact details.

## Which fields can I use?

- Record number, property address, work description, combined summary, items staff must type and dashboard view
- Balance due, filing date, issue date, permit type and record status
- Preservation email and phone, historic district and designation
- Last inspection date, type, status / result and notes, and next inspection date

Availability of actual values depends on the record and reports loaded. Choose **Missing details** in the preview to see which values staff may need to enter. Check all amounts and dates. Personal tracking notes and recipient lists stay out of the field picker.

### Last completed inspection

Choose **Insert field → Message** and search for **last inspection**. For example, use this in a follow-up template.

```text
On {lastInspection}, the {inspectionType} inspection result was {inspectionResult}.

Inspector’s notes
{inspectionNotes}
```

Studio shows fictional notes. In dashboard 7.05 or later, choosing a template with **Last inspection notes** checks the result comment in Full details for that permit. Read it first. Select **Insert reviewed notes** to add it to the message. Edit out private details and check the draft in Outlook. Notes cannot go in the subject.

If the last completed inspection has no comment, the two reports disagree or details are unavailable, enter the appropriate wording or remove the field. The dashboard never uses an older comment.

## Save work and hand it off

- **Save library** downloads all drafts and custom links to **My-template-library.json**. Keep a backup. Browser storage can be blocked or cleared. **Open file** restores a library or opens a project export. Confirming replaces the current list.
- **Load dashboard templates** brings back a dashboard message you deleted, or the original text of one you changed.
- **Export for project** starts with the current template checked, and every dashboard message you changed. A changed one replaces the original. Check each message you want reviewed. The export includes only the custom links those messages use. Attach **Permit-templates.json** to the dashboard conversation. Describe any extra conditions or new fields you need.
- Exporting does not change staff computers. The reviewer must check the text and the workflow rule before a release. Never include real permit or applicant data in either file.

## Maintainer integration

1. Review the JSON as data before use. Run `python tools/email_templates.py Permit-templates.json`. A successful check confirms the file structure only. Verify the wording, view, record conditions and all public links. Do not publish sample messages or unfinished library files.
2. Merge approved entries by stable ID into the templates array and their link codes and pairs into the optional top-level links object in [src/email_templates.json](../src/email_templates.json). Preserve unrelated entries. Check every destination and label. Resolve code conflicts before merging so the same code cannot silently redirect an existing message. Remove unused custom links from the project file. An entry whose ID starts with `dash_` replaces that built-in message in the build. It keeps its place, and may stay the suggested message, only while its view and filter are unchanged; review its [eligibility and wording](ARCHITECTURE.md#contact-email). Each new option is manual and follows the built-ins. Keep only one label per view. Do not use a general option for an approval or balance claim that requires another rule.
3. Rebuild with `python tools/build_dashboard.py`, then run `node tools/make_email_places.cjs`, which puts the dashboard's views, filters and messages of today into the Studio (a test fails when they differ). Commit both the rebuilt dashboard and the generated approved link list in `project_email_links.py`. The browser and local mail writer use the same reviewed links. No project files are read by the dashboard at runtime. Follow [the release checks](../AGENTS.md#commands), update the version and changelog, and test both Contact and Full details with synthetic examples from the intended view and a neighboring view. Check the result on a city PC without sending.
