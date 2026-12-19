# Telegram language selector

The bot is limited to the configured administrator chat IDs. `/start` opens a
Russian-first language selector with Uzbek and Russian buttons. Selecting a
language updates the selector message. Other commands and messages are ignored.

## Environment

- `TELEGRAM_BOT_TOKEN`: token from BotFather. Keep it in the hosting provider's
  environment settings, never in Git.
- `TELEGRAM_CHAT_IDS`: comma-separated allowed administrator Telegram chat IDs.
- `TELEGRAM_WEBHOOK_SECRET`: a private random string used to authenticate
  Telegram webhook requests.
- `TELEGRAM_WEBHOOK_URL`: full public URL ending in `/telegram/webhook`.
- `PORT`: optional; defaults to `5000`.

The website separately needs the same `TELEGRAM_BOT_TOKEN` and
`TELEGRAM_CHAT_IDS` to send debtor photos to Telegram.

Run `npm start` to start the service. When the webhook URL, bot token, and
webhook secret are configured, startup registers the Telegram webhook. Run
`npm test` for the local webhook and language-selector tests.
