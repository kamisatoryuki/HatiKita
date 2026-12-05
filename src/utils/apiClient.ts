// In-memory unlock session token (never stored in localStorage/sessionStorage)
let sessionToken: string | null = null;
let onLockedHandler: (() => void) | null = null;

export function setSecuritySessionToken(token: string | null): void {
  sessionToken = token;
}

export function getSecuritySessionToken(): string | null {
  return sessionToken;
}

export function registerOnLockedHandler(handler: (() => void) | null): void {
  onLockedHandler = handler;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (sessionToken) {
    headers.set("Authorization", `Bearer ${sessionToken}`);
  }
  const response = await fetch(input, {
    ...init,
    headers,
  });

  if (response.status === 401 && !input.startsWith("/api/security/")) {
    try {
      const cloned = response.clone();
      const body = await cloned.json();
      if (body && body.locked) {
        sessionToken = null;
        if (onLockedHandler) onLockedHandler();
      }
    } catch {
      // ignore non-JSON 401
    }
  }

  return response;
}
