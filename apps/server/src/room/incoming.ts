// What has to be waited for before a room is called: the hash of a player token. Web Crypto hashes only asynchronously
// and a room must not wait (ADR-0002), so its callers do.
import { type ClientMessage, parseClientMessage } from '@game/protocol';

type Hello = Extract<ClientMessage, { type: 'hello' }>;
// A message as a room takes it: the token of `hello` is already its hash.
export type Incoming = Exclude<ClientMessage, Hello> | (Omit<Hello, 'token'> & { tokenHash: string | null });

// null: not a message of the protocol.
export async function incoming(data: unknown): Promise<Incoming | null> {
  const message = typeof data === 'string' ? parseClientMessage(data) : null;
  if (message?.type !== 'hello') return message;
  const { token, ...hello } = message;
  return { ...hello, tokenHash: token === null ? null : await hashToken(token) };
}

// 32 random bytes, base64url (ADR-0004).
export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
