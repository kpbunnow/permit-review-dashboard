# Email Template Studio

[Open the editor file on GitHub](../tools/Email_Template_Studio.html). Select **Download raw file** (the down arrow above the code). Save **Email_Template_Studio.html** and open the saved file in Edge. You can use it offline. It needs no install, dashboard login or Git.

## Write and test a message

1. Choose **New template**, or open one of the 11 examples and select **Duplicate**. Examples are drafts for discussion. Use fictional information only.
2. Give it a short name that staff can recognize. Choose the exact dashboard view. The default offers it as an extra option for any record in that view. Choose a narrower rule if the wording depends on a review stage. Changing the view resets the rule.
3. Click in the subject or message. **Insert field** puts record details at the cursor. Use the request field when staff must write a list of missing items. Staff will have to replace `[REQUEST]` before opening their draft. The optional payment paragraph is available under **New Intake only** and disappears without a positive balance.
4. Use **Insert link** for a named public link. Keep its code on a line by itself. Send requests for new link labels and destinations separately for review. Leave out personal signatures and contact addresses.
5. Check the preview with a complete record, no balance and missing details. **Download Outlook test** creates an unsent sample with no recipients. Discard the test after checking the layout. The sample uses fictional contact details.

## Save work and hand it off

- **Save library** downloads all drafts to **My-template-library.json**. Keep a backup. Browser storage can be blocked or cleared. **Open file** restores a library or opens a project export. Confirming replaces the current list.
- **Export for project** starts with the current valid template checked. Check each message you want reviewed. Attach **Permit-templates.json** to the dashboard conversation. Say if a message should replace an existing one. Describe any extra conditions or new fields you need.
- Exporting does not change staff computers. The reviewer must check the text and the workflow rule before a release. Never include real permit or applicant data in either file.

## Maintainer integration

1. Review the JSON as data before use. Run `python tools/email_templates.py Permit-templates.json`. A successful check confirms the file structure only. Verify the wording, view, record conditions and all public links. Do not publish sample messages or unfinished library files.
2. Merge approved entries by stable ID into the templates array in [src/email_templates.json](../src/email_templates.json). Preserve unrelated entries. To replace an existing built-in, review its specific [eligibility and wording](ARCHITECTURE.md#contact-email) separately. Each new option is manual and follows the built-ins. Keep only one label per view. Do not use a general option for an approval or balance claim that requires another rule.
3. Rebuild with `python tools/build_dashboard.py`. This embeds validated JSON at build time. No project files are read by the dashboard at runtime. Follow [the release checks](../AGENTS.md#commands), update the version and changelog, and test both Contact and Full details with synthetic examples from the intended view and a neighboring view. Check the result on a city PC without sending.
