# Handling a coordinated crawler subnet

This change adds narrow IPv4 CIDR rules to Admin → IP Access Rules, with shared rate-limiting and automatic expiry. It does not activate a production rule or block any country by default.

After committing/pushing and applying the normal deployment migrations, go to **Admin → IP Access Rules → Add Rule** and enter:

- Address: `222.141.5.0/24` (the suspicious observed subnet).
- Type: **Throttle (shared requests per minute)**.
- Shared requests per minute: **20** (across the entire range, including API and page requests).
- Duration: **7 days**.
- Reason: "Coordinated anonymous crawler pattern, review after 7 days."

Check the status of `222.141.5.73` (should show throttle) and an address outside the subnet (should not be affected).
If the traffic continues below the shared quota but remains abusive, a temporary **Blacklist** rule for just this subnet is an alternative; remove the throttle first or let it expire. Use a short duration (one day or seven days), not a whole-country ban. Delete the rule at any time to reverse it. Expired rules remain visible as history but no longer restrict traffic; delete an expired rule before re-adding the same range.

Only IPv4 CIDRs /24–/32 are accepted. Whitelists are exact IPs and take precedence over blocks and throttles, so search engines and ordinary visitors outside this specific range are unaffected. Verify a legitimate crawler's address independently before creating an exact whitelist; a claimed user-agent such as Googlebot is not proof of identity. The admin API refuses restrictive rules including the requesting administrator's IP.

Next.js checks pages before rendering through a signed, loopback-only private backend request. Express applies the same shared network counter to actual API calls. Nginx's existing replacement of X-Forwarded-For/X-Real-IP and stripping of external country headers must be preserved; keep app ports 3000/3001 private (see VPS_SETUP). If a CDN is used, configure real-IP handling for its verified proxy ranges. Both app processes need the same JWT_SECRET (or optional IP_ACCESS_INTERNAL_SECRET); the server-to-server authentication signs each IP and timestamp, never sends account cookies or the secret, and expires signatures after 30 seconds.

Limits are enforced in the backend process using a one-minute shared window (not a per-IP budget); verified local cache expiry still applies immediately. Static assets are not counted. If the private check fails during deploy, public frontend pages fail open to avoid a whole-site outage; actual API requests remain subject to normal enforcement. Multiple backend processes would each have their own process-local limiter budget; use a shared store if deploying multiple API replicas. For the current single-backend deployment the budget is shared between frontend and API.
