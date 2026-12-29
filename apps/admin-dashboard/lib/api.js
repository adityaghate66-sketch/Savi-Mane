import { getFirebaseAuth } from './firebase';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000/api';

export async function getToken(options) {
  if (typeof window === 'undefined') return '';
  const auth = getFirebaseAuth();
  if (!auth || !auth.currentUser) return '';
  try {
    return await auth.currentUser.getIdToken(options);
  } catch {
    return '';
  }
}

export async function apiFetch(path, { method = 'GET', body, token, forceTokenRefresh = false } = {}) {
  const t = token || (await getToken(forceTokenRefresh ? { forceRefresh: true } : undefined));
  const res = await fetch(`${API_BASE}${path}`, {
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
    const error = new Error(
      json?.error?.message || json?.message || `Request failed (${res.status})`
    );
    error.status = res.status;
    error.code = json?.error?.code || '';
    throw error;
  }
  return json;
}
