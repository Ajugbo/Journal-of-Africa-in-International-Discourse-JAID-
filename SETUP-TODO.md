# JAID launch checklist

The public site reads journal-specific facts and fee amounts from
[`config/site.json`](config/site.json). Unknown values are intentionally empty
and are hidden from public pages; do not replace them with invented details.

## Facts to supply

- [ ] `baseUrl`: final HTTPS domain.
- [ ] `contactEmail`: monitored journal contact address.
- [ ] `publisherName` and `publisherCountry`: legal publisher details.
- [ ] `issn`: only after the ISSN is issued.
- [ ] `privacyRetentionSchedule`: editor-approved record and manuscript retention schedule.
- [ ] `preservationService`: name only after an archiving/preservation service is active.
- [ ] `fees.internationalUsd`: fixed USD acceptance fee; until set, the site says
  “to be announced” and no international payment can be initialized.
- [ ] `waiverCriteria` and `refundTerms`: approve specific eligibility and refund rules.
- [ ] Review the special-issue call wording and set
  `specialIssueCallApproved` to `true` in `config/site.json` after approval.
- [ ] `editorialBoard`: names, titles, institutions, and ORCID URLs only after
  each person has agreed to be listed.

## Approvals before accepting manuscripts

- [ ] Obtain editor/legal approval for every policy draft under `views/pages/`.
- [ ] Set `policiesRequireApproval` to `false` in `config/site.json` only after
  every policy draft has been reviewed and approved.
- [ ] Approve the author declarations, anonymized review process, retention
  periods, privacy notice, refund rules, and waiver criteria.
- [ ] Confirm the journal's submission email wording and support process.
- [ ] Replace the sample static downloads only if the editorial team approves
  changes to the template, checklist, or author agreement.

## Production services and credentials

- [ ] Create a managed PostgreSQL database and set `DATABASE_URL` and
  `DATABASE_SSL=true` as required by its provider.
- [ ] Create a private S3-compatible bucket; set all `S3_*` variables and deny
  public access to the bucket.
- [ ] Configure SMTP credentials and a verified sender in `MAIL_*` variables.
- [ ] Set a unique `SESSION_SECRET` (at least 32 random bytes) and a strong
  `EDITOR_PASSWORD`; do not use the example values.
- [ ] Configure Paystack in test mode, set `PAYSTACK_SECRET_KEY` and
  `PAYSTACK_PUBLIC_KEY`, and register `baseUrl/webhooks/paystack` as the
  webhook URL. Complete and verify test transactions before switching to live.
- [ ] Set `PAYSTACK_MODE=live` only after test transactions, webhook signatures,
  amount/currency checks, and refund procedures are approved.
- [ ] Run database migrations (`npm run migrate`) during deployment.
- [ ] Submit a real article only after its DOI, author metadata, final
  searchable PDF, licensing, and publication approval are ready.

## Draft policy approvals

The eight policy pages (double-anonymous peer review, ethics, copyright and
licensing, corrections and retractions, archiving, AI use, privacy, and fee
waivers/refunds) are working drafts written for this site. They are not legal
advice and must be reviewed and approved by the journal before launch.
