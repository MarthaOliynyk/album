import crypto from "node:crypto";

const encoder = (value) => Buffer.from(value).toString("base64url");
const decoder = (value) => Buffer.from(value, "base64url").toString();

export function createSession() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not configured");
  const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
  const payload = encoder(JSON.stringify({ role: "admin", expiresAt }));
  const signature = encoder(crypto.createHmac("sha256", secret).update(payload).digest());
  return `${payload}.${signature}`;
}

export function verifySession(request) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) return false;
  const cookies = request.headers.get("cookie") || "";
  const match = cookies.match(/(?:^|;\s*)photo_session=([^;]+)/);
  if (!match) return false;

  const [payload, signature] = decodeURIComponent(match[1]).split(".");
  if (!payload || !signature) return false;
  const expected = encoder(crypto.createHmac("sha256", secret).update(payload).digest());

  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return false;

  try {
    const data = JSON.parse(decoder(payload));
    return data.role === "admin" && data.expiresAt > Date.now();
  } catch {
    return false;
  }
}

export function sessionCookie(request, value = "") {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `photo_session=${value}; Path=/; HttpOnly; SameSite=Strict${secure}; Max-Age=${value ? 43200 : 0}`;
}
