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
## GIS flow

The Farm Health/GIS flow is currently disabled. The active product flow is focused on role-based account management, crop records, expenses, harvest output, reports and CSV export. GIS modules and demo data are intentionally not part of the build or API.
