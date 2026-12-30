#!/bin/sh
# Usage: trigger.sh <owner/repo> <workflow file> <token name> [inputs JSON]
set -eu
[ $# -ge 3 ] || { echo "usage: $0 <owner/repo> <workflow file> <token name> [inputs JSON]" >&2; exit 2; }
dir=$(cd "$(dirname "$0")" && pwd)
token=$(cat "$dir/$3.token")
inputs=${4:-'{}'}
curl -fsS -X POST \
  -H "Authorization: Bearer $token" \
  -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/$1/actions/workflows/$2/dispatches" \
  -d "{\"ref\":\"main\",\"inputs\":$inputs}"
