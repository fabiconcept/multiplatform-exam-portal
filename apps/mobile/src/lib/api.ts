import { createApiClient, DEFAULT_API_BASE } from '@exam-portal/api-client';

const baseUrl = process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_BASE;

let token: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setApiToken(next: string | null) {
  token = next;
}

export function getApiToken(): string | null {
  return token;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export const api = createApiClient({
  baseUrl,
  getToken: () => token,
  onUnauthorized: () => {
    unauthorizedHandler?.();
  },
});

export { ApiError } from '@exam-portal/api-client';
