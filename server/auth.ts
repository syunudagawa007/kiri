import crypto from "node:crypto";
import { OAuth2Client } from "google-auth-library";

const ALLOWED_DOMAIN = "kekkyoku.com";
export const SESSION_COOKIE = "kiri_session";
export const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return secret;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("hex");
}

export type SessionUser = { email: string; name?: string };

export function createSessionToken(user: SessionUser): string {
  const payload = JSON.stringify({ ...user, exp: Date.now() + SESSION_MAX_AGE_MS });
  const encoded = Buffer.from(payload).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function verifySessionToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const expected = sign(encoded);
  if (expected.length !== signature.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf-8"));
    if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
    if (typeof payload.email !== "string" || !payload.email.endsWith(`@${ALLOWED_DOMAIN}`)) return null;
    return { email: payload.email, name: payload.name };
  } catch {
    return null;
  }
}

export async function verifyGoogleIdToken(idToken: string): Promise<SessionUser | null> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error("GOOGLE_CLIENT_ID is not set");

  const ticket = await googleClient.verifyIdToken({ idToken, audience: clientId });
  const payload = ticket.getPayload();
  if (!payload?.email || !payload.email_verified) return null;
  if (!payload.email.endsWith(`@${ALLOWED_DOMAIN}`)) return null;

  return { email: payload.email, name: payload.name };
}
