# The sender

Sends the two daily notifications of all three journals. It runs at Cloudflare (free plan), so nobody's computer has to be on.

- **What it keeps for each phone:** the notification address from Apple or Google, which journal to open, two times and a time zone. Never a name or anything from a journal. Its logs are off.
- **The signing key** is made by the sender itself the first time it runs and never leaves Cloudflare. If the Worker or its storage is ever deleted, everyone has to turn notifications on again.
- **Who can use it:** only pages of our own site, only for addresses of Apple and Google, at most 50 phones. A phone is only kept after it really got a first message.
- What it says is in `SAYS` in `worker.js`.

## Putting it online

Only after Jimmy's OK, from this folder:

1. `npx wrangler login` (Jimmy signs in himself in the browser)
2. `npx wrangler deploy`
3. Put the address it shows in `CONFIG.sender` of all three journals, without a slash at the end.

## Trying it on a computer

`npx wrangler dev --var "ORIGINS:http://localhost:8801" --var "HOME:http://localhost:8801/JIYA/"` and serve the journals from that address with `CONFIG.sender` set to the local sender. Only with made-up data.
