export const LIRA_QUIET_STORAGE_KEY = 'radio:lira-quiet:v1';

export const readLiraQuietMode = (): boolean => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(LIRA_QUIET_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

export const saveLiraQuietMode = (quiet: boolean): void => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (quiet) {
      window.localStorage.setItem(LIRA_QUIET_STORAGE_KEY, 'true');
    } else {
      window.localStorage.removeItem(LIRA_QUIET_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode failures.
  }
};
