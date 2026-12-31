# Key service

MonSTAR encrypts a student's marks in their browser and stores only the encrypted text. This [Cloudflare Worker](https://developers.cloudflare.com/workers/) gives the browser the key.

It runs in the club's Cloudflare account, where the maintainer and the club's shared login are administrators. GitHub also deploys it by itself when this folder changes on `main`, so everyone who can push to `main` can change it too. This is who could open the marks:

|                                      | Has the encrypted marks | Can make the key                           |
| ------------------------------------ | ----------------------- | ------------------------------------------ |
| Someone who breaks into the database | Yes                     | No                                         |
| Someone who can push to `main`       | Yes                     | Only by changing the code here             |
| Someone with the club's shared login | Yes                     | Only by changing the service in Cloudflare |
| The maintainer                       | Yes                     | Yes                                        |

Nobody sees a student's marks by accident, because no page or tool shows them. Everyone can see a change to the code here, but not one that is made in Cloudflare.

## When a student signs in

1. The browser makes a lock that only it can open, and a secret for MonSTAR. It gives Google the fingerprints of both.
2. Google signs the fingerprints as part of the sign-in (the `nonce`).
3. The browser sends the sign-in and the lock to this service, which checks Google's signature and that the lock matches its fingerprint.
4. The service makes the student's key from its master key and their Google account number, and sends it back in the lock.

MonSTAR gets the same sign-in, but can't ask for the key with it, because the lock has to match. The service can't use it to sign in to MonSTAR either, because it never sees the secret.

The browser keeps the key until the student signs out. The service stores nothing and logs nothing.

## What it can't stop

MonSTAR's own website sees the marks before it encrypts them. Someone who can change the website, its hosting or its DNS could make it send them somewhere else. The code here is public, so anyone can check that part.

## Run it

Use a Cloudflare account with two-step login that few people can get into. The free plan is enough. To use another account or address, change `account_id` and `routes` in [wrangler.jsonc](wrangler.jsonc).

These commands set up a new service. To move or repair the live one, skip the second and use the master key you already have. With a new one, no new browser could open the marks that are already saved.

```bash
npx wrangler login
openssl rand -base64 32
npx wrangler secret put MASTER_KEY
npx wrangler deploy
```

The second command makes the master key. Paste it when the third asks for it, and keep a copy in your password manager. Without it, no new browser can open the saved marks. Anyone who gets it can make every student's key.

The last command prints the address. It has to match `keyServiceUrl` in [environment.ts](../frontend/src/environments/environment.ts) and `connect-src` in [vercel.json](../vercel.json).

To hand the service over, make the new maintainer a Super Administrator of the club's Cloudflare account and give them the master key. Students notice nothing.

## Update it

Merge the change into `main`. When a file in this folder changed, [deploy-key-service.yml](../.github/workflows/deploy-key-service.yml) tests and deploys the service. Other merges don't deploy it. The master key stays the same.

Read a change to this folder carefully before you merge it. It goes live at once, and the code here can read the master key.

The workflow runs in the GitHub environment `key-service`, which only accepts `main`. Its secret `CLOUDFLARE_API_TOKEN` is an account API token made with Cloudflare's _Edit Cloudflare Workers_ template, for the club's account and `wired.org.au` only.

## Work on it

You need Node 24. `make dev-key-service` starts the service on your computer with a test key, and `node --test` in this folder runs the tests.
