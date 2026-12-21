#!/usr/bin/env bash
# One proposal's scratch checkout and its diff.
#   variant.sh new  REPO WORKTREE            # detached worktree of REPO's HEAD to edit in
#   variant.sh diff WORKTREE OUT [SUBDIR]    # every change vs HEAD (new, deleted, staged or not) to OUT,
#                                            # paths relative to SUBDIR if given
#   variant.sh drop REPO WORKTREE            # remove the worktree
set -euo pipefail
case "$1" in
new) git -C "$2" worktree add -q --detach "$3" HEAD ;;
diff)
    git -C "$2" add -N .
    git -C "$2" diff HEAD ${4:+--relative="$4"} >"$3"
    ;;
drop) git -C "$2" worktree remove --force "$3" ;;
*)
    echo "usage: variant.sh new|diff|drop ..." >&2
    exit 2
    ;;
esac
