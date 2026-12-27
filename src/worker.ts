import { latestRelease, repositoryStats } from './lib/github';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  GITHUB_TOKEN?: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: { waitUntil(task: Promise<unknown>): void }) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '');
    const release = path === '/api/release';
    if (!release && path !== '/api/stats') return env.ASSETS.fetch(request);
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });

    const cache = (caches as CacheStorage & { default: Cache }).default;
    const key = new Request(url.origin + path);
    const cached = await cache.match(key);
    if (cached) return cached;

    try {
      const data = await (release ? latestRelease : repositoryStats)(env.GITHUB_TOKEN);
      const response = Response.json(data, {
        headers: { 'Cache-Control': `public, max-age=0, s-maxage=${release ? 900 : 3600}` },
      });
      ctx.waitUntil(cache.put(key, response.clone()));
      return response;
    } catch (error) {
      console.error(path, error);
      return Response.json({ error: 'github_unavailable' }, {
        status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
      });
    }
  },
};
