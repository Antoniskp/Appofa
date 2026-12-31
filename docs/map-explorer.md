# Map explorer

The full explorer lives at `/map`. The homepage political widget links to it.
See [Shared map](shared-map.md) for layer configuration and URL examples.

`GET /api/locations/map-activity` returns public content for Greece or a selected
area and its descendants. Totals roll up into child areas. Issue counts default
to open and under review. Polls must be active and before their deadline.

At country scale, issues, events and votes show area summaries while cameras,
live streams, news and videos show clustered pins. Below 1.5 degrees of latitude
all selected layers use pins. The whole-area option ignores viewport bounds.
Pin layers divide a 100-item page budget equally. A link to a later pin can
add that pin to the first page. Votes and cameras without precise coordinates
use the associated location when available.

Search returns area suggestions across Greece. With `detail=true` and bounds,
it also returns up to eight matching public pins across the selected layers,
filtered before pagination. Choosing a result focuses and selects its pin.
Address lookup requires explicit submission.

Location pages use one explorer for public geolocated issues, cameras and child areas. The
issue list covers the selected location and applies category, status, date, text
and bounds filters before returning 100 issues per page. Choose “Search this area”
to follow map movements until switching back to the whole municipality. “Load more” adds the
next page to the map and list. The normal suggestions feed is independent.

Cameras load from `/api/locations/cameras?locationId=…`, including published
webcams in descendant locations. Camera pins use exact coordinates when available
and otherwise the source location's coordinates. The Cameras tab includes working
status and stream links; cameras without coordinates remain in the list. Text and
viewport searches filter cameras, while issue category/status/date filters apply
only to issues. Selecting a camera opens its card; “Show on map” focuses its pin.

Selecting a card or marker opens its details without changing the camera. “Show
on map”, area selection, address selection and reset are explicit camera actions.
Mobile results can be dragged or resized with the keyboard. Reporting is an
explicit mode; ordinary map clicks cannot create draft pins.

The existing OpenStreetMap tiles retain their attribution and browser caching.
CSS quiets the background. Satellite tiles retain Esri attribution. No new map
SDK, key or paid tile service is required.

## Homepage electoral mode

The homepage's MPs mode loads independently of public activity. It uses the 59
existing electoral district polygons via the public Express `/api/electoral-districts`
route and all pages of `/api/persons?position=parliamentary`. Production nginx
forwards API requests directly to Express; local Next.js uses its API proxy.
District selection
zooms the map and lists representatives with party names and profile links.
Search matches district names, MP names and parties without requiring accents.
Nationwide-list MPs are available in the selector and list without a polygon.

The map and parliamentarian directory share `lib/parliamentary-districts.js`:
curated parliamentary assignments take precedence over profile constituencies.
Failed requests show a retry action and do not display incomplete MP counts.
Boundary attribution links to the existing electoral mapping page.

## Address lookup

Address searches run only when submitted, through `/api/geo/search`. The default
provider is public Nominatim. Its [usage policy](https://operations.osmfoundation.org/policies/nominatim/)
requires an identifying User-Agent, cached results, no autocomplete, and an
application-wide maximum of one upstream request per second. The proxy caches
up to 300 queries for 24 hours and rejects uncached requests within 1.1 seconds
of the last upstream request. Location editing shares this proxy.

`MAP_GEOCODING_URL` can point to another Nominatim-compatible provider without a
frontend change. `MAP_GEOCODING_USER_AGENT` overrides the application identity.
The default in-memory limiter/cache is for a single backend process. Deployments
with multiple processes must use a shared gateway/limiter for the public service,
or configure a provider with sufficient capacity. Provider failures leave map
browsing and manual pin placement available.
