'use client';

import Link from 'next/link';
import { saveReturnTo } from '@/lib/auth-redirect';

/**
 * Returns the user to the current URL or an explicit destination after login.
 */
export default function LoginLink({ children, className, redirectTo, onClick, ...props }) {
  const handleClick = (event) => {
    saveReturnTo(redirectTo);
    if (typeof onClick === 'function') {
      onClick(event);
    }
  };

  return (
    <Link href="/login" onClick={handleClick} className={className} {...props}>
      {children}
    </Link>
  );
}
