# Character chat backend

A free Cloudflare Worker that answers what players type to the characters. The free plan includes 10,000 Neurons a day;
past that it returns an error until the next day (00:00 UTC) and the game falls back to its built-in Tulu lines. Nothing is billed on the free plan.

1. Create a free Cloudflare account.
2. In this folder: `npx wrangler login`, then `npx wrangler deploy`. It prints the backend's address.
3. In the project root, create `.env.local` with `VITE_CHAT_URL=<that address>` and restart the game.
4. When the game is online, add its address to `ALLOWED_ORIGINS` in `wrangler.toml` and deploy again.
5. For private addresses, such as a phone on your home network, run `npx wrangler secret put EXTRA_ORIGINS` and enter them
   separated by commas. They stay out of the repo and are kept when you deploy.

What players type goes to Cloudflare to be answered. This Worker stores none of it.
Live facts, refreshed every 15 minutes, each optional (chat still works if one is down): weather from Open-Meteo,
headlines from The Hindu (Mangaluru), more local news via a Google News search (Daijiworld, Udayavani and others publish no
feed of their own), trending searches from Google Trends' public feed (Karnataka, else India), and live cricket scores from
ESPNcricinfo's feed. The trends and cricket feeds are public but undocumented, so they may change without notice.

Type in English and characters answer in English with a little Tulu. Type in Tulu, in English letters or Kannada script, and
they answer in simple Tulu in the same script with the English meaning. AI models know Tulu less well than English, so
expect some mistakes; the prompt tells them to use English rather than borrow Kannada words when unsure.
Players can teach: typing `Barpundu [I am coming]` (or `teach: Barpundu = I am coming`) keeps the sentence in their own browser (up to 40) and sends it with
each message; `forget: Barpundu` removes it and `teach:` lists them. For Tulu everyone should get, add it to "Everyday Tulu"
in `worker.js`, and any new words to the list in `src/core/tuluSpeech.ts`.
Check: `node tests/chat.check.mjs` from the project root.
