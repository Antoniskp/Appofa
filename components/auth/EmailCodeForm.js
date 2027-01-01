'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { authAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import AlertMessage from '@/components/ui/AlertMessage';

const CODE_LENGTH = 6;
const CODE_TTL_SECONDS = 10 * 60;
const CODE_REQUEST_KEY = 'appofa_email_code_request';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const readCodeRequest = () => {
  try {
    const request = JSON.parse(sessionStorage.getItem(CODE_REQUEST_KEY));
    if (request && EMAIL_PATTERN.test(request.email) && request.expiresAt > Date.now()) return request;
    sessionStorage.removeItem(CODE_REQUEST_KEY);
  } catch {
    // A blocked or stale storage entry should leave the form usable.
  }
  return null;
};

const saveCodeRequest = (request) => {
  try {
    if (request) sessionStorage.setItem(CODE_REQUEST_KEY, JSON.stringify(request));
    else sessionStorage.removeItem(CODE_REQUEST_KEY);
  } catch {
    // Email codes still work when browser storage is unavailable.
  }
};

const errorKeyFor = (err, step) => {
  if (err?.code === 'EMAIL_CODE_EXPIRED') return 'code_expired';
  if (err?.code === 'EMAIL_CODE_TOO_MANY_ATTEMPTS') return 'code_too_many';
  if (err?.code === 'EMAIL_CODE_INVALID') return 'code_invalid';
  if (err?.status === 429) return 'code_wait';
  if (err?.status === 400 && step === 'email') return 'email_invalid';
  return step === 'email' ? 'code_send_failed' : 'code_verify_failed';
};

/**
 * Passwordless sign-in / sign-up in two short steps: email, then the 6-digit code.
 * Works the same for new and returning people; the server creates the account if needed.
 *
 * @param {(result: { isNewUser: boolean, claimedVotes: number }) => void} onSuccess
 * @param {(signingIn: boolean) => void} onPendingChange - true just before the session is created, false if that fails
 * @param {boolean} autoFocus - focus the email field on mount
 * @param {boolean} persistCodeRequest - restore the code step after a page reload
 */
export default function EmailCodeForm({ onSuccess, onPendingChange, autoFocus = false, persistCodeRequest = false }) {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [accepted, setAccepted] = useState(false);
  const { signInWithEmailCode } = useAuth();
  const [codeRequest, setCodeRequest] = useState(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const codeInputRef = useRef(null);
  const emailInputRef = useRef(null);
  const retryAt = codeRequest?.retryAt;
  const enteringCode = Boolean(codeRequest);

  useEffect(() => {
    if (!persistCodeRequest) return;
    const saved = readCodeRequest();
    if (saved) {
      setCodeRequest(saved);
      setEmail(saved.email);
    }
  }, [persistCodeRequest]);

  useEffect(() => {
    const secondsRemaining = () => Math.max(0, Math.ceil(((retryAt || 0) - Date.now()) / 1000));
    const seconds = secondsRemaining();
    setCooldown(seconds);
    if (!seconds) return undefined;
    const timer = setInterval(() => {
      const remaining = secondsRemaining();
      setCooldown(remaining);
      if (!remaining) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);

  useEffect(() => {
    if (enteringCode) codeInputRef.current?.focus();
    else if (autoFocus) emailInputRef.current?.focus();
  }, [enteringCode, autoFocus]);

  const updateCodeRequest = (request) => {
    setCodeRequest(request);
    if (persistCodeRequest) saveCodeRequest(request);
  };

  const sendCode = async () => {
    if (busy || retryAt > Date.now()) return;
    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError(t('email_invalid'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await authAPI.requestEmailCode({ email: trimmedEmail, locale });
      const now = Date.now();
      setEmail(trimmedEmail);
      setCode('');
      updateCodeRequest({
        email: trimmedEmail,
        sent: true,
        retryAt: now + (response?.data?.cooldownSeconds ?? 60) * 1000,
        expiresAt: now + (response?.data?.expiresInSeconds ?? CODE_TTL_SECONDS) * 1000,
      });
    } catch (err) {
      if (err?.status === 429 && err.retryAfter) {
        const now = Date.now();
        const couldHaveCode = err.code === 'EMAIL_CODE_COOLDOWN' || err.code === 'EMAIL_CODE_HOURLY_LIMIT';
        if (codeRequest || couldHaveCode) {
          setEmail(trimmedEmail);
          updateCodeRequest({
            email: trimmedEmail,
            sent: codeRequest?.sent || false,
            retryAt: now + err.retryAfter * 1000,
            expiresAt: codeRequest?.expiresAt ?? now + CODE_TTL_SECONDS * 1000,
          });
        }
      }
      setError(t(errorKeyFor(err, 'email')));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value = code) => {
    if (!accepted || busy || value.length !== CODE_LENGTH) return;
    setBusy(true);
    setError('');
    onPendingChange?.(true);
    try {
      const response = await signInWithEmailCode({ email, code: value, locale, age16Confirmed: accepted, termsVersion: '2027-01' });
      if (persistCodeRequest) saveCodeRequest(null);
      onSuccess?.({
        isNewUser: Boolean(response?.data?.isNewUser),
        claimedVotes: response?.data?.claimedVotes || 0,
      });
    } catch (err) {
      onPendingChange?.(false);
      setError(t(errorKeyFor(err, 'code')));
      if (err?.code === 'EMAIL_CODE_EXPIRED' || err?.code === 'EMAIL_CODE_TOO_MANY_ATTEMPTS') setCode('');
      setBusy(false);
    }
  };

  const handleCodeChange = (event) => {
    const digits = event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    setError('');
    // Pasting or autofilling the full code signs in without an extra tap.
    if (digits.length === CODE_LENGTH) verify(digits);
  };

  if (!enteringCode) {
    return (
      <form
        data-auth-form="email-code"
        className="space-y-3"
        noValidate
        onSubmit={(event) => { event.preventDefault(); sendCode(); }}
      >
        <label htmlFor="email-code-address" className="block text-sm font-medium text-gray-800">{t('code_email_label')}</label>
        <input
          ref={emailInputRef}
          id="email-code-address"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={email}
          disabled={busy}
          onChange={(event) => { setEmail(event.target.value); setError(''); }}
          placeholder="name@example.com"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'email-code-error' : undefined}
          className="block w-full min-h-12 rounded-md border border-gray-300 px-3 py-2 text-base text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {error && <div id="email-code-error"><AlertMessage message={error} /></div>}
        <button
          type="submit"
          disabled={busy}
          className="w-full min-h-12 rounded-md bg-blue-600 px-4 py-2 text-base font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-60"
        >
          {t(busy ? 'code_sending' : 'code_send')}
        </button>
        <p className="text-xs leading-5 text-gray-500">{t('code_new_account_hint')}</p>
      </form>
    );
  }

  return (
    <form
      data-auth-form="email-code-verify"
      className="space-y-3"
      noValidate
      onSubmit={(event) => { event.preventDefault(); verify(); }}
    >
      <p className="text-sm text-gray-700" role="status">{t(codeRequest.sent ? 'code_sent_to' : 'code_enter_existing', { email })}</p>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" required name="ageTerms" className="mt-1" checked={accepted} disabled={busy} onChange={event => setAccepted(event.target.checked)} />
        <span>{t('gdpr_consent_required_prefix')} <Link target="_blank" className="underline" href="/terms">{t('terms_link')}</Link> {t('and')} <Link target="_blank" className="underline" href="/privacy">{t('privacy_link')}</Link></span>
      </label>
      <label htmlFor="email-code-value" className="block text-sm font-medium text-gray-800">{t('code_label')}</label>
      <input
        ref={codeInputRef}
        id="email-code-value"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        value={code}
        disabled={busy}
        onChange={handleCodeChange}
        placeholder="123456"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? 'email-code-verify-error' : 'email-code-spam-hint'}
        className="block w-full min-h-12 rounded-md border border-gray-300 px-3 py-2 text-center text-2xl font-semibold tracking-[0.5em] text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      {error && <div id="email-code-verify-error"><AlertMessage message={error} /></div>}
      <button
        type="submit"
        disabled={!accepted || busy || code.length !== CODE_LENGTH}
        className="w-full min-h-12 rounded-md bg-blue-600 px-4 py-2 text-base font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-60"
      >
        {t(busy ? 'code_verifying' : 'code_verify')}
      </button>
      <p id="email-code-spam-hint" className="text-xs leading-5 text-gray-500">{t('code_check_spam')}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button
          type="button"
          onClick={() => { setAccepted(false); updateCodeRequest(null); setError(''); setCode(''); }}
          disabled={busy}
          className="min-h-11 font-medium text-blue-700 underline disabled:opacity-60"
        >
          {t('code_change_email')}
        </button>
        <button
          type="button"
          onClick={sendCode}
          disabled={busy || cooldown > 0}
          className="min-h-11 font-medium text-blue-700 underline disabled:text-gray-400 disabled:no-underline"
        >
          {cooldown > 0 ? t('code_resend_in', { seconds: cooldown }) : t('code_resend')}
        </button>
      </div>
    </form>
  );
}
