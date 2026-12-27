import { RELEASES_URL } from '~/config/site';
import { latestRelease, type AssetKey, type ReleaseAsset } from './github';

export interface ReleaseInfo {
  version: string | null;
  publishedAt: string | null;
  pageUrl: string;
  checksumsUrl: string | null;
  assets: Record<AssetKey, ReleaseAsset>;
}

async function load(): Promise<ReleaseInfo> {
  const release = await latestRelease(process.env.GITHUB_TOKEN).catch((error) => {
    console.warn('[release] using latest links:', error.message);
    return null;
  });
  const pageUrl = release?.pageUrl ?? RELEASES_URL;
  function asset(key: AssetKey, name = ''): ReleaseAsset {
    return release?.assets[key] ?? {
      name, size: null, url: !release && name ? `${RELEASES_URL}/download/${name}` : pageUrl,
    };
  }
  return {
    version: release?.version ?? null,
    publishedAt: release?.publishedAt ?? null,
    pageUrl,
    checksumsUrl: release?.checksumsUrl ?? null,
    assets: {
      windowsMsi: asset('windowsMsi'),
      windowsExe: asset('windowsExe', 'rustle-windows-x86_64.exe'),
      macArm: asset('macArm', 'rustle-macos-arm64.dmg'),
      macIntel: asset('macIntel', 'rustle-macos-x86_64.dmg'),
      linux: asset('linux', 'rustle-x86_64.AppImage'),
    },
  };
}

let cached: Promise<ReleaseInfo> | undefined;

export function getRelease(): Promise<ReleaseInfo> {
  return cached ??= load();
}
