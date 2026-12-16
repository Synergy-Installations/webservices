import crypto from "node:crypto";
import { isIP } from "node:net";

/**
 * One value per sender. An IPv6 connection owns a whole /64 network, so only
 * the first four groups count; an IPv4 address counts completely.
 */
export function normalizeIp(raw: string): string | null {
  const ip = raw.trim().toLowerCase().split("%")[0];
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip)?.[1];
  if (mapped && isIP(mapped) === 4) return mapped;

  const version = isIP(ip);
  if (version === 4) return ip;
  if (version !== 6) return null;

  const [head, tail] = ip.split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(":") : [];
    // A trailing IPv4 part stands for two groups.
    const restLength = rest.length + (rest.at(-1)?.includes(".") ? 1 : 0);
    groups.push(...Array(8 - groups.length - restLength).fill("0"), ...rest);
  }
  const network = groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16));
  return `${network.join(":")}::/64`;
}

/** The sender's address as Vercel reports it, or null if it is unknown. */
export function senderFromHeaders(headers: Headers): string | null {
  const raw =
    headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0];
  return raw ? normalizeIp(raw) : null;
}

/** Only if no secret is configured; then every instance counts on its own. */
const fallbackSalt = crypto.randomBytes(32).toString("hex");

function salt(): string {
  return (
    process.env.RATE_LIMIT_SALT ||
    process.env.UPLOAD_TOKEN_SECRET ||
    fallbackSalt
  );
}

/**
 * Salted hash of a sender for one route and one window. The window is part of
 * the hash, so entries of the same sender cannot be linked over time.
 */
export function hashSender(
  sender: string,
  route: string,
  windowStart: number
): string {
  return crypto
    .createHmac("sha256", salt())
    .update(`rate-limit|${route}|${windowStart}|${sender}`)
    .digest("hex")
    .slice(0, 40);
}
