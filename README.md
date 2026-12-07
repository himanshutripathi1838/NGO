# AgriDoot

AgriDoot links NGO partners, FPOs, CRPs and farmers. Farmers record crops, expenses and harvests. Each partner sees the records in its own branch.

## Start here

For a local checkout, run `npm ci` and then `npm start`. Open http://127.0.0.1:5180. The first visit creates the root account. Local data lives in SQLite. See [local setup and recovery](LOCAL-GUIDE.md).

| Follow a request | Start in this file |
| --- | --- |
| Browser opens the website | [public/index.html](public/index.html) loads the stylesheet and browser bundle. [boot() in main.js](src/browser/main.js) checks setup and session state, then opens login or the dashboard. |
| User opens the dashboard | [dashboard.js](src/browser/dashboard.js) renders the active view and binds navigation and actions. [shared.js](src/browser/shared.js) handles API calls, dashboard state, filters and totals. |
| Browser calls Render | [render.yaml](render.yaml) launches [cloud-server.mjs](cloud-server.mjs). It serves static files from `public/` and forwards API requests to the [cloud handler](api/%5B...path%5D.mjs), which uses Turso. |
| Browser calls the local server | [server.mjs](server.mjs) serves `dist/` and implements the local SQLite API. When changing an API contract, check both server implementations. |

## Where to change a feature

| Feature | Source |
| --- | --- |
| Login, farmer registration, activation screens | [auth.js](src/browser/auth.js) |
| Account creation, invitations, email OTP form, member management | [members.js](src/browser/members.js) |
| Parent and child roles, required fields, email verification | [member-role.mjs](lib/member-role.mjs), [account-details.mjs](lib/account-details.mjs), [member-email.mjs](lib/member-email.mjs) |
| Overview, charts, member lists, crop diary table | [dashboard.js](src/browser/dashboard.js) |
| Add or edit a crop and its expenses | [crops.js](src/browser/crops.js) |
| Reports and CSV export | [reports.js](src/browser/reports.js) |
| My Profile and password form | [profile.js](src/browser/profile.js) |
| Colours, layout and responsive styles | [style.css](public/style.css) |

## Build and verify

Edit browser JavaScript in `src/browser/`. The [build script](scripts/build-browser.mjs) combines the features into `public/app.js` and copies the public assets to `dist/`. Run `npm run build` after frontend edits and commit the generated files alongside their sources. Local startup also runs this build. The TypeScript examples under `components/ui/` are separate from the dashboard entry point.

Run `npm test` to exercise the local and cloud account, hierarchy and crop workflows with test databases.

### Email verification for new member accounts

Set `RESEND_API_KEY` and `OTP_FROM_EMAIL` in the Render service environment (or the environment of the local server). Use a sending API key and a sender address on a domain verified in Resend. Restart the service after changing its environment.

NGO, FPO and CRP invitations require a six-digit code delivered to the contact email. The code expires after ten minutes. A new code can be requested after one minute. Farmer accounts use the village-based form.
## GIS database (Phase 1)

The portal owns authentication, branch permissions and the root admin account. The separate GIS database stores plot boundaries and observations. Its synthetic organization and farmer IDs are demo identifiers. Production imports will need a verified mapping to portal accounts before any GIS data is served.

For an isolated local setup, set `GIS_DB_PASSWORD` in your shell, then run:

```sh
docker compose up --build -d
docker compose exec db psql -v ON_ERROR_STOP=1 -U agridoot -d agridoot_gis -f /gis/seed.sql
docker compose exec db psql -v ON_ERROR_STOP=1 -U agridoot -d agridoot_gis -f /gis/check-demo.sql
```

The [foundation migration](db/gis/migrations/001-foundation.sql) runs when the database volume is first initialized. Run the [demo seed](db/gis/seed.sql) once in a fresh development database. It creates 2 states, 4 districts, 8 villages, 2 NGOs, 6 FPOs, 24 CRPs, 240 farmers and 264 plots. The checks include a directly linked FPO farmer and a plot awaiting its first reading. Open the portal on localhost port 5180 and use its existing first-run flow for the local admin. PostgreSQL is available on localhost port 5433.

Farmers have a home village and each plot has its own village. Composite foreign keys keep NGO, FPO and optional CRP assignments consistent. Plot summaries use the latest score per plot and exclude missing scores from the weighted-health denominator. Refresh `gis.plot_summary` first and then `gis.scope_summary` in the same transaction after imports. Dashboard endpoints, maps and the real app connection belong to subsequent phases.

### GIS access (Phase 2)

The local and hosted API use the existing authenticated portal session for GIS. GET `/api/gis/scope` returns the portal farmer IDs in the current user's branch; GET `/api/gis/scope/{portalFarmerId}` checks a single farmer. A farmer can access their own ID; an FPO sees both direct farmers and those under its CRPs. Unauthenticated requests return 401; an unknown or out-of-scope farmer returns 403. These IDs represent permitted accounts, including farmers without mapped plots.

GIS data endpoints must resolve scope on the server with [gisFarmerScope](lib/gis/access.mjs) and constrain PostGIS queries by those portal farmer IDs before aggregating or returning records. The list returned to a browser is for display, never an authorization input.

### GIS read APIs (Phase 3)

Set `GIS_DATABASE_URL` to the PostgreSQL connection string on the API server. Compose uses its GIS database service automatically. Run the Phase 1 migration before serving GIS traffic and refresh the plot summary after importing observations. The portal and GIS database must share verified portal farmer IDs. Synthetic seed IDs only match equivalent test portal accounts.

All routes use the signed-in portal session. Append the paths below to `/api/gis/`:

| GET path | Result |
| --- | --- |
| `summary` | FPO, CRP and enrolled farmer counts, mapped farmer count, plots, acres, area-weighted health and plots with alerts |
| `location/states` | States containing visible plots |
| `location/states/{id}/districts` | Districts with visible plots in the selected state |
| `location/districts/{id}/villages` | Villages with visible plots in the selected district |
| `location/villages/{id}/farmers` | Farmers with plots in this village and their local totals |
| `hierarchy/children` or `hierarchy/children/{portalAccountId}` | Direct children and descendant totals, including unmapped farmers and direct FPO farmers |

Location and hierarchy responses contain an `items` array. Health is null when there are no scored acres. An alert plot has a latest score below 40 or no recorded activity within the last 15 days; a plot meeting both conditions counts once. Location counts use plot geography. A farmer with plots in two states appears in both but counts once in the overall scope. A location without a visible plot (or a hierarchy target outside the branch) returns 403. A missing GIS database connection returns 503.

To run the GIS read regression against a dedicated seeded PostGIS database, set `GIS_TEST_DATABASE_URL` and run `npm test`. The test uses isolated, synthetic portal relationships.

### GIS dashboard (Phase 4)

Open **Farm Health** from the desktop sidebar or mobile menu. Overview shows enrolled and mapped counts, plotted acres, weighted health and alert plots. Locations follows plot geography from state to farmer. Hierarchy lists the current account's direct children, including direct FPO farmers, with descendant totals. Select a farmer to open their existing crop diary. Each listing supports name search, paging and breadcrumb navigation. The UI reads the Phase 3 API and shows unavailable data or missing readings explicitly.

### Farmer plot detail (Phase 5)

Select a farmer under **Farm Health → Locations / Hierarchy**, or open **Farm Health** as a farmer. The portal requests `GET /api/gis/farmers/{portalFarmerId}` after checking the current branch. Plot boundaries render locally with Mapcn / MapLibre GL. Colour represents the latest plot-level reading; the map does not display satellite imagery or within-plot prescription zones. Select a plot to see its location, acres, seasons, sowing/expected harvest dates, activities, alerts, and dated score history. Unmapped farmers can still open their crop diary.

Optional server environment settings: `GIS_LOW_SCORE` (default 40), `GIS_HEALTHY_SCORE` (70), and `GIS_INACTIVE_DAYS` (15). Scores below the first threshold are red, scores below the second yellow, higher scores green, and missing scores grey. Summary and detail alerts use the same settings.

### Phase 6: importing, exporting and alerts

* **Farm Health → Import CSV** is available to the portal Super Admin. Use the [five example CSVs](db/gis/examples/) as column templates. Replace the example portal farmer ID with an existing farmer account ID. The AgriDoot ID is the stable external identifier. The importer resolves NGO/FPO/optional CRP from the portal. Coordinates in boundary WKT are longitude, latitude (EPSG:4326). Include farmers and plots in every batch, plus any referenced crop seasons, activities and dated readings. The browser upload limit is 1 MiB including JSON encoding. The import is an upsert; omitted records are retained.
* **Plots / Alerts** list permitted farmers' plots and support search, crop, village and health filters. CSV/Excel exports include all matches across pages. Location and hierarchy lists also export their matching rows. The alerts list includes low latest scores and missing recent activities; thresholds are shared with the farmer screen.
* **Nightly sync** uses the same transactional importer and refreshes both materialized views after each successful batch. In GitHub Actions, set repository variable `GIS_SYNC_ENABLED=true` and secrets `GIS_FEED_URL`, `GIS_DATABASE_URL`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` and (if required) `GIS_FEED_TOKEN`. The feed must be an operator-controlled HTTPS URL returning a JSON object whose keys are `farmers`, `plots`, optionally `seasons`, `activities`, `health`, and values are CSV text. The schedule is 19:30 UTC (01:00 IST); Actions can delay scheduled runs. For a file, run `node scripts/sync-farms.mjs path/to/bundle.json` with the same database settings.
* [CSV and mock sources](lib/gis/sources/) define the adapter interface. A future authorized real API adapter can implement the same fetch methods. Running the portal or the nightly workflow never inserts mock records automatically.
### Farmer GIS demo

When creating a farmer under a CRP or directly under an FPO, leave **Add demo GIS plots and health** selected to attach three synthetic plots. Uncheck it to create an account without demo GIS records. The demo includes Wheat, Mustard and Gram, dated activity records, three health readings per plot, and green/yellow/red sample scores. Sample coordinates are near Satna and do not represent the farmer's actual farm.

Open **Farm Health** to view the demo map, health history, alerts, locations and hierarchy. Demo records are stored in the portal database and use the current account hierarchy for authorization. They work without a PostGIS connection. The **Show imported GIS data / Show demo GIS data** button switches the GIS source. Demo exports have a `demo-` filename prefix. Demo records are removed with their farmer account and do not populate crop diary entries or imported GIS records.

Demo farm maps include a satellite basemap from Esri World Imagery and a simulated pixel overlay. The index selector supports NDVI, MSAVI2, NDRE, NDWI, NDMI, SOC_VIS, VV/VH Ratio and RVI. Changing the index or observation date redraws the sample tiles and scale. Opacity and fit controls affect the map view. Analysis shows synthetic zone percentages and areas. These sample values are generated for demonstration and are not calculated from satellite bands or suitable for farm treatment decisions. Real raster integration requires provider imagery and index data.

Farm Health now uses the MIT-licensed Mapcn React component from https://github.com/AnmolSaini16/mapcn. The adapted upstream source and license are in src/mapcn. A lazy-loaded React map mounts inside the portal. MapLibre workers and CSS are built locally under public/vendor/mapcn. Satellite tiles use the existing Esri imagery source with visible attribution. Build map assets with npm run build.
