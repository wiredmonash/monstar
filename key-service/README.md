# Key service

MonSTAR encrypts a student's marks in their browser and stores only the encrypted text. This [Cloudflare Worker](https://developers.cloudflare.com/workers/) gives the browser the key.

It runs in a Cloudflare account that only the maintainer, [@jenul-ferdinand](https://github.com/jenul-ferdinand), can sign in to. Nobody else can open the marks:

|                                      | Has the encrypted marks | Can make the key |
| ------------------------------------ | ----------------------- | ---------------- |
| Someone who breaks into the database | Yes                     | No               |
| The rest of the MonSTAR team         | Yes                     | No               |
| The maintainer                       | Yes                     | Yes              |

The maintainer could open a student's marks, but only on purpose. No page or tool shows them.

## When a student signs in

1. The browser makes a lock that only it can open, and a secret for MonSTAR. It gives Google the fingerprints of both.
2. Google signs the fingerprints as part of the sign-in (the `nonce`).
3. The browser sends the sign-in and the lock to this service, which checks Google's signature and that the lock matches its fingerprint.
4. The service makes the student's key from its master key and their Google account number, and sends it back in the lock.

MonSTAR gets the same sign-in, but can't ask for the key with it, because the lock has to match. The service can't use it to sign in to MonSTAR either, because it never sees the secret.

The browser keeps the key until the student signs out. The service stores nothing and logs nothing.

## What it can't stop

A change to MonSTAR's own website could send the marks somewhere else before it encrypts them. The code is public, so anyone can check for that.

## Run it

Use a Cloudflare account with two-step login that nobody else can sign in to. The free plan is enough.

```bash
npx wrangler login
openssl rand -base64 32
npx wrangler secret put MASTER_KEY
npx wrangler deploy
```

The second command makes the master key. Paste it when the third asks for it, and keep a copy in your password manager. Without it, no new browser can open the saved marks. Anyone who gets it can make every student's key.

The last command prints the address. Put it in `keyServiceUrl` in [environment.ts](../frontend/src/environments/environment.ts) and in `connect-src` in [vercel.json](../vercel.json).

To update the service, read what changed and run `npx wrangler deploy` again. Don't let Cloudflare deploy this repository by itself, or everyone who can push to it can change the service.

To hand the service over, give the new maintainer the master key. They run it in their own account and change the address in both places. Students notice nothing.

## Work on it

You need Node 24. `make dev-key-service` starts the service on your computer with a test key, and `node --test` in this folder runs the tests.
