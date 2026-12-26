# Badumching on the reMarkable Paper Pro

Use your web planner on e-ink, including the week, documents, journals, boards, timelines, and Social calendar. Both apps sync through your Supabase project. USB is for installation and updates. Everyday planner changes travel over Wi-Fi while the app is open.

**[Install](#install)** · **[Sign in](#sign-in-on-the-tablet)** · **[Check sync](#check-sync)** · **[Update](#update-the-tablet-app)** · **[Troubleshooting](#troubleshooting)** · **[Handwriting](#write-in-a-remarkable-notebook)**

## Install

These instructions cover a Mac and a reMarkable Paper Pro connected by USB. The ARM64 build uses the Paper Pro’s Marker input. The original reMarkable and reMarkable 2 use different hardware.

### 1. Prepare the computer and web planner

1. In Apple Terminal, follow [Run the web app](../README.md#run-the-web-app) and [Sync with Supabase](../README.md#sync-with-supabase). Sign in on the web first and confirm **Settings → Logged in** shows **Synced**. The tablet needs an existing cloud planner. Keep `.env.local` in the repository root.
2. Install [uv](https://docs.astral.sh/uv/getting-started/installation/) for the Qt resource compiler, or put Qt 6’s `rcc` on your PATH. If you use Homebrew, `brew install uv` supplies `uvx`. The build uses an installed Bun or downloads the pinned version through `npx`. Allow internet access for the first build.
3. Open another Terminal tab in the `badumching` folder. Run the following from the repository root. Use Node.js 22 or newer. With Qt installed directly, check `rcc --version` in place of `uvx --version`.

```sh
node --version
npm --version
uvx --version
```

### 2. Prepare the tablet

If developer mode, AppLoad, and SSH are already working, skip to [check the USB connection](#3-check-the-usb-connection).

> [!WARNING]
> **Enabling developer mode factory-resets the tablet and deletes local files.** Confirm your notebooks have synced and back up anything stored only on the tablet. Review [reMarkable’s developer mode and recovery guidance](https://support.remarkable.com/articles/Knowledge/Developer-mode) before proceeding. Developer mode reduces device security and can affect warranty coverage. The launcher and this app are third-party software.

1. On the Paper Pro, go to **Settings → General → Software**, tap the version, then select **Advanced → Developer mode**. Follow the reset prompts only after confirming your backups. Complete setup again, reconnect Wi-Fi, and re-pair your reMarkable account.
2. Find the tablet’s SSH credentials under **Settings → General → Help → About → Copyrights and licenses → GPLv3 Compliance**. Keep the password private.
3. Unlock the tablet and connect it with a USB data cable. [remagic](https://github.com/MaximeRivest/remagic) sets up SSH key access, Xovi, and [AppLoad](https://github.com/asivery/rm-appload). To review the installer before running it, download it in a temporary directory, read it in `less`, and press `q` to leave the viewer.

```sh
setup_dir=$(mktemp -d)
curl -fsSL https://raw.githubusercontent.com/MaximeRivest/remagic/main/get.sh -o "$setup_dir/get.sh"
less "$setup_dir/get.sh"
```

If you trust the installer, run it in the same Terminal tab. It downloads the CLI and runs setup. Enter the tablet’s SSH password if prompted.

```sh
sh "$setup_dir/get.sh"
```

Look for the AppLoad launcher. With remagic’s triple-tap setup, three quick presses of the power button toggle Xovi. If the launcher is already visible, leave it on. We tested with [AppLoad 0.6.0](https://github.com/asivery/rm-appload/releases/tag/v0.6.0).

### 3. Check the USB connection

Run this in Terminal. On a first connection, verify that the SSH host is your own tablet before accepting its key. The command should print `AppLoad ready`.

```sh
ssh root@10.11.99.1 'test -d /home/root/xovi/exthome/appload && echo "AppLoad ready"'
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes root@10.11.99.1 'echo "SSH key ready"'
```

The second command must work without a password prompt. See [Troubleshooting](#troubleshooting) if either check fails.

### 4. Install the app

Keep the tablet awake and connected. Close badumching if it is open. Replace `you@example.com` with the email you used to sign in on the web.

```sh
./remarkable/deploy.sh you@example.com
```

[The installer](deploy.sh) builds the app, verifies the transferred files and Marker, and writes your email, the computer’s time zone, and the project’s public connection settings to the tablet. It reads `.env` and then `.env.local`, with the latter taking precedence. In **AppLoad**, tap **Reload**, then **badumching**.

## Sign in on the tablet

Choose one method. Keep the Paper Pro on Wi-Fi during sign-in. For an installation that predates the helper, [update the tablet app](#update-the-tablet-app) first.

**If your email includes a code**, tap **Send me a code** in badumching. Read the latest email on your computer or phone, enter the digits on the Paper Pro, and tap **Sign in**.

**If you only receive a magic link**, use the [sign-in helper](Sign-in-to-badumching.command). The tablet needs no email app.

1. On the tablet, tap **← Close** on the sign-in screen. Leave AppLoad running and USB connected.
2. On your computer, run the following from the repository root.

   ```sh
   ./remarkable/Sign-in-to-badumching.command
   ```

3. Press Return when ready. Press Return again to request a new email, or enter `n` if you just received an unused link.
4. In the newest email, right-click the sign-in button and choose **Copy Link Address**. Leave it unopened. Paste **only into the helper’s hidden prompt** in Terminal and press Return. No characters will appear. The helper passes the link over SSH on standard input. The tablet checks the project and redeems the link through Supabase.
5. Wait for confirmation, then open **AppLoad → badumching**. The app starts on **Pages**. If you opened a link in the browser, request a fresh email for the tablet.

Treat sign-in links like passwords. Keep them out of shell commands, chat, and issues.

## Check sync

1. Open a page on the web and add a short test item. Wait for **Settings → Logged in** to show **Synced**.
2. Open the same page on the tablet. Tap the sync status in the upper right to check immediately. Confirm the new item appears.
3. Edit the item on the tablet and tap **Save**. Wait for **Up to date**, then confirm the change appears on the web. You can unplug USB.

Edits save to tablet storage first. Offline changes retry when the app is open and back online. If you closed it offline, reopen it on Wi-Fi to finish syncing. The app checks for changes in real time, every 30 seconds, and when the tablet wakes.

## Update the tablet app

Use this after a new release or a local change to the tablet code. For everyday planner sync, just [open the app on Wi-Fi](#check-sync).

1. Close badumching using **← Close** on **Pages**. Connect the unlocked tablet by USB.
2. From a clean checkout, get the latest source and dependencies. Skip `git pull` when testing your own local edits.

   ```sh
   git pull --ff-only
   npm ci
   ./remarkable/Update-badumching.command
   ```

3. Wait for **Installed**, then tap **AppLoad → Reload → badumching**. Confirm your pages appear.

The [updater](Update-badumching.command) runs `./remarkable/deploy.sh --update` to build and install the current checkout. It needs the rest of the repository and build tools. No separate archive, email, or `.env.local` is needed for updates. You can also double-click the script in Finder if your Terminal has the build tools on its PATH.

The installer verifies checksums and checks that badumching is closed before swapping folders. It prints the backup path under `/home/root/.local/share/badumching-update.*/previous`. Each backup takes space on the tablet. The updater leaves your sign-in, settings, notebooks, and planner files in place. To deliberately refresh the time zone or public key, rerun `deploy.sh` with the same account and project.

**Optional Wi-Fi deployment.** If you already have SSH key access over Wi-Fi, replace the example IP with the tablet’s address. Verify the host key for that address first.

```sh
./remarkable/deploy.sh you@example.com 192.168.1.42
./remarkable/Sign-in-to-badumching.command 192.168.1.42
./remarkable/Update-badumching.command 192.168.1.42
```

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `No route to host` on a Mac | Unlock the tablet, try a USB data cable and open Apple Terminal. Check **System Settings → Privacy & Security → Local Network** for the terminal app you use. Repeat the USB checks above. |
| SSH asks for a password every time | Use `remagic key` to set up the SSH key and repeat both connection checks. If the command is missing from PATH, try `~/.local/bin/remagic`. |
| AppLoad does not appear or disappears | Run `remagic doctor`. After a firmware update, review [remagic setup](https://github.com/MaximeRivest/remagic) and [AppLoad releases](https://github.com/asivery/rm-appload/releases) for compatibility. We saw AppLoad 0.5.3 crash on one Paper Pro and verified 0.6.0 on that device. |
| No sign-in button on the web | Confirm the two public settings in `.env.local` and restart `npm run dev`. |
| Email link opens on the computer | Request a fresh email and follow the [hidden prompt instructions](#sign-in-on-the-tablet). |
| No planner yet | Sign in on the web first. Check that the web app and tablet use the same Supabase project and email. |
| `No configured installation` | Run the [first install](#4-install-the-app) with your email before using the updater. |
| Build cannot find `rcc` | Install `uv` and confirm `uvx --version` works in the same Terminal, or put Qt 6’s `rcc` on PATH. |

For a connection check, close badumching and run

```sh
ssh root@10.11.99.1 '/home/root/xovi/exthome/appload/badumching/backend/entry --check'
```

This reports sign-in, planner availability, and clock status. Redact the email and any personal information before sharing the output.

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

### Write in a reMarkable notebook

1. Create one native notebook named **Badumching Inbox**. Blank or ruled paper both work. Use a new page per draft.
2. Write there with the regular reMarkable tools. Circle the words with the selection tool and tap the **a** icon to [convert them to text](https://support.remarkable.com/s/article/Convert-handwritten-notes-into-text). Native conversion needs Wi-Fi and a signed-in reMarkable account. You can also type. Close the notebook to save it.
3. In badumching, open a writable text entry or **+ Post**. From the pen pad, tap **Keyboard**. Tap **Inbox** to preview the last edited notebook page. **Older** and **Newer** browse pages by file modification time. **Refresh** returns to the most recent page.
4. Tap **Insert text** to append all typed and converted words on the previewed page. Edit them, then tap **Save** or **Add** to sync them as ordinary planner text. **Back** leaves the draft unchanged.

Inbox looks up the exact title in the local document metadata on demand. It reads only the matching notebook’s page index and the chosen v6 scene. It never modifies a notebook or calls Claude. Drawings, unconverted strokes and styling stay in the notebook. There is no ongoing link after insertion. If a page is too long, split it across notebook pages. To diagnose a missing preview, run `backend/entry --check-inbox` inside the installed app folder. It reports counts or a short error without printing the words.

### Handwriting inside badumching

- Write or sketch inside the badumching editor. **Eraser** removes whole strokes. **Undo** and **Redo** work during the current edit. On a Paper Pro, open **Handwrite** with a finger and look for **Marker ready**. Use the tip to write and the reverse end to erase. Finger drawing is off by default. Tap **Touch off** to opt in. Each item holds one page with up to 12,000 sampled points or 1,200 strokes. A full page can still be erased or saved.
- Tap **Add** or **Save** before leaving. **Cancel** discards unsaved changes. The pen strokes and any typed text sync together, including after a move. Tap the post to keep writing. If the post changes elsewhere while you draw, **New draft** saves your pen work separately.
- In the web app, click **Handwriting** on the card to view the original. **Transcribe with Claude** sends an image of just the ink to Anthropic using your own key. API charges may apply. Check and edit the result, then add it to the post or discard it. Applying a transcription adds regular editable text and keeps the original strokes. Viewing and saving handwriting need no AI key.
- You can also use **Keyboard** and **Paste** to insert converted text at the cursor if it is available on the system clipboard.

### Optional conversion inside badumching with Claude

1. On a Mac with your tablet connected by USB, open [Set-up-tablet-transcription.command](Set-up-tablet-transcription.command) in Terminal. Paste your Anthropic API key at the hidden prompt. Type `REMOVE` there to remove a saved key. The helper passes it over SSH on standard input to `backend/entry --set-claude-key`. The tablet stores it in a separate root-only file for the signed-in account. Access to the tablet as root allows reading the key. The key never enters the planner or its sync data.
2. Open a plain-text item, tap **Handwrite**, write, then tap **Select**. Drag a rectangle using the Marker or a finger, or tap **Select all**.
3. Only **Convert** sends a cropped image of the selected strokes to Claude. Wi-Fi and API credit are required. Charges may apply even if you stop a request. The tablet does not retry automatically.
4. The result opens as editable text below any existing text. Review it and tap **Save** or **Add**. The original strokes stay available under **Handwriting**.

The Paper Pro app opens only the named Elan Marker input while the writable pad is visible and active. It reads without taking exclusive control, ignores hover and contacts outside the pad, and closes the device when you leave or the display stops responding. `backend/entry --check-marker` checks that the digitizer opens and reports its range without reading strokes.

## How it works

```
ui/*.qml            the screens, run by AppLoad inside the tablet's own interface
   ↕ AppLoad socket (backend/appload.ts)
backend/inbox.ts    read-only lookup of Badumching Inbox
backend/notebookText.ts   plain text from a v6 notebook page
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

[Update the tablet app](#update-the-tablet-app) after changing the planner format or merge logic. Each tablet build includes its own copy of that code.

- Weeks and days follow the time zone of the computer used for the initial install.
- The week only rolls over here if the tablet's clock is within five minutes of the server's.
- It never creates a planner, never deletes an item, and won't write to a document from a newer version it doesn't know.

The session, the config and the planner live in `/home/root/.local/share/badumching`, readable by root only. Anyone with root on the tablet can read them. To remove everything, delete that folder and `/home/root/xovi/exthome/appload/badumching` after confirming that your changes have synced. Backups of previous app builds are stored separately.

## Working on it

```sh
npx vitest run remarkable            # backend tests
python3 remarkable/tests/install.py  # installer and sign-in tests with a simulated tablet
uv run --with pyside6-essentials python remarkable/tests/pen_input.py  # optional offscreen Qt input tests
npx tsc -p remarkable/tsconfig.json  # types
remarkable/build.sh                  # builds remarkable/dist/badumching without installing
```

Fonts are Latin subsets of the ones the web app uses, under the SIL Open Font License (`fonts/OFL-*.txt`).
