export const FEATURED_SITES: readonly { host: string; label: string }[] = [
  { host: 'youtube.com', label: 'YouTube' },
  { host: 'music.youtube.com', label: 'YouTube Music' },
  { host: 'twitch.tv', label: 'Twitch' },
  { host: 'spotify.com', label: 'Spotify' },
  { host: 'netflix.com', label: 'Netflix' },
  { host: 'kick.com', label: 'Kick' },
  { host: 'soundcloud.com', label: 'SoundCloud' },
];

const COLLAPSE_SUBDOMAINS: readonly [RegExp, string][] = [
  [/^(www|m)\./, ''],
  [/^open\.spotify\.com$/, 'spotify.com'],
  [/^play\.spotify\.com$/, 'spotify.com'],
  [/^player\.twitch\.tv$/, 'twitch.tv'],
];

export function extractSiteHost(rawUrl: string | undefined): string {
  if (!rawUrl) return '';
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    let host = url.hostname.toLowerCase();
    for (const [pattern, replacement] of COLLAPSE_SUBDOMAINS) {
      host = host.replace(pattern, replacement);
    }
    return host;
  } catch {
    return '';
  }
}

export function siteDisplayName(host: string): string {
  const known = FEATURED_SITES.find((s) => s.host === host);
  return known ? known.label : host || 'Текущая вкладка';
}
