# MadoriKit

Walk through a two-level WebGL model, move and rotate furniture, check clearances, import product dimensions and fork saved layouts. Open index.html directly to explore the fictional studio. The demo needs no accounts or API keys.

## Hosted tool with verified email access

The Node service serves a demo or a private family workspace per hostname. It validates a [Cloudflare Access application token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) on every request. The public repository contains the sample studio only.

1. Use Node 22.13 or newer. Run `npm ci` and `npm test`.
2. Set up a Cloudflare Access self-hosted application for the entire hostname. Enable [one-time PIN login](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/). Use the [all valid emails policy](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/#include-all-valid-emails) with **Allow → Include → Login Methods → One-time PIN**. Use only this policy for the tool. The server trusts Access to verify email ownership. Copy the application audience tag and team short name.
3. Create a mode 600 environment file outside this checkout, for example `/etc/madorikit.env`. Replace the example values. Create the database directory writable only by the service user (mode 700).

```dotenv
SITE_ORIGIN=https://madorikit.example.org
ACCESS_TEAM=example
ACCESS_AUD=replace-with-app-audience
AI_DB=/var/lib/madorikit/approvals.sqlite
```

4. Run `node --env-file=/etc/madorikit.env server.cjs` under an unprivileged service account. The process listens on 127.0.0.1 port 47832. Route the protected hostname through a [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) on the same host to `http://127.0.0.1:47832`. Preserve the original Host header. Disable caching for this hostname. Never expose the checkout or private directory through a static file server.
5. Check that an incognito browser sees login, a new verified email can explore the demo and sign out, an unapproved user cannot analyze a photo, and a supported retailer link triggers the HTML reader when needed. Reload the service after changing the pack. Revoke Access sessions when removing an invite.

### Private content

Leave HOUSE_DIR unset on the public tool. To host a private pack separately, use a different hostname, Access application, audience, service instance and tunnel route. On the same host set PORT=47833 for the private instance and route its tunnel to that port. Restrict the private Access policy to invited emails. Set HOUSE_DIR to the absolute pack directory and HOUSE_EMAILS to the comma-separated guest list. The server refuses to load a private site without a guest list and enforces it on every route. AI approval never grants entry to a private pack.

Supply a trusted directory containing index.html, plan.js and scene.js along with furnishings.js, surroundings.js and floor-plan.png if referenced by the template. Use the demo template as a starting point. Plan coordinates use feet. Room sizes use inches. The pack contains executable JavaScript and is for the operator only. The server embeds it into the HTML sent to authorized guests. Guests can save a copy. Keep packs, backups, screenshots and secrets outside Git.

### Storage and imports

By default layouts are saved in browser storage per sign-in identity and origin. Use Export all and Import JSON to move them from an offline copy or another device. Family mode adds a shared SQLite database. Sign-out does not erase local data. Use separate browser profiles on shared machines.

The HTML reader accepts selected public retailers and checks redirects. Some stores still require a saved page or pasted specs.

### Shared family workspace

Use separate verified sign-ins and set HOUSE_EMAILS to the family members. On a private instance, add the following settings to the protected environment file. Keep the SQLite database on persistent storage and back it up. Use a separate private instance and audience for each family.

```dotenv
FAMILY_DB=/var/lib/madorikit/family.sqlite
FAMILY_ID=household
FAMILY_NAME="Our family"
HOUSE_ID=home
HOUSE_NAME="Main house"
```

Each member can edit all layouts for all houses in the workspace. Add more trusted packs with EXTRA_HOUSES, a JSON array of objects with id, name and dir. House IDs use lowercase letters, numbers and hyphens. Keep family and house IDs stable across deployments. Access to paid tools remains per email.

Open **Family layouts** to switch, fork, restore or import. Selecting a layout is personal to this browser. Changes to layouts, history and product links are shared. Wait for the family save confirmation before leaving. The update notice checks for changes every 15 seconds and on window focus. Load updates to refresh. Concurrent edits of the same layout become separate copies. Each house accepts up to 6 million characters of layout data including history. Export a backup if a save fails. Offline copies stay private until you import their JSON.

### Reviewing AI access

With AI_DB configured, signed-in users can open **Import a product → Build a shape from a photo → Request AI access**. Each request records the verified email, status and time in local SQLite. Repeated clicks preserve the decision. No photo or paid API call is involved in a request. Run these commands as the service user, with the same environment file as the server.

```sh
node --env-file=/etc/madorikit.env approvals.cjs list
node --env-file=/etc/madorikit.env approvals.cjs approve person@example.org
node --env-file=/etc/madorikit.env approvals.cjs deny person@example.org
node --env-file=/etc/madorikit.env approvals.cjs revoke person@example.org
```

Users reload to see approval. Revocation blocks the next call immediately. An operator can approve a previously denied request. Leaving AI_DB unset disables requests and paid calls. Set OPENAI_API_KEY only in the service environment when ready to enable approved accounts. The free retailer reader remains available independently.

Only an explicit photo analysis sends the image or its URL and product details to OpenAI. The operator covers API costs. The service permits one analysis at a time with no daily spend cap. There is no customer billing. Future paid endpoints must use the same approval check.
