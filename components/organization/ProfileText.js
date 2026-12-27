import { Fragment } from 'react';

export function webUrl(value) {
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url;
  } catch {
    return null;
  }
}

export default function ProfileText({ text }) {
  return text.split(/(https?:\/\/[^\s<>"'«»]+)/giu).map((part, index) => {
    if (index % 2 === 0) return part;
    const href = part.replace(/[.,;:!?·…]+$/u, '').replace(/\)$/, end => part.includes('(') ? end : '');
    const url = webUrl(href);
    if (!url) return part;
    return (
      <Fragment key={index}>
        <a href={url.href} target="_blank" rel="noopener noreferrer" title={url.href}
          className="font-medium text-blue-600 underline underline-offset-2 hover:text-copper">
          {url.hostname}<span aria-hidden="true"> ↗</span>
        </a>
        {part.slice(href.length)}
      </Fragment>
    );
  });
}
