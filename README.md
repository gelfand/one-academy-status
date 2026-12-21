# One Academy: site status

An outside check that https://onechurch.academy answers, and a public page that says so, in Russian and English.

- **The check** (`check.mjs`) runs on GitHub's computers every 5 minutes, or less often when they are busy. The site is "down" after two failed tries 30 seconds apart. If the computer that checks has no internet itself, it gives no verdict.
- **The page** (`page/`) shows whether the site answers now, when it was last checked, and the last ten outages. It never shows an old check as the present: after 30 minutes without one it looks at the site itself, from the visitor's device (a small picture, asked for past every cache), and says what it saw: that the site opens, or that it does not. Only a check from GitHub, which asks the site's database too, says "working".
- **Messages:** one in Telegram when the site stops answering and one when it is back. A message that could not be delivered is sent at the next check. Secrets of this repository: `TG_TOKEN` and `TG_CHAT`. Without them the page still works. Actions → uptime → Run workflow can send one test message.
- **The state** (`data/state.json`) is committed only when the site goes down or comes back, with the last 50 outages.

Tests, with no network: `node --test test/uptime.test.mjs`.

To stop it, switch the workflow off (Actions → uptime → Disable workflow). The page then says that it does not know.
