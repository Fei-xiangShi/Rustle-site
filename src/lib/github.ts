export const repo = 'Fei-xiangShi/Rustle';

const matchers = {
  windowsMsi: /windows.*\.msi$/i,
  windowsExe: /windows.*\.exe$/i,
  macArm: /macos-(arm64|aarch64).*\.dmg$/i,
  macIntel: /macos-(x86_64|x64|intel).*\.dmg$/i,
  linux: /(?:linux.*|rustle-x86_64)\.appimage$/i,
};

export type AssetKey = keyof typeof matchers;
export interface ReleaseAsset {
  name: string;
  url: string;
  size: number | null;
}

interface GithubRelease {
  tag_name: string;
  html_url: string;
  published_at: string;
  draft: boolean;
  prerelease: boolean;
  assets: { name: string; size: number; browser_download_url: string; download_count: number; state: string }[];
}

async function github<Result>(path: string, token?: string): Promise<Result> {
  const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'rustle-site',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`GitHub API responded ${response.status}`);
  return response.json() as Promise<Result>;
}

export async function latestRelease(token?: string) {
  const data = await github<GithubRelease>('/releases/latest', token);
  if (!data.tag_name || data.draft || data.prerelease) throw new Error('Invalid release');
  const files = data.assets.filter((asset) => asset.state === 'uploaded');
  const assets: Partial<Record<AssetKey, ReleaseAsset>> = {};
  for (const key of Object.keys(matchers) as AssetKey[]) {
    const file = files.find((asset) => matchers[key].test(asset.name));
    if (file) assets[key] = { name: file.name, url: file.browser_download_url, size: file.size };
  }
  return {
    version: data.tag_name.replace(/^v/i, ''),
    tag: data.tag_name,
    publishedAt: data.published_at,
    pageUrl: data.html_url,
    checksumsUrl: files.find((asset) => /sha256sums/i.test(asset.name))?.browser_download_url ?? null,
    assets,
  };
}

export type LatestRelease = Awaited<ReturnType<typeof latestRelease>>;

async function countDownloads(token?: string) {
  let total = 0;
  for (let page = 1; ; page++) {
    const releases = await github<GithubRelease[]>(`/releases?per_page=100&page=${page}`, token);
    for (const release of releases) {
      if (release.draft) continue;
      for (const asset of release.assets) {
        if (/\.(msi|exe|dmg|appimage)$/i.test(asset.name)) total += asset.download_count;
      }
    }
    if (releases.length < 100) return total;
  }
}

export async function repositoryStats(token?: string) {
  const [repository, downloads] = await Promise.all([
    github<{ stargazers_count: number }>('', token),
    countDownloads(token),
  ]);
  return { stars: repository.stargazers_count, downloads };
}
