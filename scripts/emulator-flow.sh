#!/usr/bin/env bash
# Runs inside the Android emulator after emulator-smoke.sh: walks through the workout logger like a person would,
# printing the text on screen at each step, and saves screenshots. Never fails the job; read the log.
set -u
mkdir -p shots
ui() {
  local out try
  for try in 1 2 3; do
    adb shell rm -f /sdcard/ui.xml
    out=$(adb shell uiautomator dump /sdcard/ui.xml 2>&1)
    case "$out" in *ERROR*) echo "!!! dump try $try: $out"; sleep 2;; *) break;; esac
  done
  adb shell cat /sdcard/ui.xml > ui.xml 2>/dev/null || : > ui.xml
}
texts() {
  ui
  echo "--- screen: $1"
  grep -o 'text="[^"]*"' ui.xml | sed -e 's/^text="//' -e 's/"$//' | grep -v '^$' | head -80 | tr '\n' '|'
  echo
  adb exec-out screencap -p > "shots/$1.png" 2>/dev/null
}
center_of() { # $1 = bounds "[x1,y1][x2,y2]"
  echo "$1" | sed -E 's/\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]/\1 \2 \3 \4/' | awk '{ printf "%d %d", ($1+$3)/2, ($2+$4)/2 }'
}
tap_text() {
  ui
  local b
  b=$(grep -o "text=\"$1\"[^>]*bounds=\"[^\"]*\"" ui.xml | head -1 | grep -o 'bounds="[^"]*"' | sed -e 's/bounds="//' -e 's/"$//')
  if [ -z "$b" ]; then echo "!!! could not find text: $1"; return 1; fi
  echo ">>> node: $(grep -o "<node[^>]*text=\"$1\"[^>]*>" ui.xml | head -1 | grep -o -E '(clickable|enabled|bounds)="[^"]*"' | tr '\n' ' ')"
  # shellcheck disable=SC2046
  adb shell input tap $(center_of "$b")
  echo ">>> tapped: $1 at $(center_of "$b")"
}
tap_desc() { # tap a control by its accessibility label (content-desc)
  ui
  local b
  b=$(grep -o "content-desc=\"$1\"[^>]*bounds=\"[^\"]*\"" ui.xml | head -1 | grep -o 'bounds="[^"]*"' | sed -e 's/bounds="//' -e 's/"$//')
  if [ -z "$b" ]; then echo "!!! could not find control: $1"; return 1; fi
  # shellcheck disable=SC2046
  adb shell input tap $(center_of "$b")
}

tap_edit() { # $1 = index of the EditText on screen (0-based)
  ui
  local b
  b=$(grep -o 'class="android.widget.EditText"[^>]*bounds="[^"]*"' ui.xml | sed -n "$(( $1 + 1 ))p" | grep -o 'bounds="[^"]*"' | sed -e 's/bounds="//' -e 's/"$//')
  if [ -z "$b" ]; then echo "!!! no EditText $1"; return 1; fi
  # shellcheck disable=SC2046
  adb shell input tap $(center_of "$b")
}
scroll_down() { for _ in 1 2 3 4 5 6; do adb shell input swipe 160 520 160 120 250; sleep 1; done; }
link() { adb shell am start -a android.intent.action.VIEW -d "$1" com.buffnik.app >/dev/null; sleep 6; }

if [ "${FLOW:-all}" = all ]; then
echo "=== logger flow ==="
link "buffnik://workouts"
texts train
echo "--- can taps open a screen at all?"
tap_text "Exercises &amp; charts"; sleep 4
texts tap-check
adb shell input keyevent 4; sleep 3
texts tap-check-back
tap_text "Start an empty workout"; sleep 5
texts workout-empty
tap_text "ADD EXERCISES"; sleep 4
texts picker
tap_text "Bench Press (Barbell)"; sleep 4
texts workout-bench
tap_edit 1 && adb shell input text 135 && sleep 1
tap_edit 2 && adb shell input text 8 && sleep 1
texts workout-typed
tap_desc "Tick set"; sleep 3
adb exec-out screencap -p > shots/rest-running.png
echo "(waiting for the 90-second rest to end; the countdown keeps the screen busy)"
sleep 92
texts workout-ticked
tap_text "ADD SET (1:30)"; sleep 2
texts workout-two-sets
tap_desc "Bench Press (Barbell) options"; sleep 2
adb exec-out screencap -p > shots/exercise-menu.png
texts exercise-menu
tap_text "Add warm-up sets"; sleep 2
adb exec-out screencap -p > shots/warmups.png
texts warmups
tap_text "FINISH"; sleep 3
texts finish-confirm
tap_text "FINISH" || tap_text "Finish"; sleep 8
texts summary
tap_text "Save as a routine"; sleep 4
texts summary-saved
tap_text "Done"; sleep 4
texts train-after
link "buffnik://exercises"
texts exercises
tap_text "Bench Press (Barbell)"; sleep 5
texts exercise-detail
link "buffnik://body"
texts body
link "buffnik://routine"
texts routine-new
echo "=== plan, builder, targets ==="
link "buffnik://plan"
texts plan
tap_text "+ Add a goal with a date"; sleep 2
tap_edit 0 && adb shell input text 175 && sleep 1
adb shell input keyevent 4; sleep 1
adb shell input swipe 160 520 160 300 300; sleep 2
tap_text "1 month"; sleep 1
texts plan-target-form
tap_text "Add"; sleep 2
texts plan-target
scroll_down
texts plan-bottom
tap_text "Save plan"; sleep 4
texts plan-saved
link "buffnik://workouts"
texts train-plan
tap_text "Build it"; sleep 5
texts generate
adb shell input swipe 160 520 160 220 300; sleep 2
texts generate-session
scroll_down
texts generate-bottom
tap_text "Start this workout"; sleep 5
texts workout-generated
tap_desc "Workout options"; sleep 2
tap_text "Targets for today"; sleep 2
texts targets-open
tap_text "Set targets"; sleep 3
texts workout-targets
adb shell input swipe 160 520 160 220 300; sleep 2
texts workout-targets-2
tap_desc "Workout meter"; sleep 2
texts meter-open
tap_text "FILL THE REST OF MY WORKOUT"; sleep 3
texts fill-preview
tap_text "ADD TO WORKOUT"; sleep 3
texts fill-added
tap_desc "Workout meter"; sleep 2
texts meter-after-fill
link "buffnik://ai-import"
texts ai-import
fi
echo "=== hero tab, drawn character ==="
link "buffnik://character"
texts hero-drawn
link "buffnik://heroes"
texts heroes
echo "=== import a sheet (synthetic shapes, no real art) ==="
sql() { adb shell "sqlite3 $DB \"$1\""; }
# Sharing and the file picker cannot be driven reliably from here, so the test build takes the picture's path in a link.
adb root >/dev/null; sleep 5
APP=/data/data/com.buffnik.app
OWNER=$(adb shell stat -c %u:%g $APP/files)
adb push tests/fixtures/sheet-aa.png $APP/cache/sheet-aa.png >/dev/null
adb shell chown "$OWNER" $APP/cache/sheet-aa.png; adb shell restorecon $APP/cache/sheet-aa.png
link "buffnik://import-sheet?image=$APP/cache/sheet-aa.png"
texts import-shared
adb shell input swipe 160 520 160 300 300; sleep 2
tap_edit 0 && adb shell input text Test && sleep 1
adb shell input keyevent 4; sleep 1
for _ in 1 2 3; do ui; grep -q 'text="Cut the sheet"' ui.xml && break; adb shell input swipe 160 520 160 200 300; sleep 1; done
T0=$(date +%s); tap_text "Cut the sheet"
for _ in $(seq 1 40); do ui; grep -q 'pieces found' ui.xml && break; sleep 1; done
echo "cut took about $(( $(date +%s) - T0 )) s including screen reads"
scroll_down
texts import-preview
T0=$(date +%s); tap_text "Import [0-9]* pieces"
for _ in $(seq 1 40); do ui; grep -q -i 'text="see it"' ui.xml && break; sleep 1; done
echo "import took about $(( $(date +%s) - T0 )) s including screen reads"
texts imported
tap_text "SEE IT" || tap_text "See it"; sleep 5
texts hero-art
echo "=== give the test player some things, and make the pack look like one from an older version ==="
DB=/data/data/com.buffnik.app/files/SQLite/buffnik.db
adb shell am force-stop com.buffnik.app; sleep 2
n=0
for LOOK in "test:outfit-1-1-outfit-1#top" "test:outfit-1-2-outfit-2#legs" "test:outfit-1-2-outfit-2#head" "test:i1-01-item-1" "test:i1-02-item-2"; do
  n=$((n+1))
  sql "INSERT INTO purchases VALUES ('walk-$n','$(date +%F)','{\\\"id\\\":\\\"walk-$n\\\",\\\"date\\\":\\\"$(date +%F)\\\",\\\"itemId\\\":\\\"look:$LOOK\\\",\\\"name\\\":\\\"x\\\",\\\"kind\\\":\\\"cosmetic\\\",\\\"coinCost\\\":0,\\\"usdFromMonth\\\":0,\\\"usdFromVault\\\":0}');"
done
sql "UPDATE meta SET value=json_remove(value,'\\\$[0].art') WHERE key='packs';"
adb push tests/fixtures/old-cut.png /data/data/com.buffnik.app/files/packs/test/s1/outfit-3.png >/dev/null
adb shell chown -R "$OWNER" /data/data/com.buffnik.app/files; adb shell restorecon -R /data/data/com.buffnik.app/files
T0=$(date +%s); link "buffnik://character"
texts hero-sharpening
for _ in $(seq 1 60); do ui; grep -q 'Sharpening' ui.xml || break; sleep 1; done
echo "sharpening took about $(( $(date +%s) - T0 )) s including screen reads"
sql "SELECT key, length(value), json_extract(value,'\\\$[0].art'), json_extract(value,'\\\$[0].looks[3].image') FROM meta WHERE key='packs';"
echo "(the last field above should be s1/r1-outfit-3.png)"
adb shell ls /data/data/com.buffnik.app/files/packs/test/s1 | tr '\n' ' '; echo
texts hero-sharpened
tap_desc "Top slot"; sleep 1
tap_desc "Outfit 1 · Top"; sleep 2
texts hero-top
tap_desc "Legs slot"; sleep 1
tap_desc "Outfit 2 · Legs"; sleep 2
texts hero-mixed
tap_desc "Head slot"; sleep 1
tap_desc "Outfit 1 · Head"; sleep 2
texts hero-tryon
tap_desc "Stop trying it on"; sleep 1
tap_desc "Extra slot"; sleep 1
tap_desc "Item 1"; sleep 2
texts hero-gear
tap_text "Adjust"; sleep 2
texts hero-adjust
adb shell input swipe 95 150 215 230 600; sleep 2
adb exec-out screencap -p > shots/hero-dragged.png
tap_text "Bigger"; tap_text "Turn right"; tap_text "Flip"; tap_text "Move behind"; sleep 2
texts hero-adjusted
adb shell input swipe 160 560 160 420 250; sleep 1
tap_text "Done"; sleep 2
link "buffnik://"
texts home-hero
link "buffnik://shop"
adb shell input swipe 160 520 160 120 250; sleep 1; scroll_down
texts shop-bottom
link "buffnik://import-sheet"
tap_text "One figure"; sleep 2
texts import-figure
tap_text "Sharper picture"; sleep 2
texts import-sharper
echo "=== import the same sheet again over the old pictures ==="
adb shell am force-stop com.buffnik.app; sleep 2
link "buffnik://import-sheet?image=$APP/cache/sheet-aa.png"
sleep 6
tap_text "Test"; sleep 1
tap_text "Replace pictures of sheet 1"; sleep 1
texts import-replace
for _ in 1 2 3 4; do ui; grep -q 'text="Cut the sheet"' ui.xml && break; adb shell input swipe 160 520 160 200 300; sleep 1; done
tap_text "Cut the sheet"
for _ in $(seq 1 40); do ui; grep -q 'pieces found' ui.xml && break; sleep 1; done
scroll_down
tap_text "Import [0-9]* pieces"
for _ in $(seq 1 40); do ui; grep -q -i 'text="see it"' ui.xml && break; sleep 1; done
texts import-replaced
tap_text "SEE IT" || tap_text "See it"; sleep 5
texts hero-replaced
adb shell ls $APP/files/packs/test/s1 | tr '\n' ' ' | cut -c1-300; echo
echo "=== app still running? ==="
adb shell pidof com.buffnik.app || echo "NOT RUNNING"
adb logcat -d > emulator-logcat-flow.txt
echo "=== JS log and crashes during the flow ==="
grep -n -E "FATAL EXCEPTION|ReactNativeJS|has died|Invariant" emulator-logcat-flow.txt | head -80
