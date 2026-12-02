import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const ANCHOR_HASH_RE = /^#[A-Za-z][A-Za-z0-9_-]*$/;

function scrollToTopInstant() {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
}

interface PrevLocation {
  pathname: string;
  search: string;
  hash: string;
  key: string;
}

/**
 * Resets scroll position to the top of the viewport on route transitions,
 * or scrolls directly to valid section `#anchor` targets while ignoring
 * non-anchor hashes such as Supabase auth callback fragments.
 */
export function ScrollManager() {
  const { pathname, search, hash, key } = useLocation();
  const prevLocationRef = useRef<PrevLocation | null>(null);

  useLayoutEffect(() => {
    const prev = prevLocationRef.current;

    if (prev === null) {
      prevLocationRef.current = { pathname, search, hash, key };
      if (ANCHOR_HASH_RE.test(hash)) {
        const target = document.getElementById(hash.slice(1));
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({
            behavior: 'instant' as ScrollBehavior,
            block: 'start',
          });
        }
      }
      return;
    }

    // Skip StrictMode mount replay when location and key are unchanged
    if (
      pathname === prev.pathname &&
      search === prev.search &&
      hash === prev.hash &&
      key === prev.key
    ) {
      return;
    }

    prevLocationRef.current = { pathname, search, hash, key };

    if (pathname === prev.pathname && hash === prev.hash && search !== prev.search) {
      return;
    }

    if (ANCHOR_HASH_RE.test(hash)) {
      const target = document.getElementById(hash.slice(1));
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({
          behavior: (pathname === prev.pathname ? 'smooth' : 'instant') as ScrollBehavior,
          block: 'start',
        });
      } else {
        scrollToTopInstant();
      }
      return;
    }

    if (!hash) {
      scrollToTopInstant();
    }
  }, [pathname, search, hash, key]);

  return null;
}
