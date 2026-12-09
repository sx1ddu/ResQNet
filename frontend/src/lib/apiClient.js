import axios from 'axios';
import { normaliseApiError } from './errorHandling.js';

function resolveBaseUrl() {
  const raw = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';
  if (raw.endsWith('/api')) return `${raw}/v1`;
  return raw;
}

export const API_V1_BASE_URL = resolveBaseUrl();
export const SOCKET_ORIGIN = API_V1_BASE_URL.replace(/\/api(\/v1)?\/?$/, '');

const rawAxios = axios.create({
  baseURL: API_V1_BASE_URL,
  timeout: 15000,
  withCredentials: true,
});

let accessToken = null;
let onAuthCleared = () => {};
let onTokenUpdated = () => {};
let onServerDemoDetected = () => {};
let inFlightRefresh = null;

const refreshChannel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('resqnet-auth-refresh') : null;

if (refreshChannel) {
  refreshChannel.onmessage = (event) => {
    if (event.data?.type === 'TOKEN_UPDATED' && event.data.accessToken) {
      accessToken = event.data.accessToken;
      onTokenUpdated(accessToken, event.data.user || null);
    } else if (event.data?.type === 'AUTH_CLEARED') {
      accessToken = null;
      onAuthCleared(event.data.reason || 'logged_out');
    }
  };
}

export function getAccessToken() {
  return accessToken;
}

export function setAccessToken(token) {
  accessToken = token || null;
}

export function setAuthCallbacks({ onClear, onUpdate, onDemo }) {
  if (onClear) onAuthCleared = onClear;
  if (onUpdate) onTokenUpdated = onUpdate;
  if (onDemo) onServerDemoDetected = onDemo;
}

rawAxios.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

async function runLockedRefresh() {
  const executeRefresh = async () => {
    try {
      const res = await rawAxios.post('/auth/refresh');
      if (res.headers?.['x-resqnet-demo'] === 'true') {
        onServerDemoDetected(true);
      }
      const data = res.data?.data ?? res.data;
      accessToken = data.accessToken;
      onTokenUpdated(accessToken, data.user || null);
      refreshChannel?.postMessage({ type: 'TOKEN_UPDATED', accessToken, user: data.user || null });
      return data;
    } catch (err) {
      const apiErr = normaliseApiError(err);
      if (apiErr.status === 409 && apiErr.code === 'REFRESH_RACE') {
        // Another tab rotated the cookie a moment ago; retry once with the new cookie.
        await new Promise((r) => setTimeout(r, 200));
        try {
          const retryRes = await rawAxios.post('/auth/refresh');
          const retryData = retryRes.data?.data ?? retryRes.data;
          accessToken = retryData.accessToken;
          onTokenUpdated(accessToken, retryData.user || null);
          refreshChannel?.postMessage({ type: 'TOKEN_UPDATED', accessToken, user: retryData.user || null });
          return retryData;
        } catch (retryErr) {
          const retryApiErr = normaliseApiError(retryErr);
          if (retryApiErr.status === 401 || retryApiErr.status === 403) {
            accessToken = null;
            onAuthCleared(retryApiErr.code);
            refreshChannel?.postMessage({ type: 'AUTH_CLEARED', reason: retryApiErr.code });
          }
          throw retryApiErr;
        }
      }
      // Logout ONLY on 401/403 (never on 5xx/network outage, F-11)
      if (apiErr.status === 401 || apiErr.status === 403) {
        accessToken = null;
        onAuthCleared(apiErr.code);
        refreshChannel?.postMessage({ type: 'AUTH_CLEARED', reason: apiErr.code });
      }
      throw apiErr;
    }
  };

  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request('rq-refresh', executeRefresh);
  }
  return executeRefresh();
}

export function refreshAccessToken() {
  if (!inFlightRefresh) {
    inFlightRefresh = runLockedRefresh().finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

rawAxios.interceptors.response.use(
  (res) => {
    if (res.headers?.['x-resqnet-demo'] === 'true') {
      onServerDemoDetected(true);
    }
    return res;
  },
  async (err) => {
    const original = err.config;
    const status = err.response?.status;
    const isAuthRefresh = original?.url?.includes('/auth/refresh');
    const isLoginOrReg = original?.url?.includes('/auth/login') || original?.url?.includes('/auth/register');

    if (status === 401 && original && !original._retry && !isAuthRefresh && !isLoginOrReg) {
      original._retry = true;
      try {
        await refreshAccessToken();
        return rawAxios(original);
      } catch (refreshErr) {
        return Promise.reject(normaliseApiError(refreshErr));
      }
    }

    return Promise.reject(normaliseApiError(err));
  }
);

function unwrap(res) {
  return res.data;
}

export const apiClient = {
  raw: rawAxios,
  get: (url, config) => rawAxios.get(url, config).then(unwrap),
  post: (url, data, config) => rawAxios.post(url, data, config).then(unwrap),
  put: (url, data, config) => rawAxios.put(url, data, config).then(unwrap),
  patch: (url, data, config) => rawAxios.patch(url, data, config).then(unwrap),
  delete: (url, config) => rawAxios.delete(url, config).then(unwrap),
};
