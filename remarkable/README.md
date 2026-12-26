# badumching on the reMarkable Paper Pro

Your week and all six planner page types on e-ink. Changes sync both ways through the same Supabase account.

The tablet app shares planner data and the handwriting format with the web app. The AppLoad interface and backend ship separately.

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

## Pages

The app opens on **Pages**. Like the web sidebar, the list starts with **This Week**, follows your saved page and folder order, and ends with **Weekly Archive** and any archived folders. Tap **← Pages** to return from the week. Open a page or folder, use **Find** to search by name, or tap **+ New**. The **•••** beside a page lets you rename it or move it into a folder. Tap **Tablet guide** for help.

- Open a day and tap **Edit** to add handwriting, move items or link a task to a goal. Use **Review** to plan from Notes, **Weekly Archive** to read past weeks, and **Routines** to manage recurring to-dos.
- On documents and lists, tap an item to edit it. **More +** adds headings, bullets, goals, toggles and other block types. Tap a table to edit its cells, or a calendar to see three weeks of dated items.
- In journals, **+ Entry** starts a dated entry from the template. In boards, tap a card to see fields and moves or open its column to add cards. On Gantt charts, tap a task to change dates and **Notes** to write about the timeline.
- Tap **Handwrite** to write by hand, then **Save**. If you apply a transcription on the web, the tablet opens the item as editable text after sync. Tap **Handwriting** for the original ink. Ink-only items open on the writing pad.
- Past weeks are read-only. Use the web app for rich text formatting, images, cover design, integrations and deleting items.

## Social calendar

If you have a Social page in the web app, tap **Social calendar** at the top of the week. **Next page** cycles through multiple Social pages. The back button returns you to the view you came from.

- The grid opens on this week and the next two. The arrows shift it one week at a time. **Today** brings you back. A circle marks today and an outline marks the selected date.
- Tap a date for its posts. The bottom line shows that week's scheduled and posted counts against each platform's target. Tap **…** for more platforms.
- Write on the ruled space below the list or tap it to open the editor, or **+ Post** to type. Switch with **Keyboard** and **Handwrite** at any time. **Return** starts a new line. **Hide keyboard** gives you more room to read or type with a Type Folio. Use the page arrows for longer drafts.
- Choose a status and platforms, then tap **Add**. A past date defaults to Posted. Tap a post or **Edit** to keep writing. Plain text supports up to 10,000 characters. For longer or formatted posts, use **Status** to change the stage or platforms and edit the text and notes in the web app.
- **Ideas** and **Drafts** include posts already on a date. Use **Pick date** or **Move**, then tap the destination in the grid. The post keeps its stage and notes. **Take off calendar** returns an idea to Ideas and other posts to Drafts.
- **To confirm** shows past drafts and scheduled posts. Tap a post and choose **Posted** if it went out, or **Move** to reschedule it.

### Handwriting

- Write or sketch inside the badumching editor. **Eraser** removes whole strokes. **Undo** and **Redo** work during the current edit. Finger input is off by default. If the Marker registers as touch, tap **Touch off** to switch it on. Each item holds one page with up to 12,000 sampled points or 1,200 strokes. A full page can still be erased or saved.
- Tap **Add** or **Save** before leaving. **Cancel** discards unsaved changes. The pen strokes and any typed text sync together, including after a move. Tap the post to keep writing. If the post changes elsewhere while you draw, **New draft** saves your pen work separately.
- In the web app, click **Handwriting** on the card to view the original. **Transcribe with Claude** sends an image of just the ink to Anthropic using your own key. API charges may apply. Check and edit the result, then add it to the post or discard it. Applying a transcription adds regular editable text and keeps the original strokes. Viewing and saving handwriting need no AI key.
- You can also use **Keyboard** and **Paste** to insert converted text at the cursor if it is available on the system clipboard. This app does not run the reMarkable notebook converter or import notebooks.

## How it works

```
ui/*.qml            the screens, run by AppLoad inside the tablet's own interface
   ↕ AppLoad socket (backend/appload.ts)
backend/main.ts     a Bun binary: answers taps, sends back what to draw
backend/planner.ts  week display and edits
backend/social.ts   calendar display and post edits
backend/pages.ts    library, week tools and navigation
backend/pageBook.ts page actions, forms and pagination
backend/pageContents.ts   documents, calendars, journals, boards and timelines
backend/sync.ts     push, pull, merge, retry
   ↕ supabase-js (backend/cloud.ts)
```

It shares `ink.ts`, `merge.ts`, `week.ts`, `social.ts`, `order.ts` and `types.ts` with the web app by importing them. `backend/sync.ts` follows the same contract as `src/sync.ts`, and `backend/sync.test.ts` runs the two against each other, so a change to one that breaks the other fails `npm test`.

**After changing the document's shape or the merge, deploy the tablet again**: it carries the version it was built with.

- Saved edits are written to disk before the sheet closes and go to the cloud within a second, or when the network is back. Closing the app sends what is waiting.
- Other devices' changes arrive by Realtime, every 30 seconds, and when the tablet wakes. AppLoad has to have the app open: there is no background sync.
- Weeks and days follow the time zone of the computer you deployed from, not the tablet's. Deploy again after moving.
- The week only rolls over here if the tablet's clock is within five minutes of the server's.
- It never creates a planner, never deletes an item, and won't write to a document from a newer version it doesn't know.

The session, the config and the planner live in `/home/root/.local/share/badumching`, readable by root only. Anyone with root on the tablet can read them. To remove everything, delete that folder and `/home/root/xovi/exthome/appload/badumching`; to end the session as well, sign out in the web app.

## Working on it

```sh
npx vitest run remarkable            # tests
uv run --with pyside6-essentials python remarkable/tests/pen_input.py  # optional offscreen Qt input tests
npx tsc -p remarkable/tsconfig.json  # types
remarkable/build.sh                  # builds remarkable/dist/badumching without installing
```

Fonts are Latin subsets of the ones the web app uses, under the SIL Open Font License (`fonts/OFL-*.txt`).
