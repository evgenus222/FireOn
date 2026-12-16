# FIREON Telegram bot

Standalone Telegram bot for server applications and support. It runs as a Cloudflare Worker and stores applications in Cloudflare D1.

## Features
- Player menu: apply, ask a question, server info.
- Four-step application form: Minecraft nickname, about yourself, attitude to social play, referral source.
- Admin inbox with statuses: new, under review, approved, rejected.
- Admin search: `/find nickname`.
- Applicant cards with approve/reject/review/reply actions.
- Replies from admins are delivered to the applicant in Telegram.
- Duplicate active applications are blocked.

## Deploy
1. Create a Cloudflare Worker and a D1 database named `fireon-applications`.
2. Run `schema.sql` against the D1 database.
3. Replace `database_id` in `wrangler.toml` with the ID from Cloudflare.
4. Add Worker secrets/variables:
   - `BOT_TOKEN` — token from @BotFather (never commit it).
   - `ADMIN_IDS` — comma-separated Telegram numeric user IDs.
   - `WEBHOOK_SECRET` — a long random string used to protect the webhook.
5. Deploy the Worker. Open its URL in a browser; it should show that the bot is running.
6. Send `/id` to @Fire0n_bot to learn your numeric Telegram ID. Add it to `ADMIN_IDS`, then redeploy.
7. Set Telegram webhook (replace placeholders):
   ```bash
   curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
     -d "url=<WORKER_URL>" \
     -d "secret_token=<WEBHOOK_SECRET>"
   ```
8. Open @Fire0n_bot and send `/start`. Admins use `/admin`.

## Notes
- Keep the bot token only in Cloudflare secrets. Never put it in this repository or share it in chat.
- Free-tier quotas and uptime limits are controlled by Cloudflare and may change.
- This is an initial implementation; test the complete application and reply flow before announcing it to players.


<!-- Cloudflare first-build trigger: configuration is maintained in this directory. -->
