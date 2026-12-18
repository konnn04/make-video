import type { AnchorHTMLAttributes, MouseEvent } from 'react';
import { navigateTo } from '@/lib/router';

export interface AppLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string;
}

export function AppLink({ href, onClick, children, ...rest }: AppLinkProps) {
  const handleClick = (ev: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(ev);
    if (
      ev.defaultPrevented ||
      ev.button !== 0 ||
      ev.metaKey ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.shiftKey ||
      rest.target === '_blank'
    ) {
      return;
    }
    ev.preventDefault();
    navigateTo(href);
  };

  return (
    <a href={href} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
