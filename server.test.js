import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";

import { createServer, registerWebhook } from "./server.js";

const config = {
  token: "test-token",
  adminChatIds: new Set(["1001"]),
  adminLogin: "ekonom",
  adminPassword: "ekonom",
  webhookSecret: "test-webhook-secret",
  webhookUrl: "https://bot.example.com/telegram/webhook",
};

async function withServer(run, overrides = {}) {
  const sentMessages = [];
  const fetchImpl = async (_url, options) => {
    sentMessages.push(JSON.parse(options.body));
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
    await run(`http://127.0.0.1:${address.port}`, sentMessages);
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
  await withServer(async (baseUrl, sentMessages) => {
    const response = await sendUpdate(
      baseUrl,
      { message: { chat: { id: 1001 }, text: "/start" } },
      "wrong-secret",
    );
    assert.equal(response.status, 401);
    assert.equal(sentMessages.length, 0);
  });
});

test("only configured admins can start the login flow", async () => {
  await withServer(async (baseUrl, sentMessages) => {
    const response = await sendUpdate(
      baseUrl,
      { message: { chat: { id: 2002 }, text: "/start" } },
    );
    assert.equal(response.status, 200);
    assert.equal(sentMessages.length, 0);
  });
});

test("asks for login and password, but exposes no bot commands", async () => {
  await withServer(async (baseUrl, sentMessages) => {
    const start = await sendUpdate(
      baseUrl,
      { message: { chat: { id: 1001 }, text: "/start" } },
    );
    assert.equal(start.status, 200);
    assert.equal(sentMessages[0].text, "Введите логин:");

    await sendUpdate(baseUrl, {
      message: {
        chat: { id: 1001 },
        text: "ekonom",
        reply_to_message: { from: { is_bot: true }, text: "Введите логин:" },
      },
    });
    assert.equal(sentMessages[1].text, "Введите пароль:");

    await sendUpdate(baseUrl, {
      message: {
        chat: { id: 1001 },
        text: "ekonom",
        reply_to_message: { from: { is_bot: true }, text: "Введите пароль:" },
      },
    });
    assert.match(sentMessages[2].text, /Доступ администратора подтверждён/);

    await sendUpdate(baseUrl, {
      message: { chat: { id: 1001 }, text: "/qarz" },
    });
    assert.equal(sentMessages.length, 3);
  });
});

test("registers the private webhook secret with Telegram", async () => {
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
  assert.deepEqual(requests[0].body.allowed_updates, ["message"]);
});
