import { createServer as createHttpServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";

const MAX_WEBHOOK_BODY_BYTES = 1024 * 1024;
const LANGUAGE_KEYBOARD = {
  inline_keyboard: [[
    { text: "O‘zbekcha", callback_data: "language:uz" },
    { text: "Русский", callback_data: "language:ru" },
  ]],
};
const LANGUAGE_TEXTS = {
  uz: "Interfeys tili: o‘zbekcha.",
  ru: "Язык интерфейса: русский.",
};

function readConfig(env = process.env) {
  return {
    token: env.TELEGRAM_BOT_TOKEN || env.BOT_TOKEN || "",
    adminChatIds: new Set(
      (env.TELEGRAM_CHAT_IDS || env.CHAT_ID || "")
        .split(",")
        .map((chatId) => chatId.trim())
        .filter(Boolean),
    ),
    webhookSecret: env.TELEGRAM_WEBHOOK_SECRET || "",
    webhookUrl: env.TELEGRAM_WEBHOOK_URL || "",
  };
}

function constantTimeEqual(actual, expected) {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length
    && timingSafeEqual(actualBytes, expectedBytes);
}

async function readJsonBody(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > MAX_WEBHOOK_BODY_BYTES) {
      throw new RangeError("request body too large");
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function telegramRequest(config, method, body, fetchImpl) {
  const response = await fetchImpl(
    `https://api.telegram.org/bot${config.token}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(`Telegram ${method} request failed`);
  }
}

async function handleTelegramUpdate(update, config, fetchImpl) {
  const message = update?.message;
  const callbackQuery = update?.callback_query;
  const callbackMessage = callbackQuery?.message;
  const chatId = String(message?.chat?.id || callbackMessage?.chat?.id || "");
  if (!chatId || !config.adminChatIds.has(chatId)) return;

  if (callbackQuery) {
    const language = typeof callbackQuery.data === "string" && callbackQuery.data.startsWith("language:")
      ? callbackQuery.data.slice("language:".length)
      : "";
    const text = LANGUAGE_TEXTS[language];
    if (!text || !callbackMessage) return;

    await telegramRequest(
      config,
      "answerCallbackQuery",
      { callback_query_id: callbackQuery.id },
      fetchImpl,
    );
    await telegramRequest(
      config,
      "editMessageText",
      {
        chat_id: chatId,
        message_id: callbackMessage.message_id,
        text,
        reply_markup: LANGUAGE_KEYBOARD,
      },
      fetchImpl,
    );
    return;
  }

  const text = typeof message?.text === "string" ? message.text.trim() : "";
  const command = text.split(/\s+/, 1)[0].split("@", 1)[0];
  if (command === "/start") {
    await telegramRequest(
      config,
      "sendMessage",
      {
        chat_id: chatId,
        text: "Выберите язык интерфейса:",
        reply_markup: LANGUAGE_KEYBOARD,
      },
      fetchImpl,
    );
  }
}

export function createServer({
  config = readConfig(),
  fetchImpl = fetch,
} = {}) {
  return createHttpServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method !== "POST" || req.url !== "/telegram/webhook") {
      sendJson(res, 404, { ok: false, error: "not_found" });
      return;
    }

    if (!config.token || !config.webhookSecret || config.adminChatIds.size === 0) {
      sendJson(res, 503, { ok: false, error: "not_configured" });
      return;
    }

    const suppliedSecret = req.headers["x-telegram-bot-api-secret-token"] || "";
    if (!constantTimeEqual(suppliedSecret, config.webhookSecret)) {
      sendJson(res, 401, { ok: false, error: "unauthorized" });
      return;
    }

    try {
      const update = await readJsonBody(req);
      await handleTelegramUpdate(update, config, fetchImpl);
      sendJson(res, 200, { ok: true });
    } catch (error) {
      if (error instanceof RangeError) {
        sendJson(res, 413, { ok: false, error: "payload_too_large" });
        return;
      }
      console.error("Telegram webhook update failed:", error?.name || "Error");
      sendJson(res, 500, { ok: false, error: "webhook_failed" });
    }
  });
}

export async function registerWebhook({
  config = readConfig(),
  fetchImpl = fetch,
} = {}) {
  if (!config.token || !config.webhookSecret || !config.webhookUrl) {
    throw new Error("Telegram webhook configuration is incomplete");
  }

  const response = await fetchImpl(
    `https://api.telegram.org/bot${config.token}/setWebhook`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: config.webhookUrl,
        secret_token: config.webhookSecret,
        allowed_updates: ["message", "callback_query"],
      }),
    },
  );
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error("Telegram webhook registration failed");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = readConfig();
  const port = Number(process.env.PORT || 5000);
  const server = createServer({ config });
  server.listen(port, () => {
    console.log(`Telegram bot server listening on port ${port}`);
    registerWebhook({ config }).catch((error) => {
      console.error("Telegram webhook setup failed:", error?.name || "Error");
    });
  });
}
