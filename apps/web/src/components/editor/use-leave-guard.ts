'use client';

import { useEffect, useRef } from 'react';

/**
 * While `active`, asks before the writer leaves: the browser's own prompt for
 * reloads, closing the tab and outside links, and `onAttempt(href)` for links
 * inside the app (sidebar, breadcrumbs, any Next link), so the page can show
 * its own calm dialog and navigate on confirm.
 */
export function useLeaveGuard(active: boolean, onAttempt: (href: string) => void) {
  const attempt = useRef(onAttempt);
  useEffect(() => {
    attempt.current = onAttempt;
  }, [onAttempt]);

  useEffect(() => {
    if (!active) return;

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers need a value to show their prompt.
      event.returnValue = '';
    };

    // Capture phase on the document runs before React and Next see the click,
    // so preventing it here stops the client side navigation too.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      const anchor = target?.closest<HTMLAnchorElement>('a[href]');
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;
      if (anchor.closest('.ProseMirror, [data-leave-guard="off"]')) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const samePage =
        url.pathname === window.location.pathname && url.search === window.location.search;
      if (samePage) return;

      event.preventDefault();
      attempt.current(`${url.pathname}${url.search}${url.hash}`);
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [active]);
}
