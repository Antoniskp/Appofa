# Appofasi privacy release

These changes are local. This checklist covers decisions and production work that a source review cannot verify.

## Triage now

- Check which versions of the directory, profile, affiliation and poll routes actually ran in production, over what dates, and with what data. Restrict affected reads immediately if private records may be visible. Preserve relevant evidence before migration, deletion or log rotation. Use protected storage and limit who can inspect it.
- Determine whether there was unauthorised disclosure or access. Document the timeline, categories, likely impact, safeguards and notification decision. If account credentials or provider tokens were disclosed, involve the responsible security team to revoke affected sessions and credentials.
- Consult Greek privacy counsel immediately about GDPR Articles 33 and 34. Where notification is required, notify the competent authority without undue delay and where feasible within 72 hours of awareness. High risk can also require telling affected individuals without undue delay. See [HDPA guidance](https://www.dpa.gr/en/Organisations/Data_Breach_notification).

## Before enabling collection

- Confirm who actually decides the purposes and means of processing, including any joint role of initiative organisers. The pages use Antonios Panagiotopoulos and antonis@appofasi.gr by default. Check the mailbox and form without signing in. The public contact address is optional in the code under `APP_OFASI_OPERATOR_ADDRESS`. Check legal disclosure requirements before publishing. Build again after changes.
- Approve the Greek pages, the 16+ self-declaration and each consent text. Keep dated copies of the text and release. A declaration gives no independent proof of age. Change the version identifiers in both clients and server when the associated terms change.
- Complete a data protection impact assessment and processing register. Record the Article 6 basis per purpose and Article 9 condition for each sensitive activity. Review old votes, affiliations and already published material separately. Null consent fields are not evidence of consent. Do not infer consent from continued use.
- Specifically review public-figure profiles created by others, candidate nominations, party endorsements, government selections, borrower records, initiatives, signing documents and all votes outside the poll module. Suspend unsupported processing pending review. Check Article 14 notices and any applicable exemptions.
- Decide retention for active and closed ballots, historical credentials, consent evidence, security visits, failed sign-ins, messages, newsletter records, signatures, uploaded files, logs and backups. Record each purpose, period, owner and erasure procedure. Check service providers, data-processing agreements, international transfers, embedded media, cookies and analytics in a fresh browser.
- Determine whether a data protection officer is required, who handles requests, how identity is verified and who handles incident escalation. Test access, correction, erasure, restriction, portability, objection and withdrawal. The JSON download covers selected records only. Review residual free text and signature records manually.
- Check applicability of the Digital Services Act, political advertising and Greek election and organisational rules. Confirm that reporting, moderation explanations, appeals and copyright handling work in practice.

## Release and verification

1. Preserve an access-controlled backup and verify a restore on staging. Confirm migrations and API workers share the same stable secret. Set a random backend-only `GUEST_POLL_SECRET` before migrating. Without it, the application uses `JWT_SECRET`. Changing the effective secret changes the network references.
2. Check that the edge proxy sets the actual client address, removes untrusted forwarding headers and that Express trusts only the correct proxies. Test through the real proxy using controlled accounts and networks. Check caching of personalised responses and prevent direct public access to internal services.
3. Rehearse `npm run migrate:status` and `npm run migrate:up` on a staging copy. Review all pending migrations. Pause writes for the cutover. The privacy migration clears raw IP and User-Agent columns on historical poll votes. A rollback cannot reconstruct these fields. Existing duplicate ballots are preserved. The earliest valid guest address per poll reserves the network slot. Check totals, migration duration and locks before scheduling production.
4. Release matching frontend and API versions together. Old clients lack the new declarations. Remove stale cached pages. Confirm the directory, privacy, terms, signup, consent, decline, withdrawal, guest and member restrictions, deletion and download flows with synthetic records.
5. Confirm the daily cleanup is running. It drops guest identifiers for votes older than 365 days on ended polls. Active polls retain the network guard. Embedded votes use a private withdrawal receipt held only while the widget remains open. Test withdrawal before closing or refreshing it. Guest and account totals are separate. A shared IP can block guests, and changing IP or signing in does not establish a unique natural person.
6. Communicate material changes before they take effect. Document all residual issues, planned dates and owners. Keep production exports, evidence, backups and secrets out of Git.

[GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/) · [European Commission guidance](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/obligations_en) · [Digital Services Act](https://eur-lex.europa.eu/eli/reg/2022/2065)
