# The sender

Hands over the notifications of all three journals at the right moment. It runs at Cloudflare (free plan), so nobody's computer has to be on.

- **It can't read them.** The phone writes and locks every message itself, for the next ten days, and only that phone can open it. All messages have about the same size.
- **What it keeps for each phone:** the notification address from Apple or Google, and a list of moments with a locked message for each. Its logs are off. It can see when a phone leaves a new list.
- **The signing key** is made by the sender itself the first time it runs and never leaves Cloudflare. If the Worker or its storage is ever deleted, everyone has to turn notifications on again.
- **Who can use it:** only pages of our own site, only for addresses of Apple and Google, at most 50 phones. A phone is only kept after it really got a first message.
- **The pause:** a phone can also leave messages for `/knock/<its private key>`, which the Shortcuts app calls when someone opens an app they picked. One goes out at most every ten minutes. The sender sees that the link was called, not by which app.
- What the messages say is in the journals: `FROM_JIYA` and `COMES_SAYING`.

## Putting it online

Only after Jimmy's OK, from this folder:

1. `npx wrangler login` (Jimmy signs in himself in the browser)
2. `npx wrangler deploy`
3. Put the address it shows in `CONFIG.sender` of all three journals, without a slash at the end.

## Trying it on a computer

`npx wrangler dev --var "ORIGINS:http://localhost:8801"` and serve the journals from that address with `CONFIG.sender` set to the local sender. Only with made-up data.
