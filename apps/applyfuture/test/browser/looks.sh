#!/usr/bin/env bash
# Pictures of the running demo (scripts/demo.mjs --many) in one engine, to be looked at by a person:
#   bash apps/applyfuture/test/browser/looks.sh <web port> webkit|firefox|chromium <folder>
set -u
web=$1 engine=$2 out=$3
here=$(cd "$(dirname "$0")/../.." && pwd)
shot() { node "$here/scripts/shot.mjs" --web "$web" --browser "$engine" --out "$out" "$@"; }

shot --as nobody --size phone,desktop / '/study?countries=KR&level=bachelor' /study/answers /login /u/demo-hangang /u/demo-hangang/bachelor-en
shot --as student --size phone,desktop / /apps /docs /profile /notifications
shot --as student --size phone --theme dark / /apps
# What opens over a page: papers and their upload, the menu of the filters, the conversation.
shot --as student --size phone --click '.pa-mine' '/docs?tab=mine'
shot --as new_student --size phone --click '.pa-next' /docs
shot --as admin --size phone,desktop /staff /staff/queue /staff/data /staff/students /staff/office
