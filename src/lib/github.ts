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

async function github<Result>(path: string, token?: string, timeout = 8000): Promise<Result> {
  const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'rustle-site',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`GitHub API responded ${response.status}`);
  return response.json() as Promise<Result>;
}

function releaseAssets(files: { name: string; size: number; browser_download_url: string }[]) {
  const assets: Partial<Record<AssetKey, ReleaseAsset>> = {};
  for (const key of Object.keys(matchers) as AssetKey[]) {
    const file = files.find((asset) => matchers[key].test(asset.name));
    if (file) assets[key] = { name: file.name, url: file.browser_download_url, size: file.size };
  }
  return assets;
}

async function releaseFromManifest() {
  const base = `https://github.com/${repo}/releases`;
  const response = await fetch(`${base}/latest/download/release-manifest.json`, {
    headers: { 'User-Agent': 'rustle-site' },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`Release manifest responded ${response.status}`);
  const manifest = await response.json() as {
    schema_version: number; package: string; channel: string; version: string; tag: string;
    artifacts: { name: string; size: number }[];
  };
  const { version, tag, artifacts } = manifest;
  if (manifest.schema_version !== 1 || manifest.package !== 'rustle' || manifest.channel !== 'stable'
      || !/^\d+\.\d+\.\d+$/.test(version) || tag !== `v${version}` || !Array.isArray(artifacts)) {
    throw new Error('Invalid stable release manifest');
  }
  const download = `${base}/download/${tag}`;
  const assets = releaseAssets(artifacts.map(({ name, size }) => {
    if (!/^[\w.-]+$/.test(name) || !Number.isSafeInteger(size) || size <= 0) throw new Error('Invalid release asset');
    return { name, size, browser_download_url: `${download}/${name}` };
  }));
  if (!Object.keys(assets).length) throw new Error('Missing release assets');
  return {
    version, tag, publishedAt: null, pageUrl: `${base}/tag/${tag}`,
    checksumsUrl: `${download}/SHA256SUMS.txt`, manifestUrl: `${download}/release-manifest.json`,
    signatureUrl: `${download}/release-manifest.json.sig`, assets,
  };
}

export async function latestRelease(token?: string) {
  const data = await github<GithubRelease>('/releases/latest', token, 4000).catch((error) => {
    console.warn('GitHub release API failed, trying release manifest:', error.message);
    return null;
  });
  if (!data) return releaseFromManifest();
  if (!data.tag_name || data.draft || data.prerelease) throw new Error('Invalid release');
  const files = data.assets.filter((asset) => asset.state === 'uploaded');
  return {
    version: data.tag_name.replace(/^v/i, ''),
    tag: data.tag_name,
    publishedAt: data.published_at,
    pageUrl: data.html_url,
    checksumsUrl: files.find((asset) => /sha256sums/i.test(asset.name))?.browser_download_url ?? null,
    manifestUrl: files.find((asset) => asset.name === 'release-manifest.json')?.browser_download_url ?? null,
    signatureUrl: files.find((asset) => asset.name === 'release-manifest.json.sig')?.browser_download_url ?? null,
    assets: releaseAssets(files),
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
