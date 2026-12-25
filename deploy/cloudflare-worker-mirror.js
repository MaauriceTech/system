/**
 * Free mirror of the live site for networks that block *.vercel.app.
 *
 * Paste this into a Cloudflare Worker (dash.cloudflare.com → Workers & Pages → Create → Worker).
 * The site then opens at https://<worker-name>.<your-subdomain>.workers.dev
 *   - /api/...  → forwarded to the API on Vercel
 *   - anything else → forwarded to the website on Vercel
 * The browser only ever talks to workers.dev, so a vercel.app block does not matter.
 */
const SITE = 'https://nyeri-errands-connect-gules.vercel.app';
const API = 'https://nyeri-errands-api.vercel.app';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const target = (url.pathname === '/api' || url.pathname.startsWith('/api/') ? API : SITE) + url.pathname + url.search;

    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('origin');
    headers.delete('referer');

    const init = { method: request.method, headers, redirect: 'manual' };
    if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;

    const res = await fetch(target, init);
    const out = new Response(res.body, res);
    // Keep redirects on the mirror address.
    const loc = out.headers.get('location');
    if (loc) out.headers.set('location', loc.replace(SITE, url.origin).replace(API, url.origin));
    return out;
  },
};
