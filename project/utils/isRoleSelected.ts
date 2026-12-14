const ROLE_OK_KEY = 'azmunik_role_ok';
const NAV_TRY_KEY = 'azmunik_nav_try';
const PANEL_ROLE_KEY = 'azmunik_panel_role';

export const isRoleSelected = (user?: {
  role?: string | null;
  role_selected?: unknown;
} | null): boolean => {
  if (!user) return false;
  const flag = user.role_selected as unknown;
  const selected =
    flag === true ||
    flag === 1 ||
    flag === '1' ||
    flag === 't' ||
    flag === 'true' ||
    flag === 'yes';
  const role = String(user.role || '').trim().toLowerCase();
  if (selected && !!role && role !== 'null' && role !== 'undefined') return true;
  if (selected) return true;
  return false;
};

export const hasRoleOkFlag = (): boolean => {
  try {
    return sessionStorage.getItem(ROLE_OK_KEY) === '1';
  } catch (_) {
    return false;
  }
};

export const markRoleSelected = (role?: string) => {
  try {
    sessionStorage.setItem(ROLE_OK_KEY, '1');
    sessionStorage.removeItem('azmunik_logged_out');
    if (role) {
      sessionStorage.setItem(PANEL_ROLE_KEY, String(role));
      localStorage.setItem(PANEL_ROLE_KEY, String(role));
    }
  } catch (_) {}
};

export const getStoredPanelRole = (): string => {
  try {
    const s = String(sessionStorage.getItem(PANEL_ROLE_KEY) || localStorage.getItem(PANEL_ROLE_KEY) || '').trim().toLowerCase();
    if (s === 'teacher' || s === 'university' || s === 'student') return s;
    return '';
  } catch (_) {
    return '';
  }
};

export const clearRoleSelectedMark = () => {
  try {
    sessionStorage.removeItem(ROLE_OK_KEY);
    sessionStorage.removeItem(NAV_TRY_KEY);
    sessionStorage.removeItem(PANEL_ROLE_KEY);
    localStorage.removeItem(PANEL_ROLE_KEY);
  } catch (_) {}
};

export const consumeAppNavTry = (): boolean => {
  try {
    if (sessionStorage.getItem(NAV_TRY_KEY) === '1') return false;
    sessionStorage.setItem(NAV_TRY_KEY, '1');
    return true;
  } catch (_) {
    return true;
  }
};

export const goToAppHard = () => {
  markRoleSelected();
  window.location.replace('/app');
};

export default isRoleSelected;
