import { formatDate, formatSize } from '../lib/format';
import type { AssetKey, LatestRelease, repositoryStats } from '../lib/github';

async function readApi<Result>(path: string): Promise<Result> {
  const response = await fetch(path, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

export async function refreshRelease() {
  const release = await readApi<LatestRelease>('/api/release');
  const date = formatDate(release.publishedAt, document.documentElement.lang);
  document.querySelectorAll<HTMLElement>('[data-version]').forEach((node) => {
    node.textContent = `v${release.version}`;
    node.hidden = false;
  });
  document.querySelector<HTMLAnchorElement>('[data-release-page]')!.href = release.pageUrl;
  const time = document.querySelector<HTMLElement>('[data-release-date]')!;
  time.textContent = date;
  time.parentElement!.hidden = !date;
  const checksums = document.querySelector<HTMLAnchorElement>('[data-checksums]')!;
  checksums.hidden = !release.checksumsUrl;
  checksums.href = release.checksumsUrl ?? release.pageUrl;
  document.querySelectorAll<HTMLAnchorElement>('[data-asset]').forEach((link) => {
    const asset = release.assets[link.dataset.asset as AssetKey];
    link.href = asset?.url ?? release.pageUrl;
    link.querySelector('[data-size]')!.textContent = formatSize(asset?.size);
  });
}

export async function refreshStats() {
  const stats = await readApi<Awaited<ReturnType<typeof repositoryStats>>>('/api/stats');
  const formatter = new Intl.NumberFormat(document.documentElement.lang);
  const container = document.querySelector<HTMLElement>('[data-repo-stats]')!;
  container.querySelector('[data-stars]')!.textContent = formatter.format(stats.stars);
  container.querySelector('[data-downloads]')!.textContent = formatter.format(stats.downloads);
  container.hidden = false;
}
