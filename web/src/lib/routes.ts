import { useEffect, useState } from 'react';

export type Route = { view: 'home' } | { view: 'new' } | { view: 'case' | 'edit'; id: string };

export const paths = {
  home: '#/',
  newCase: '#/new',
  case: (id: string) => `#/cases/${id}`,
  editCase: (id: string) => `#/cases/${id}/edit`,
};

function parseRoute(hash: string): Route {
  const [section, id, action] = hash.replace(/^#\/?/, '').split('/');
  if (section === 'new') return { view: 'new' };
  if (section === 'cases' && id) return { view: action === 'edit' ? 'edit' : 'case', id };
  return { view: 'home' };
}

export const goTo = (path: string): void => {
  window.location.hash = path;
};

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseRoute(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  return route;
}
