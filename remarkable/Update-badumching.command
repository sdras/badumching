#!/bin/bash
# Double-click on macOS or run from a terminal. The adjacent scripts build this checkout.
set -eu
cd "$(dirname "$0")"
exec ./deploy.sh --update "$@"
