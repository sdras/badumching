#!/bin/bash
set -euo pipefail
set +x
echo "badumching • Handwriting conversion"
echo "Connect the Paper Pro by USB and unlock it. No charge is made during setup."
echo "Your Anthropic API key stays in a root-only file on the tablet. It does not sync."
echo "Only tapping Convert sends an image of the selected ink to Claude. API charges may apply."
echo "Paste your Anthropic API key below. The characters will be hidden. Press Return to finish."
echo "To remove a saved key, type REMOVE instead."
IFS= read -rs -p "Key (hidden)  " secret
echo
trap 'unset secret' EXIT
remote=/home/root/xovi/exthome/appload/badumching/backend/entry
sshargs=(-T -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=7 root@10.11.99.1)
case "$secret" in
    REMOVE) /usr/bin/ssh "${sshargs[@]}" "$remote --remove-claude-key" ;;
    sk-ant-*) printf '%s\n' "$secret" | /usr/bin/ssh "${sshargs[@]}" "$remote --set-claude-key" ;;
    *) echo "No changes made. An Anthropic API key starts with sk-ant-." >&2; exit 1 ;;
esac
