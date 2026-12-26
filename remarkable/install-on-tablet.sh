# Sent over SSH by deploy.sh. The Paper Pro runs BusyBox sh.
set -eu
umask 077
app=/home/root/xovi/exthome/appload/badumching
data=/home/root/.local/share/badumching
fail() {
    echo "$1" >&2
    exit 1
}

[ -d "${app%/*}" ] || fail "AppLoad is missing. Set it up before installing badumching."
[ ! -L "$app" ] && [ ! -L "$data" ] || fail "Unexpected symlink in the installation path."
if [ -e "$app" ]; then
    [ -f "$app/manifest.json" ] && grep -Eq '"id"[[:space:]]*:[[:space:]]*"badumching"' "$app/manifest.json" ||
        fail "The existing folder is not a badumching installation. Nothing changed."
fi
case "$mode" in
    update) [ -d "$app" ] && [ -s "$data/config.json" ] ||
        fail "No configured installation. Run remarkable/deploy.sh with your email first." ;;
    install)
        if [ -e "$data/config.json" ] && [ ! -f "$data/config.json" ]; then
            fail "Unexpected tablet configuration path. Nothing changed."
        fi ;;
    *) fail "Unknown installation mode." ;;
esac

closed() {
    if [ -s "$data/running.pid" ]; then
        pid=$(cat "$data/running.pid")
        case "$pid" in *[!0-9]*|"") fail "Could not check if badumching is open." ;; esac
        if kill -0 "$pid" 2>/dev/null; then
            fail "Close badumching on the tablet, wait a few seconds and try again."
        fi
    fi
}

closed
command -v sha256sum >/dev/null || fail "The tablet cannot verify the files."
stage=$(mktemp -d /home/root/.local/share/badumching-update.XXXXXX)
installing=no
restore() {
    if [ "$installing" = yes ] && [ -d "$app" ] && [ ! -e "$stage/new" ] && [ -f "$stage/config.json" ]; then
        # The app moved, but its configuration failed to install.
        mv "$app" "$stage/new"
    fi
    if [ ! -e "$app" ] && [ -d "$stage/previous" ]; then
        mv "$stage/previous" "$app"
    fi
    # Only delete files created by this transfer. Keep any previous app for recovery.
    rm -rf "$stage/new" "$stage/config.json" "$stage/SHA256SUMS"
    rmdir "$stage" 2>/dev/null || true
}
trap restore EXIT
trap 'exit 1' HUP INT TERM
echo "Copying and verifying the new app…"
tar -xzf - -C "$stage"
(cd "$stage" && sha256sum -c SHA256SUMS)
chmod 755 "$stage/new/backend/entry"
"$stage/new/backend/entry" --check-marker
if [ "$mode" = install ]; then
    mkdir -p "$data"
    chmod 600 "$stage/config.json"
fi
closed
if [ -d "$app" ]; then
    mv "$app" "$stage/previous"
fi
installing=yes
mv "$stage/new" "$app"
if [ "$mode" = install ]; then
    mv "$stage/config.json" "$data/config.json"
fi
installing=no
if [ -d "$stage/previous" ]; then
    echo "Previous app saved at $stage/previous"
fi
