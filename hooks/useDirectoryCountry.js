'use client';

import { useSyncExternalStore } from 'react';
import { DIRECTORY_COOKIE, directoryCountry } from '@/lib/geo/directoryCountry';

const eventName = 'appofa:directory-country';

function subscribe(notify) {
  window.addEventListener(eventName, notify);
  return () => window.removeEventListener(eventName, notify);
}

function currentCountry() {
  const entry = document.cookie.split('; ').find(item => item.startsWith(DIRECTORY_COOKIE + '='));
  return directoryCountry(entry?.split('=')[1]);
}

export function useDirectoryCountry() {
  return useSyncExternalStore(subscribe, currentCountry, () => 'GR');
}

export function selectDirectoryCountry(value) {
  document.cookie = `${DIRECTORY_COOKIE}=${directoryCountry(value)}; Path=/; Max-Age=31536000; SameSite=Lax`;
  window.dispatchEvent(new Event(eventName));
}
