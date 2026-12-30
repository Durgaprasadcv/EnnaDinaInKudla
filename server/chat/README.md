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
each message; teaching it again corrects it, `forget: Barpundu` removes it and `teach:` lists them. When full, the oldest makes room. For Tulu everyone should get, add it on
`/review`, and any new words to the list in `src/core/tuluSpeech.ts`.
When Tulu is spoken or asked about, the AI also gets a short grammar guide (`GRAMMAR` in `worker.js`) and the words that fit
from `src/core/tuluWords.ts`, which the voice uses too. Both build on the MIT-licensed
https://github.com/Jayantha1028/Tulu-translator. What the owner approved comes first. The owner corrects the words and their Kannada letters on `/review`.

## Shared vocabulary

After teaching a sentence, a player can tap "Share with everyone". It waits, without a name, until the owner approves it at
`<backend address>/review`; then every character uses it. Until then any
player can remove it with `forget:`; approved ones only the owner changes. The same Tulu may be listed with several meanings;
the page points those out. The owner can also add sentences there, correct or delete approved ones, and block
more words. Common bad words are always refused (`src/core/badWords.ts`), in chat, teaching, sharing and the AI's answers.

To set it up, in this folder: `npx wrangler d1 create kudla-words`, put the id it prints in `wrangler.toml`, run
`npx wrangler d1 execute kudla-words --remote --file schema.sql`, then the same with `seed.sql` (the game's own Tulu, so it can
be corrected on `/review`; new game lines need a line there too), set a password of 12 or more characters with
`npx wrangler secret put OWNER_KEY`, then deploy. Without it, chat works as before and sharing says it is not ready.

Check: `node tests/chat.check.mjs` from the project root.

## Playing together

Two players with the same invite link (`#ride=<code>`) see each other. `room.js` passes positions and names from one to the
other and stores nothing; it is a Cloudflare Durable Object (free plan), created by the first deploy with the settings in
`wrangler.toml`. The game connects to the chat backend's address, or to `VITE_ROOM_URL` when that is set, for trying it out
with `npx wrangler dev`. A player sends at most ten positions a second, and one every two seconds while standing still.
