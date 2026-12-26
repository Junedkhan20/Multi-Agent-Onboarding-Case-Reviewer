import { useEffect, useState } from 'react';

export type Route = { view: 'home' } | { view: 'new' } | { view: 'case' | 'edit'; id: string };

export const paths = {
  home: '/',
  newCase: '/new',
  case: (id: string) => `/cases/${id}`,
  editCase: (id: string) => `/cases/${id}/edit`,
};

function parseRoute(path: string): Route {
  const [section, id, action] = path.replace(/^\//, '').split('/');
  if (section === 'new') return { view: 'new' };
  if (section === 'cases' && id) return { view: action === 'edit' ? 'edit' : 'case', id };
  return { view: 'home' };
}

/** Opens a page without reloading. Listeners hear `popstate`, exactly as with the Back button. */
export function goTo(path: string): void {
  if (path !== window.location.pathname) window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** Lets plain links work inside the app. New-tab clicks and outside links are left to the browser. */
function followLink(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (!link?.href || link.target || link.hasAttribute('download') || link.origin !== window.location.origin) return;
  event.preventDefault();
  goTo(link.pathname);
}

/** Addresses used to look like "/#/cases/1". Old bookmarks still open the right page. */
function currentRoute(): Route {
  const { hash, pathname } = window.location;
  if (hash.startsWith('#/')) window.history.replaceState(null, '', hash.slice(1));
  return parseRoute(hash.startsWith('#/') ? hash.slice(1) : pathname);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const onNavigate = () => {
      setRoute(currentRoute());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('popstate', onNavigate);
    document.addEventListener('click', followLink);
    return () => {
      window.removeEventListener('popstate', onNavigate);
      document.removeEventListener('click', followLink);
    };
  }, []);
  return route;
}
