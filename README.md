# Telegram admin bot

This service accepts Telegram webhook updates only from the configured webhook
secret and only responds to the configured administrator chat IDs. On `/start`
it asks for the admin login and password. It has no debt-report or taxi-park
commands; debt photos and details are sent directly by the website.

## Environment

- `TELEGRAM_BOT_TOKEN`: token from BotFather. Keep it in the hosting provider's
  environment settings, never in Git.
- `TELEGRAM_CHAT_IDS`: comma-separated admin Telegram chat IDs.
- `TELEGRAM_ADMIN_LOGIN`: defaults to `ekonom`.
- `TELEGRAM_ADMIN_PASSWORD`: defaults to `ekonom`.
- `TELEGRAM_WEBHOOK_SECRET`: a private random string used to authenticate
  Telegram webhook requests.
- `TELEGRAM_WEBHOOK_URL`: full public URL ending in `/telegram/webhook`.
- `PORT`: optional; defaults to `5000`.

The website also needs the same `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_IDS` to
send debtor photos directly to Telegram. Uploaded photos are kept in memory only
and are not written to disk or a database.

Run `npm start` to start the service. When the webhook URL, bot token, and
webhook secret are configured, startup registers the Telegram webhook. Run
`npm test` for the local webhook/authentication tests.
