# Farm Health maps

`components/map.tsx` is vendored from [AnmolSaini16/mapcn](https://github.com/AnmolSaini16/mapcn/blob/01c393559190b1c59d41ca7b9c13bb91716c2667/src/registry/map.tsx) at commit `01c393559190b1c59d41ca7b9c13bb91716c2667`, under the adjacent MIT license.

Local adaptations use a relative `cn` import, a locally bundled MapLibre worker, and a loader CSS class for the portal stylesheet. Map and MapControls come from this component. The portal supplies the satellite style, farm boundaries and synthetic image overlay through `farm-map.tsx`.

`src/browser/mapcn.js` lazily loads the React bundle and handles map cleanup when navigating. `npm run build` writes the bundle, stylesheet, worker and license notices to `public/vendor/mapcn` and `dist/vendor/mapcn`.
