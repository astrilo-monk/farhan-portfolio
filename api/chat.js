import { clientIp } from "../server/blogAuth.js";
import { checkRateLimit, redisConfigured } from "../server/chatLimit.js";
import { buildSystemPrompt } from "../server/chatPrompt.js";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "openai/gpt-oss-120b";
const USER_MAX_CHARS = 500;
const ASSISTANT_HISTORY_MAX_CHARS = 600;
const MAX_HISTORY = 6;
const MAX_COMPLETION_TOKENS = 600; // leaves headroom for low reasoning + 2-4 sentence reply
const REQUEST_TIMEOUT_MS = 25000;

const BUSY_MESSAGE =
  "The AI is busy, try again in a minute. Local commands (help, projects, skills, contact) still work.";
const GENERIC_ERROR = "Something went wrong. Please try again.";

function parseBody(raw) {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return typeof raw === "object" ? raw : null;
}

function validateInput(body) {
  if (!body || typeof body !== "object") {
    return { error: "Invalid request body." };
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return { error: "Enter a message first." };
  }
  if (message.length > USER_MAX_CHARS) {
    return { error: `Message is too long (max ${USER_MAX_CHARS} characters).` };
  }

  const rawHistory = body.history === undefined ? [] : body.history;
  if (!Array.isArray(rawHistory)) {
    return { error: "Invalid conversation history." };
  }

  const history = [];
  for (const item of rawHistory.slice(-MAX_HISTORY)) {
    if (!item || typeof item !== "object") {
      return { error: "Invalid conversation history." };
    }
    if (item.role !== "user" && item.role !== "assistant") {
      return { error: "History entries must use user or assistant roles only." };
    }
    if (typeof item.content !== "string") {
      return { error: "Invalid conversation history." };
    }

    const text = item.content.trim();
    if (!text) continue;

    if (item.role === "user") {
      if (text.length > USER_MAX_CHARS) {
        return { error: `User history message exceeds ${USER_MAX_CHARS} characters.` };
      }
      history.push({ role: "user", content: text });
    } else {
      // Trim long assistant history instead of rejecting it.
      const trimmed =
        text.length > ASSISTANT_HISTORY_MAX_CHARS ? `${text.slice(0, ASSISTANT_HISTORY_MAX_CHARS).trim()}...` : text;
      history.push({ role: "assistant", content: trimmed });
    }
  }

  return { message, history };
}

function writeEvent(res, payload) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

// POST /api/chat { message, history? } -> SSE stream of { t }, { done: true }, or { error }
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  const body = parseBody(req.body);
  const input = validateInput(body);
  if (input.error) {
    return res.status(400).json({ error: input.error });
  }

  if (!redisConfigured()) {
    return res.status(503).json({ error: "Chat is unavailable right now." });
  }

  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "Chat is not set up yet." });
  }

  const ip = clientIp(req);
  try {
    const limit = await checkRateLimit(ip);
    if (!limit.allowed) {
      return res.status(429).json({ error: limit.message });
    }
  } catch (error) {
    console.error("Chat rate limit error:", error instanceof Error ? error.message : "unknown");
    return res.status(503).json({ error: "Chat is unavailable right now." });
  }

  const model = (process.env.LLM_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const messages = [
    { role: "system", content: buildSystemPrompt() },
    ...input.history,
    { role: "user", content: input.message }
  ];

  const controller = new AbortController();
  let timedOut = false;
  let clientClosed = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const onClose = () => {
    if (!res.writableEnded) {
      clientClosed = true;
      controller.abort();
    }
  };
  res.on("close", onClose);

  let upstream;
  try {
    upstream = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        reasoning_effort: "low",
        include_reasoning: false,
        max_completion_tokens: MAX_COMPLETION_TOKENS,
        temperature: 0.3
      }),
      signal: controller.signal
    });
  } catch (error) {
    clearTimeout(timer);
    res.off?.("close", onClose);
    if (clientClosed) return;
    if (timedOut) return res.status(504).json({ error: "The AI took too long to respond. Try again." });
    console.error("Chat upstream error:", error instanceof Error ? error.message : "unknown");
    return res.status(502).json({ error: GENERIC_ERROR });
  }

  if (!upstream.ok) {
    clearTimeout(timer);
    res.off?.("close", onClose);
    if (upstream.status === 429) {
      return res.status(429).json({ error: BUSY_MESSAGE });
    }
    console.error("Chat upstream status:", upstream.status);
    return res.status(502).json({ error: GENERIC_ERROR });
  }

  if (!upstream.body) {
    clearTimeout(timer);
    res.off?.("close", onClose);
    return res.status(502).json({ error: GENERIC_ERROR });
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sawDone = false;
  let upstreamError = false;

  const processLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(":") || !line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data) return;
    if (data === "[DONE]") {
      sawDone = true;
      return;
    }
    try {
      const parsed = JSON.parse(data);
      if (parsed?.error) {
        upstreamError = true;
        return;
      }
      // Only forward visible content; never forward reasoning fields.
      const token = parsed?.choices?.[0]?.delta?.content;
      if (typeof token === "string" && token.length > 0) {
        writeEvent(res, { t: token });
      }
    } catch {
      // Ignore malformed keep-alive or partial chunk JSON.
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        processLine(rawLine);
        if (sawDone || upstreamError) break;
      }

      if (sawDone || upstreamError) break;
    }

    if (!sawDone && !upstreamError && buffer.trim()) {
      processLine(buffer);
    }

    if (clientClosed) return;

    if (upstreamError || !sawDone) {
      writeEvent(res, { error: "The reply was interrupted. Try again." });
    } else {
      writeEvent(res, { done: true });
    }
  } catch (error) {
    if (!clientClosed) {
      if (timedOut) {
        writeEvent(res, { error: "The AI took too long to finish. Try again." });
      } else {
        console.error("Chat stream error:", error instanceof Error ? error.message : "unknown");
        writeEvent(res, { error: "The reply was interrupted. Try again." });
      }
    }
  } finally {
    clearTimeout(timer);
    res.off?.("close", onClose);
    try {
      await reader.cancel();
    } catch {
      // reader already closed
    }
    if (!res.writableEnded) res.end();
  }
}
