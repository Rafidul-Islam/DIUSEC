// Admin session: JWT kept in localStorage. The role is read from the
// backend-signed token payload only — never from user input.
const KEY = "diusec_admin_token";

export function getAdminToken() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token) {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    // private mode etc. — session just won't persist
  }
}

export function clearAdminToken() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

function decodePayload(token) {
  try {
    const [, payload] = token.split(".");
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return null;
  }
}

/** Returns { email, role, exp } from the token, or null if missing/malformed/expired. */
export function getAdminSession() {
  const token = getAdminToken();
  if (!token) return null;
  const payload = decodePayload(token);
  if (!payload) return null;
  if (payload.exp && payload.exp * 1000 < Date.now()) return null;
  if (payload.aud !== "admin") return null;
  return { email: payload.email, role: payload.role, exp: payload.exp };
}
