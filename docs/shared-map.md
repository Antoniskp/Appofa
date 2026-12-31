# Shared map and political widget

`/map` opens the political layer. URLs support `layer=political|cameras|live|news|videos|events|issues|polls`. Political URLs can also select a district with `district=district-athens-a`.

For example, `/map?layer=cameras&also=issues&camera=working` keeps camera pins at country zoom and shows issue totals by area. Zooming in shows both types of pins. The order of the layers controls display order. Political districts are exclusive.

- `config/mapLayers.json` defines layer order, icon keys, colors, marker types, filters and display modes. The API derives allowed activity layers from this file.
- `config/mapFilters.json` lists public filter values. Both issue explorers accept the same categories, statuses and date windows.
- `lib/map-layers.js` validates links and saved defaults, decides which layers display pins, and builds browser and share URLs.
- `components/map/hooks/` holds URL state, viewport tracking, search and pagination. A failed page can be retried without losing earlier pins. Changing the query restarts at page one.

`ExploreLocationsMap` is the shared client component. Embed a single layer anywhere using `initialLayer`, `showLayerControls={false}`, and `showMapLink`. The internal political layer name is `parliamentarians`. The homepage uses the full-width `PoliticalMapWidget`, sharing the same boundaries, profile feeds and district assignments. A district selection previews up to two MPs and two candidates in a desktop popup or below the map on mobile. The full-map link preserves the selected district. The widget loads boundaries as the map approaches the viewport.

The widget resolves the saved home area using existing municipality-to-district mappings. Multiple districts require a visitor choice. Search supports municipalities and district names; a manual district selector remains available when mapping or search data is missing. A delayed area lookup cannot overwrite a manual selection.

The political layer reuses the existing electoral boundaries and parliamentary profile assignments. The candidates view loads the paginated public `/api/electoral-districts/candidates` feed and filters registrations by election cycle. Only approved parliamentary registrations with public, discoverable profiles are included. Campaign cards link to existing registration pages and show their proposals; approval is not an official ballot listing or a consultation pledge.

Registrations map to an exact electoral district, or to the sole electoral district directly within their registered location. Ambiguous registrations appear under “District not specified”. A candidate's residence is never used to infer their campaign district.

Candidates can add an optional `consultationCommitment` (up to 1,500 characters) on registration and edit it on their own campaign page. Edits return the registration to review through the existing moderation workflow. Plans are labelled as candidate statements, with a separate public-activity link. A plan is never presented as verified consultation or measured participation. Moderators can inspect it in the registration review. A missing plan is explicitly labelled.

The activity layers reuse `/api/locations/map-activity`. News uses approved, published stories. Exact coordinates take priority over approximate pins at linked locations. An area counts each story once, even when it has several pins. Live streams require approved, unexpired pins and open the source stream. Unlinked live pins are included at national scope. Private problems, inactive polls, unpublished cameras, draft news and pending streams remain excluded.

The Events layer shows upcoming and ongoing published events with a venue pin. Organizers can place, move, or remove the pin in the event form. Run migration `20261202000000-add-location-event-map-pin.js` before starting the updated API against an existing database.

Run migration `20261117160000-add-candidate-consultation-commitment.js` before deploying the Express API and Next.js frontend together. No new dependency is required.
