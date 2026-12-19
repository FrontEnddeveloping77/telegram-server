import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";

import { createServer, registerWebhook } from "./server.js";

const config = {
  token: "test-token",
  adminChatIds: new Set(["1001"]),
  webhookSecret: "test-webhook-secret",
  webhookUrl: "https://bot.example.com/telegram/webhook",
};

async function withServer(run, overrides = {}) {
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, ...options, body: JSON.parse(options.body) });
    return { ok: true, json: async () => ({ ok: true }) };
  };
  const server = createServer({
    config: { ...config, ...overrides },
    fetchImpl,
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`, requests);
  } finally {
    server.close();
    await once(server, "close");
  }
}

async function sendUpdate(baseUrl, update, secret = config.webhookSecret) {
  return fetch(`${baseUrl}/telegram/webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": secret,
    },
    body: JSON.stringify(update),
  });
}

test("rejects webhook requests without the Telegram secret", async () => {
  await withServer(async (baseUrl, requests) => {
    const response = await sendUpdate(
      baseUrl,
      { message: { chat: { id: 1001 }, text: "/start" } },
      "wrong-secret",
    );
    assert.equal(response.status, 401);
    assert.equal(requests.length, 0);
  });
});

test("only configured admins can open the language selector", async () => {
  await withServer(async (baseUrl, requests) => {
    const response = await sendUpdate(
      baseUrl,
      { message: { chat: { id: 2002 }, text: "/start" } },
    );
    assert.equal(response.status, 200);
    assert.equal(requests.length, 0);
  });
});

test("starts in Russian and switches the selector between Russian and Uzbek", async () => {
  await withServer(async (baseUrl, requests) => {
    const start = await sendUpdate(baseUrl, {
      message: { chat: { id: 1001 }, text: "/start" },
    });
    assert.equal(start.status, 200);
    assert.equal(requests[0].url.endsWith("/sendMessage"), true);
    assert.equal(requests[0].body.text, "Выберите язык интерфейса:");
    assert.deepEqual(
      requests[0].body.reply_markup.inline_keyboard[0].map((button) => button.callback_data),
      ["language:uz", "language:ru"],
    );

    const uzbek = await sendUpdate(baseUrl, {
      callback_query: {
        id: "callback-uz",
        data: "language:uz",
        message: { message_id: 7, chat: { id: 1001 } },
      },
    });
    assert.equal(uzbek.status, 200);
    assert.equal(requests[1].url.endsWith("/answerCallbackQuery"), true);
    assert.equal(requests[2].url.endsWith("/editMessageText"), true);
    assert.equal(requests[2].body.text, "Interfeys tili: o‘zbekcha.");

    await sendUpdate(baseUrl, {
      callback_query: {
        id: "callback-ru",
        data: "language:ru",
        message: { message_id: 7, chat: { id: 1001 } },
      },
    });
    assert.equal(requests[4].body.text, "Язык интерфейса: русский.");
  });
});

test("ignores commands, ordinary messages and unsupported language callbacks", async () => {
  await withServer(async (baseUrl, requests) => {
    await sendUpdate(baseUrl, {
      message: { chat: { id: 1001 }, text: "/qarz" },
    });
    await sendUpdate(baseUrl, {
      message: { chat: { id: 1001 }, text: "hello" },
    });
    await sendUpdate(baseUrl, {
      callback_query: {
        id: "unsupported",
        data: "admin:report",
        message: { message_id: 7, chat: { id: 1001 } },
      },
    });
    assert.equal(requests.length, 0);
  });
});

test("registers only message and language-callback updates", async () => {
  const requests = [];
  await registerWebhook({
    config,
    fetchImpl: async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body) });
      return { ok: true, json: async () => ({ ok: true }) };
    },
  });
  assert.equal(requests[0].body.url, config.webhookUrl);
  assert.equal(requests[0].body.secret_token, config.webhookSecret);
  assert.deepEqual(requests[0].body.allowed_updates, ["message", "callback_query"]);
});
