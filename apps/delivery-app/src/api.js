import { API_BASE_URL } from './config';
import { getFirebaseAuth } from './firebase';

export async function getAuthToken(forceRefresh = false) {
  const auth = getFirebaseAuth();
  const user = auth && auth.currentUser;
  if (!user) return '';
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return '';
  }
}

export async function apiFetch(path, { method = 'GET', body, token } = {}) {
  const t = token || (await getAuthToken());
  const res = await fetch(`${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`, {
    method,
    headers: {
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(json?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = json?.error?.code || '';
    throw err;
  }
  return json;
}
