import crypto from "node:crypto";
import { redis } from "../lib/redis.js";

const IP_LIMIT = 10;
const IP_WINDOW_SECONDS = 600; // 10 minutes
const GLOBAL_DAILY_LIMIT = 50;
const GLOBAL_WINDOW_SECONDS = 86400; // 24 hours

const INCR_WITH_EXPIRE_LUA = `
local c = redis.call('INCR', KEYS[1])
if c == 1 or redis.call('TTL', KEYS[1]) < 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return c
`;

export const redisConfigured = () =>
  Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

export function keyPrefix() {
  const env = process.env.VERCEL_ENV;
  if (env === "production") return "chat:prod";
  if (env === "preview") return "chat:preview";
  return "chat:dev";
}

const hashIp = (ip) => crypto.createHash("sha256").update(String(ip || "unknown")).digest("hex").slice(0, 16);

const utcDay = () => new Date().toISOString().slice(0, 10);

async function incrWithExpiry(key, ttlSeconds) {
  const result = await redis.eval(INCR_WITH_EXPIRE_LUA, [key], [ttlSeconds]);
  return Number(result);
}

// Check and increment per-IP counter first so blocked IPs never burn global quota.
export async function checkRateLimit(ip) {
  const prefix = keyPrefix();
  const ipKey = `${prefix}:ip:${hashIp(ip)}`;
  const ipCount = await incrWithExpiry(ipKey, IP_WINDOW_SECONDS);

  if (ipCount > IP_LIMIT) {
    return {
      allowed: false,
      scope: "ip",
      message: "Too many messages. Wait up to 10 minutes or use local commands (help, projects, skills, contact)."
    };
  }

  const globalKey = `${prefix}:global:${utcDay()}`;
  const globalCount = await incrWithExpiry(globalKey, GLOBAL_WINDOW_SECONDS);

  if (globalCount > GLOBAL_DAILY_LIMIT) {
    return {
      allowed: false,
      scope: "global",
      message: "Daily AI limit reached. Try again tomorrow, or use local commands (help, projects, skills, contact)."
    };
  }

  return { allowed: true };
}
