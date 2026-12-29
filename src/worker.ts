import { latestRelease, repositoryStats } from './lib/github';

const updateAgent = /^Rustle\/(\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?) \((windows|linux|macos); (x86_64|aarch64|x86|arm); (daily|manual)(?:; (msi|portable|appimage|app|unknown))?\)$/;

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  GITHUB_TOKEN?: string;
  UPDATE_CHECKS?: { writeDataPoint(point: { blobs: string[] }): void };
}

export default {
  async fetch(request: Request, env: Env, ctx: { waitUntil(task: Promise<unknown>): void }) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '');
    const release = path === '/api/release';
    if (!release && path !== '/api/stats') return env.ASSETS.fetch(request);
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });

    if (release) {
      const agent = request.headers.get('User-Agent') ?? '';
      const match = agent.length <= 128 && updateAgent.exec(agent);
      if (match) {
        const [, version, platform, arch, kind, packageKind = 'unknown'] = match;
        try {
          env.UPDATE_CHECKS?.writeDataPoint({ blobs: [kind, platform, arch, version, packageKind] });
        } catch (error) {
          console.warn('Failed to record update check', error);
        }
      }
    }

    const cache = (caches as CacheStorage & { default: Cache }).default;
    const key = new Request(url.origin + path);
    const cached = await cache.match(key);
    if (cached) return cached;

    const historyKey = release ? new Request(`${key.url}?last-success=1`) : null;
    try {
      const data = await (release ? latestRelease : repositoryStats)(env.GITHUB_TOKEN);
      const response = Response.json(data, {
        headers: { 'Cache-Control': `public, max-age=0, s-maxage=${release ? 900 : 3600}` },
      });
      ctx.waitUntil(cache.put(key, response.clone()));
      if (historyKey) {
        ctx.waitUntil(cache.put(historyKey, Response.json(data, {
          headers: { 'Cache-Control': 'public, max-age=604800' },
        })));
      }
      return response;
    } catch (error) {
      console.error(path, error);
      if (historyKey) {
        const previous = await cache.match(historyKey);
        if (previous) {
          return new Response(previous.body, {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
              'X-Rustle-Cache': 'stale',
            },
          });
        }
      }
      return Response.json({ error: 'github_unavailable' }, {
        status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
      });
    }
  },
};
