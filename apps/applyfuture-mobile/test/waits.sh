#!/bin/bash
# waits.sh 4 5: waits until the walk that goes on beside it (test/phone.mjs, its number in walk.pid, its words in
# shots/steps.txt) has done its fourth and fifth step, and says how they went.
marks() { grep '✓\|✗\|–' shots/steps.txt 2> /dev/null; }
until [ "$(marks | wc -l)" -ge "$2" ]; do
  kill -0 "$(cat walk.pid)" 2> /dev/null || break
  sleep 3
done
cat shots/steps.txt || cat walk.log
these=$(marks | sed -n "$1,$2p")
[ "$(echo "$these" | grep -c .)" -eq $(($2 - $1 + 1)) ] && ! echo "$these" | grep -q '✗'
