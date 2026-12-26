# Appofasi traffic and product analytics

The admin Geography & Countries page (/admin/geo) has two different kinds of measurements.

## Security / abuse-monitoring traffic

GeoVisit remains the current operational record of page entries. Its IP/address and user-agent values help identify abuse; they do **not** identify people or user sessions.

The traffic filter now separates:
- crawler: recognizable crawler user agent (a claim, not verified ownership),
- suspected: anonymous non-crawler-UA traffic from the documented 222.141.5.0/24 cluster observed on 26 Dec 2026, or a /24 with at least twelve addresses each visiting five distinct paths and at least three paths shared by 75% of those addresses,
- human/unknown: remaining entries, not proof of a real person.

Suspicion is a reporting signal, not authorization to block anyone; logged-in accounts are not classified as suspected solely by network. The existing page-view, country, path, IP and activity group totals all respect this filter and the owner/country/date filters. Country origin alone is not a bot classifier. Historical logs are not deleted or rewritten.

## Optional first-party product metrics

Run the normal database migration on deployment before starting the new application code. Migration 20261226162520 creates ProductVisits with only a hashed random browser UUID, nullable verified account ID, and timestamp. There is no IP address, user-agent string, path, referrer, device fingerprint or vote choice in this table. It is not backfilled from GeoVisits. Its startup cleanup purges records after 120 days; browser IDs expire after 120 days. If the optional table is absent, /visits still serves operational statistics, but marks optional analytics unavailable.

A browser explicitly accepting updated analytics consent (version 2) generates an identifier in local storage. Previous Google Analytics-only opt-ins must make a new informed choice. A refusal doesn't change operational security tracking. Withdrawal removes the browser identifier, stops new product events, and requests deletion of that identifier's product records where it is still available; browser storage deletion or a failed network request can make immediate historical deletion impossible, so the 120-day purge remains. Product events skip admin pages and known crawler UAs and documented suspicious anonymous subnet. Advanced unknown automation may still opt in and send browser events; these are estimates of observed browsers, not people.

- Activity counts follow the selected date period, up to 120 days for all-history. A session is an observed browser visit sequence separated by at least 30 minutes without a measured page event; sessions count when they start in the period.
- A first-observed browser/account had no earlier measured event in retained history. Returning means it first appeared before the selected period. A browser cannot be equated to a person; multiple devices or shared browsers can split/merge browser observations. Account IDs are actual verified server-session IDs, not inferred from the browser login form or an IP. Only consenting sessions are included in these counts.
- D1/D7/D30 cohort retention: first-observed browser or account in the last 90 UTC days, returned on the exact UTC day +1/+7/+30. Each denominator requires the entire target day to have elapsed. Empty denominators show no percentage. Since no historical product identifiers exist, mature data accumulates prospectively.
- Funnel: only initially anonymous measured browsers first observed within 90 UTC days with a complete 30-day observation window. A newly created account must have been observed signed in on the same browser after its actual registration, inside the window. Existing-account login does not count. Shared browsers with multiple linked accounts aren't attributed; one registered account can contribute at most one conversion. This is a conservative observed linkage, not proof of where a person registered. Count first stored accepted account vote after account creation and before the browser observation window ends.
- Independent platform participation totals: registrations, accounts whose first retained civic vote falls in the period, and accounts with a prior retained vote and an active vote in the period. Based on existing timestamped accepted account vote rows (Poll, CivicQuestion, Suggestion, Project, Position, DreamTeam, LocationElection, Person competition, LegalLibrary), never anonymous votes or the chosen answer. Removed votes cannot be reconstructed, so "first retained vote" is not a historical event ledger. These aggregate totals are not the linked conversion funnel.
- Product analytics are sitewide, independent of country/traffic-type filters because no geographic identifier is collected. "Hide my activity" excludes browsers linked to the admin account in retained history, and excludes that account from participation totals. Coverage after opt-in only is explicit; don't subtract product page events from security page views to infer consent or real-visitor counts.

The aggregation caps at 250,000 optional events within the bounded history, returns "unavailable" rather than silently truncating cohorts, and should be migrated to database daily rollups before that threshold.

No production data, rules, migrations or settings were modified by this local implementation. Review and push the source; then apply the migration with the normal deploy process.
