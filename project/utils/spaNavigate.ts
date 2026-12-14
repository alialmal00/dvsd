import type { NavigateFunction } from 'react-router-dom';

export function isAppPath(url: string): boolean {
  if (!url) return false;
  if (/^(https?:|mailto:|tel:|#)/i.test(url)) return false;
  return url.startsWith('/');
}

export function spaNavigate(navigate: NavigateFunction, url?: string | null) {
  if (!url) return;
  if (isAppPath(url)) {
    navigate(url);
    return;
  }
  window.location.assign(url);
}
