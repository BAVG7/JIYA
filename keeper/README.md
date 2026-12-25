# The keeper

Keeps the Google sign-in alive, so the backup doesn't ask to reconnect every hour. It runs at Cloudflare (free plan), so nobody's computer has to be on.

- **Why it exists:** Google only renews a sign-in for whoever knows this app's client secret, and a public page can't hold a secret.
- **What it keeps:** only that secret, as the Cloudflare secret `GOOGLE_SECRET`. No accounts, no keys of people, no storage, and its logs are off.
- **Where the lasting key is:** on the person's own phone (`driveKey`), never in a backup. It passes through here for a moment each time it is renewed. It is useless without the client secret.
- **What never comes here:** the journal. That goes from the phone straight to that person's own Google Drive.
- **Without it:** the journals ask `/ready` first. If the keeper is gone or has no secret, they sign in the old way, once an hour.

## Putting it online

Only after Jimmy's OK, from this folder: `npx wrangler deploy`, then put its address in `CONFIG.keeper` of all three journals, without a slash at the end.

Jimmy does these himself, because they are about his Google project and a secret:

1. Google Cloud, Google Auth Platform, Audience: "Publish app". In "Testing", Google ends every lasting key after 7 days.
2. Google Auth Platform, Clients, the Jiya client: "Add secret", and copy it.
3. Cloudflare, Workers, `jiya-keeper`, Settings, Variables and Secrets: add a **Secret** called `GOOGLE_SECRET`.

To see if the secret is right without knowing it: send `/start` a made-up code. "gone" means Google accepted the secret, "broken" with `invalid_client` means it didn't.
