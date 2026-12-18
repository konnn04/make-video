import { useSyncExternalStore } from 'react';

const NAV_EVENT = 'templatestudio:navigate';

function normalizePath(raw: string): string {
  if (!raw || raw === '/') return '/';
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

/** Base path khi deploy dưới thư mục con (GitHub Pages: /<repo>/). */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

function stripBase(path: string): string {
  return BASE && path.startsWith(BASE) ? path.slice(BASE.length) || '/' : path;
}

function getCurrentRoute(): string {
  if (typeof window === 'undefined') return '/';
  const hash = window.location.hash;
  if (hash.startsWith('#/')) {
    return normalizePath(hash.slice(1));
  }
  return normalizePath(stripBase(window.location.pathname));
}

function subscribeRoute(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('popstate', onStoreChange);
  window.addEventListener('hashchange', onStoreChange);
  window.addEventListener(NAV_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('popstate', onStoreChange);
    window.removeEventListener('hashchange', onStoreChange);
    window.removeEventListener(NAV_EVENT, onStoreChange);
  };
}

export function navigateTo(to: string): void {
  if (typeof window === 'undefined') return;
  const target = normalizePath(to);
  if (getCurrentRoute() === target && !window.location.hash) return;
  window.history.pushState(null, '', BASE + target);
  window.dispatchEvent(new Event(NAV_EVENT));
}

export function useRoutePath(): string {
  return useSyncExternalStore(subscribeRoute, getCurrentRoute, () => '/');
}
