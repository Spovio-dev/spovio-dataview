import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { DISPLAY_MODE, modeFromSearch } from '@/lib/displayMode';

/**
 * The address decides the display mode.  The mode is read when the page
 * loads, so an in-app navigation to an address of the other mode (e.g. from
 * ?display=full to a link without it) reloads the page in that mode.
 */
export function DisplayModeGuard() {
  const { search } = useLocation();
  useEffect(() => {
    if (modeFromSearch(search) !== DISPLAY_MODE) window.location.reload();
  }, [search]);
  return null;
}
