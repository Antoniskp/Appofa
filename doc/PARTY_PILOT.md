# Party representative pilot

## Local setup

Use an isolated development database. Review `npm run migrate:status` before running `npm run migrate:up`, which applies **all** pending migrations. The party migration adds a claim reference to memberships and creates the cabinet history table. It links existing verified parties to active owners or admins whose membership predates a claim approval recorded by a different user. Review those grants before inviting real parties.

The cabinet uses active Greek national offices with the types `prime_minister` and `minister`. If the development database has no offices, `npm run seed:government-positions` adds missing positions for all configured countries.

## Trial with a fictional party

1. Use a public party and separate accounts for the representative and the reviewer. On `/elections/political-parties`, open the representative prompt, choose the party and start the request. The form asks for a role, official email and supporting evidence.
2. Open `/admin/organizations` as an administrator or moderator. Review the evidence. For a real request, confirm the person's mandate through a party contact obtained independently of the applicant. The confirmation prompt records a human decision. The app does not verify control of the email address or contact the party.
3. As the representative, reopen the party page and choose **Manage party**. Update the public details, assign a person to a party role, and add an official policy with a source. Review and publish the policy. Independently sourced policies remain visible in the public view.
4. Open **Proposed government**. Enter a name, save a draft and check the page as a signed-out visitor. Resume and publish the proposal. Save another draft and confirm that visitors still see the previous publication. Names are party proposals. They do not establish acceptance or current office.
5. Ask the representative to use the dashboard feedback link to report one difficult step or missing feature.
6. As the reviewer, open the members section and revoke publishing access. Membership remains in place. Refresh the representative's session and verify that the dashboard is gone. Promoting an ordinary member to admin cannot grant publishing rights.

## Review before a wider launch

Check who has active access, which parties completed a profile, which published at least one policy or cabinet and which onboarding problems recurred. Record whether each party had a chance to participate. Avoid interpreting an empty cabinet as a judgement about a party.
