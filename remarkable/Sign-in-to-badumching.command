#!/bin/bash
# Let the paired tablet redeem an unopened magic link, even without email on the device.
set +x
set -euo pipefail
unset HISTFILE
host=${1:-10.11.99.1}
case "$host" in *[!a-zA-Z0-9.:-]*|-*) echo "Expected a tablet address." >&2; exit 2 ;; esac
tablet=(ssh -T -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=7 "root@$host")
app=/home/root/xovi/exthome/appload/badumching/backend/entry
fail() { echo "$1" >&2; exit 1; }
echo "Keep the Paper Pro awake and on Wi-Fi. Close badumching and leave AppLoad running."
read -r -p "Press Return when ready. " _
state=$("${tablet[@]}" '
    bin=/home/root/xovi/exthome/appload/badumching/backend/entry
    cd /home/root/.local/share/badumching || exit 1
    test -x "$bin" && test -s config.json || exit 1
    if test -s running.pid && kill -0 "$(cat running.pid)" 2>/dev/null; then
        echo open
    elif test -s session.json && "$bin" --check 2>/dev/null | grep -q "^signed in  [^ ]*@"; then
        echo signed
    else
        echo ready
    fi
' </dev/null) || fail "Could not reach the installed app. Check SSH and run deploy.sh first."
case "$state" in
    open) fail "Close badumching and run this helper again." ;;
    signed) echo "Already signed in. Open badumching in AppLoad."; exit 0 ;;
    ready) ;;
    *) fail "Could not verify the tablet. No link was sent." ;;
esac

read -r -p "Send a fresh sign-in email to the configured account? [Y/n] " reply
case "$reply" in
    ''|[yY]|[yY][eE][sS])
        "${tablet[@]}" "$app --send-code" </dev/null || fail "Check tablet Wi-Fi and wait a minute before retrying." ;;
    [nN]|[nN][oO]) ;;
    *) fail "Canceled. No email was requested." ;;
esac
echo "Copy the link address from the latest email without opening it."
trap 'unset link' EXIT
IFS= read -rs -p "Paste the link here (hidden) and press Return. " link
echo
case "$link" in
    https://*/auth/v1/verify\?*|https://www.google.com/url\?*) ;;
    *) fail "Expected a Supabase sign-in link. Nothing was sent." ;;
esac
# Never put the link into SSH arguments, the remote command, logs or shell history.
if ! printf '%s\n' "$link" | "${tablet[@]}" "$app --sign-in-stdin"; then
    fail "Check the project and Wi-Fi. Request a fresh link if the previous one was opened."
fi
unset link
if "${tablet[@]}" "$app --check" </dev/null >/dev/null 2>&1; then
    echo "Signed in and connected to your planner. Open badumching in AppLoad."
else
    fail "Signed in, but the planner could not be verified. Sync the web app first and check tablet Wi-Fi."
fi
