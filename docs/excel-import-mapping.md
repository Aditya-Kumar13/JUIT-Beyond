# Initial Excel import mapping

Map the existing JUIT alumni sheet using the known A–K column layout. Confirm the actual workbook headers and data quality before importing.

| Excel column | Existing header | Destination |
|---|---|---|
| A | NAME OF STUDENT | alumni.full_name |
| B | Pass Out Year | alumni.graduation_year |
| C | EMAIL | alumni_contacts.email_ciphertext (encrypted at application layer) |
| D | City | alumni.city |
| E | Country | alumni.country |
| F | Designation | alumni.designation |
| G | Company | alumni.company |
| H | LinkedIn Profile Link | alumni.linkedin_url |
| I | Higher Education | alumni.higher_education (optional; blank is valid) |
| J | Source URL | import provenance / source_reference |
| K | Verification Status | import review metadata; do not auto-publish |

## Import rules

1. Import into a staging table first; never write an uploaded workbook directly into production tables.
2. Normalize whitespace, years, URLs and email casing.
3. Keep missing higher education blank; it is optional.
4. Treat existing `NEEDS_REVIEW` values as review flags, not proof of identity.
5. Detect possible duplicates using normalized email, then name + graduation year + department. Require human review for ambiguous matches.
6. Preview row counts, invalid rows, duplicates and proposed updates before confirmation.
7. Preserve source URL and original row number for traceability.
8. Do not publish records until publication consent and required verification are established.
9. Encrypt private email/phone values at the application layer before inserting into `alumni_contacts`.
10. Log who performed the import and its outcome.

## Re-importing and updating (current behaviour)

Accepted files: `.xlsx` (first sheet) or CSV, up to 5 MB and 20,000 rows. A heading row with "Name of Student" (or "Name") and a completion, pass-out or scroll year is required.

Recognised headings include Email, Mobile/Phone, Branch/Department, City, Country, Designation, Company, Industry, LinkedIn, Higher studies, Registration no., Roll no., Father's name, Academic year, Course, Scroll year. Columns can be re-mapped on the preview screen.

### How a row is matched
1. A registration number that matches one record, with the same name or batch.
2. Otherwise the same name (ignoring case, spacing and punctuation) and batch. A matching email or phone picks between namesakes.
3. The row goes to **review**, and nothing is written, when: several people share the name and batch with nothing to tell them apart; department, father's name or roll number differ and no contact proves identity; the email or phone is on another record; the match is archived; or two rows point at one record.
4. A different registration number is treated as a different person.

A name+batch match with no conflicting detail is treated as the same person, even if both email and phone changed. If a new graduate shares a name and batch with someone already stored and your file has no registration number, father's name or department, they cannot be told apart. **Read the old → new values in the preview** and untick "Apply to this record" where needed. Including registration numbers removes this risk.

### What an update does
Filled cells replace stored values (including email and phone). Blank cells are ignored; clearing a value is done by hand in Alumni Records. Name and batch are never changed. The record ID and relationships are kept.

### Undoing an import
Back up the database first. Previous values of updated records are stored encrypted:

    npm run import:undo -w server -- <job number>            # report only
    npm run import:undo -w server -- <job number> --commit   # restore

It restores updated records that have not been edited since. It does not remove records the import added (archive those on screen).
