# yamu.taxi Driver

A mobile browser prototype for accepting and completing cash taxi trips in Uva Province.

Open `index.html` or serve this folder with `python3 -m http.server`. Choose Ravi's sample account and verify with **123456**. Go online, load a sample request, accept the timed offer, and mark arrival. Use **Demo controls** to reveal the sample rider PIN. Mark the stop if one is booked, mark drop-off, confirm cash, and review earnings. To try document submission and review, sign out from **Account** and sign in as Nuwan.

All assets are bundled in this folder. Availability, verification, navigation and cash collection are simulated. To share a demo trip with the Rider and Dispatch projects, serve all three folders on the same origin and use tabs in the same browser.


## Product design

The workspace’s `design-prototypes/` directory is the source for screens, SVGs,
colors and interaction motion. Update the prototype before changing a design.
Run `node design-prototypes/sync-assets.mjs` from the shared workspace when
updating its assets and commit the regenerated files with the app changes.
