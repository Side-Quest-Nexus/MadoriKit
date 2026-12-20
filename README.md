# House Explorer

Walk through a two-level WebGL model, move and rotate furniture, check clearances, import product dimensions and fork saved layouts. Open index.html directly to explore the fictional studio. The demo needs no accounts or API keys.

## Private hosting

The Node service serves one trusted house per hostname. It validates a [Cloudflare Access application token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) on every request. The public repository contains the sample studio only.

1. Use Node 22 or newer. Run `npm ci` and `npm test`.
2. Set up a Cloudflare Access self-hosted application covering the entire hostname, including both POST endpoints. Use an **Allow** policy with specific invited email addresses. Enable [one-time PIN login](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/) for guests without an identity provider. Copy the application's audience tag and your team's short name.
3. Create a mode 600 environment file outside this checkout, for example `/etc/house-explorer.env`. Replace the example values. Omit HOUSE_DIR to host the fictional demo.

```dotenv
SITE_ORIGIN=https://house.example.org
ACCESS_TEAM=example
ACCESS_AUD=replace-with-app-audience
HOUSE_DIR=/srv/private-house
```

4. Run `node --env-file=/etc/house-explorer.env server.cjs` under an unprivileged service account. The process listens on 127.0.0.1 port 47832. Route the protected hostname through a [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) on the same host to `http://127.0.0.1:47832`. Preserve the original Host header. Disable caching for this hostname. Never expose the checkout or private directory through a static file server.
5. Check that an incognito browser sees login, an uninvited user cannot enter, an invited user can walk through both floors and sign out, and a supported retailer link triggers the HTML reader when needed. Reload the service after changing the pack. Revoke Access sessions when removing an invite.

### Private content

Supply a trusted directory containing index.html, plan.js and scene.js along with furnishings.js, surroundings.js and floor-plan.png if referenced by the template. Use the demo template as a starting point. Plan coordinates use feet. Room sizes use inches. The pack contains executable JavaScript and is for the operator only. The server embeds it into the HTML sent to authorized guests. Guests can save a copy. Keep packs, backups, screenshots and secrets outside Git.

### Storage and imports

Layouts are saved in browser storage per sign-in identity and origin. Use Export all and Import JSON to move them from an offline copy or another device. There is no server database. Sign-out does not erase local data. Use separate browser profiles on shared machines.

The HTML reader accepts selected public retailers and checks redirects. Some stores still require a saved page or pasted specs. Photo modeling is off by default. To opt in, set OPENAI_API_KEY in the service environment and VISION_EMAILS to a comma-separated list of authorized users. Only an explicit analysis request sends the photo or its URL and product details to OpenAI. Charges may apply. Keep this list small and configure usage alerts. The service permits one analysis at a time, with no daily spend cap.
