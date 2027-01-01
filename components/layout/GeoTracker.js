'use client';

import { securitySection } from '@/lib/securityVisit';
import { useEffect, useRef, Suspense } from 'react';
import { usePathname } from 'next/navigation';
import { geoAdminAPI } from '@/lib/api/geoAdmin';
import { getGdprConsent } from '@/components/layout/CookieBanner';

const PRODUCT_KEY = 'appofasi_product_visitor_v2';
const VISITOR_LIFETIME = 120 * 24 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const readCookie = (name) => {
  const row = document.cookie
    .split('; ')
    .find((value) => value.startsWith(name + '='));
  if (!row) return null;
  const separatorIndex = row.indexOf('=');
  if (separatorIndex < 0) return null;
  return row.slice(separatorIndex + 1) || null;
};

function newVisitorId() {
  // Never fingerprint a browser or fall back to an IP-derived identifier.
  if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID();
  if (typeof crypto?.getRandomValues !== 'function') return null;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
}

function readVisitor() {
  try {
    const saved = JSON.parse(localStorage.getItem(PRODUCT_KEY));
    return saved && UUID_RE.test(saved.id) ? saved : null;
  } catch {
    return null;
  }
}

function getOrCreateVisitor() {
  const existing = readVisitor();
  if (existing && Number.isFinite(existing.createdAt) && Date.now() >= existing.createdAt &&
      Date.now() - existing.createdAt < VISITOR_LIFETIME) return existing.id;
  const id = newVisitorId();
  if (!id) return null;
  localStorage.setItem(PRODUCT_KEY, JSON.stringify({ id, createdAt: Date.now() }));
  return id;
}

function GeoTrackerInner() {
  const pathname = usePathname();
  const lastProduct = useRef(null);
  const lastVisitor = useRef(null);
  const productQueue = useRef(Promise.resolve());

  // Always-on operational security telemetry stays independent of opt-in.
  useEffect(() => {
    if (!pathname) return;
    const run = async () => {
      try {
        const fallbackLocale = navigator.language?.split('-')[0] || null;
        const locale = readCookie('NEXT_LOCALE') || (['el', 'en', 'ro'].includes(fallbackLocale) ? fallbackLocale : null);
        await geoAdminAPI.trackVisit({ path: securitySection(pathname), locale });
      } catch {
        // Silently ignore telemetry errors.
      }
    };
    run();
  }, [pathname]);

  // A separate optional product event has no URL, IP-derived identity, or
  // fingerprint. Only generate/store a pseudonym AFTER the updated opt-in.
  // The promise chain orders same-tab withdrawal after any in-flight visit.
  useEffect(() => {
    if (!pathname) return;
    function enqueue(task) {
      productQueue.current = productQueue.current.catch(() => {}).then(task).catch(() => {});
    }
    function syncConsent() {
      try {
        if (!getGdprConsent()?.productAnalytics) {
          const saved = readVisitor();
          const id = saved?.id || lastVisitor.current;
          localStorage.removeItem(PRODUCT_KEY);
          lastVisitor.current = null;
          lastProduct.current = null;
          if (id) enqueue(() => geoAdminAPI.revokeProductAnalytics(id));
          return;
        }
        // Admin navigation isn't part of the public product experience.
        if (pathname === '/admin' || pathname.startsWith('/admin/')) {
          lastProduct.current = null;
          return;
        }
        const id = getOrCreateVisitor();
        if (!id) return;
        lastVisitor.current = id;
        const eventKey = id + ':' + pathname;
        if (lastProduct.current === eventKey) return;
        lastProduct.current = eventKey;
        enqueue(() => {
          // Consent may have changed before a queued event is executed.
          if (!getGdprConsent()?.productAnalytics || readVisitor()?.id !== id) return;
          return geoAdminAPI.trackProductVisit(id);
        });
      } catch {
        // Optional analytics must not break navigation or security telemetry.
      }
    }
    function onStorage(event) {
      if (event.key === 'gdpr_consent' || event.key === null) syncConsent();
    }
    syncConsent();
    window.addEventListener('gdpr-consent-updated', syncConsent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('gdpr-consent-updated', syncConsent);
      window.removeEventListener('storage', onStorage);
    };
  }, [pathname]);

  return null;
}

export default function GeoTracker() {
  return (
    <Suspense fallback={null}>
      <GeoTrackerInner />
    </Suspense>
  );
}
