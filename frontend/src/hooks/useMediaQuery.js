import { useEffect, useState } from 'react';

/** Vrai tant que la requête média correspond (suivi en direct). */
export const useMediaQuery = (query) => {
  const get = () =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false;
  const [matches, setMatches] = useState(get);

  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
};

/** Paysage de la tablette (et écrans larges) : ≥ 1024 px, comme `lg:` dans Tailwind. */
export const WIDE_LAYOUT_QUERY = '(min-width: 1024px)';

export default useMediaQuery;
