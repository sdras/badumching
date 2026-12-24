# badumching on the reMarkable Paper Pro

The week on e-ink: read it, tick things off, move them to another day, add a to-do. It is one more signed-in device on the same Supabase sync, so changes go both ways. Pages (boards, Gantt, journals) aren't shown, and pass through untouched.

This is a separate app that reads the same planner. Nothing in `src/` knows about it and none of it is in the web build.

## Before you start

- The tablet needs **developer mode**, which **factory-resets it**: sync your notebooks first. It also weakens the tablet's security, shows a warning at every boot, and changes made with it aren't covered by the warranty.
- It needs [AppLoad](https://github.com/asivery/rm-appload). [remagic](https://github.com/MaximeRivest/remagic) installs it.
- On your computer: Node, and either Qt 6's `rcc` or [uv](https://docs.astral.sh/uv/). `.env.local` set up as for the web app.
- In Supabase, the Magic Link email has to include `{{ .Token }}`, the code you type on the tablet (`.env.example` says where).

## Install

With the tablet connected by USB:

```sh
remarkable/deploy.sh you@example.com
```

Over Wi-Fi, add the tablet's address. Use the email you sign in to badumching with. In AppLoad, tap Reload, then badumching, then **Send me a code**.

Without the code in the email, sign in from your computer instead, with the emailed link or the handoff code from a signed-in browser's Sync panel:

```sh
ssh root@10.11.99.1 "/home/root/xovi/exthome/appload/badumching/backend/entry --sign-in 'PASTE HERE'"
```

If something is off, `entry --check` in the same place says whether the tablet can run the app, is signed in, can reach the planner, and has the right time.

## How it works

```
ui/*.qml            the screens, run by AppLoad inside the tablet's own interface
   ↕ AppLoad socket (backend/appload.ts)
backend/main.ts     a Bun binary: answers taps, sends back what to draw
backend/planner.ts  edits to the document, and the week as the screen needs it
backend/sync.ts     push, pull, merge, retry
   ↕ supabase-js (backend/cloud.ts)
```

It shares `merge.ts`, `week.ts`, `order.ts` and `types.ts` with the web app by importing them. `backend/sync.ts` follows the same contract as `src/sync.ts`, and `backend/sync.test.ts` runs the two against each other, so a change to one that breaks the other fails `npm test`.

**After changing the document's shape or the merge, deploy the tablet again**: it carries the version it was built with.

- Every tap is on disk before it is drawn, and goes to the cloud within a second, or when the network is back. Closing the app sends what is waiting.
- Other devices' changes arrive by Realtime, every 30 seconds, and when the tablet wakes. AppLoad has to have the app open: there is no background sync.
- Weeks and days follow the time zone of the computer you deployed from, not the tablet's. Deploy again after moving.
- The week only rolls over here if the tablet's clock is within five minutes of the server's.
- It never creates a planner, never deletes an item, and won't write to a document from a newer version it doesn't know.

The session, the config and the planner live in `/home/root/.local/share/badumching`, readable by root only. Anyone with root on the tablet can read them. To remove everything, delete that folder and `/home/root/xovi/exthome/appload/badumching`; to end the session as well, sign out in the web app.

## Working on it

```sh
npx vitest run remarkable            # tests
npx tsc -p remarkable/tsconfig.json  # types
remarkable/build.sh                  # builds remarkable/dist/badumching without installing
```

Fonts are Latin subsets of the ones the web app uses, under the SIL Open Font License (`fonts/OFL-*.txt`).
