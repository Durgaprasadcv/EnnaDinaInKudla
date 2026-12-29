# Character chat backend

A free Cloudflare Worker that answers what players type to the characters. The free plan includes 10,000 Neurons a day;
past that it returns an error until the next day (00:00 UTC) and the game falls back to its built-in Tulu lines. Nothing is billed on the free plan.

1. Create a free Cloudflare account.
2. In this folder: `npx wrangler login`, then `npx wrangler deploy`. It prints the backend's address.
3. In the project root, create `.env.local` with `VITE_CHAT_URL=<that address>` and restart the game.
4. When the game is online, add its address to `ALLOWED_ORIGINS` in `wrangler.toml` and deploy again.

What players type goes to Cloudflare to be answered. This Worker stores none of it. Weather: Open-Meteo. Headlines: The Hindu.
Check: `node tests/chat.check.mjs` from the project root.
