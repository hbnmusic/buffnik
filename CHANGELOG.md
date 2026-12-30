# Changelog

## Build 24
- **Mix and match clothes.** Every outfit from your own art is now three pieces: head, top and legs. Buy or find each one, and wear any three together. Owning all three completes the outfit, which you can then put on with one tap. Outfits you already bought keep all their pieces.
  - A piece costs 70 / 200 / 500 / 1,350 coins (common / rare / epic / legendary), about a third of what the outfit cost whole.
  - Loot now comes from your own art first, and from the drawn looks once nothing of that rarity is left.
- **New Hero screen.** The character stands large on a lit stage that takes the colour of the rarest piece worn, breathes gently, and flashes when you change something. Slot tiles on both sides show what is worn. The wardrobe sits right below, so you see each change as you make it.
- **Try before you buy.** Tap anything you do not own to see it on your character, with its price. Unfinished outfits show the missing pieces as silhouettes.
- **Place gear with your fingers.** Drag to move, two fingers to resize and turn, plus Flip and Move behind. Weapons, back items and accessories are drawn on the character; hats, gloves and boots are worn but not drawn unless you press Show (or had already placed them).
- **Sharper art.** The background colour is now taken out of every edge pixel instead of leaving a pink rim, glows and holes in items are kept, and sheets are no longer shrunk on import. Art you already imported is cleaned up once, the first time this version opens.
- **Import one large figure:** a new character, a new outfit, or a sharper picture of an outfit you have. A sheet can also be imported again to replace its pictures, keeping everything you own.
- **Fixed:** adding another sheet to a pack you already had failed when saving its pictures.
- **Prompts for Gemini are in the app** (Hero, Characters): one large figure, a new hero from scratch, a whole sheet, and names for a sheet.
- Character slots, names, looks of the drawn figure and art packs moved to Characters, at the top right of Hero. The Shop shows a wardrobe strip that opens on the Hero screen.

## Build 23
- **Step days count as workouts.** Reaching 10,000 steps in a day counts as one workout toward the week. 10k / 15k / 20k / 25k / 30k pay about 120 / 190 / 275 / 360 / 445 coins (the highest tier reached that day). Days since the game started count too. Auto-detected walks that day are part of it; steps from runs and hand-logged walks are left out, since those already count. Home shows today's steps and the next tier.
- **A missed week no longer costs coins.** It still resets the streak, heals the bosses and lowers untrained stats.
- **Travel no longer moves workouts to other days.** Each workout keeps the local date where it happened; ones without a recorded zone (most Strong history) use New York time. A past day's steps are kept as first counted.
- **Warm-ups no longer leak into working sets:** suggestions match warm-ups with warm-ups and working sets with working sets, and last time's warm-ups come back as warm-ups.
- **Forgot to finish?** If the last set was over 20 minutes ago, FINISH offers to end the workout at that set.
- PHY no longer resets after a weigh-in without body fat.
- Re-importing Strong keeps each workout's rating and does not store a workout twice when the export was made in another time zone.
- Rest alerts use an exact alarm (Android shows an alarm icon while you rest), the screen stays on during a workout, and the rest bar stays under its set when sets are added or removed.
- Cycling inside a lifting session damages Five Boros.
- Syncs can no longer collide; the Train tab builds the exercise list once instead of once per card; two unused packages removed and security updates applied to build tools.

## Build 22
- **Volume earns coins.** Every working set now pays (about 8 coins a set, warm-ups excluded, up to 40 sets a workout), assisted and bodyweight sets included; weight moved pays 2.5× more than before. Your 52-minute, 15-set Nov 13 session goes from 155 to about 310 coins.
- **Workout meter bonus:** finishing at Target hit adds 48 coins; Blown out of the water adds 96. The meter level is saved with the workout when you finish it (or import it from Strong), so later plan changes do not change past rewards.
- Past workouts since the game started are rescored with the new rules, so your coin balance goes up.

## Build 21
- **Goals with a date** (Train → Plan): body weight, body fat, muscle mass, a lift (its estimated 1-rep max) or an event (e.g. Five Boro Bike Tour on May 2). Each shows where you are, the pace still needed and whether you are on track. A pace faster than usually advised (e.g. more than 1% of body weight a week) gets a warning with the date a safer pace would reach.
- **The date sets the tactics:** a faster weight-loss pace means a longer cardio finisher (10 / 15 / 20 min), shorter rests and one more session a week; a muscle or weight-gain target adds weekly sets; a lift target puts that lift first with extra sets; an event moves through base, build, peak and taper, with longer cardio sessions of its sport. The session builder follows these.
- **Workout meter** under the top bar: today's targets (hard sets per muscle group, plus cardio minutes) from your goals, rotation and dated goals; it fills as you tick sets: Not started → Warming up → Building → Almost there → Target hit → Blown out of the water. Tap it for each muscle group, and to change which session type it measures against.
- **Fill the rest of my workout** (in the meter): counts what you have ticked and what is still planned, then previews what to add for the groups that are short, within the time you have left, with the reason for each. Shuffle for other picks; Add to workout to accept. If you have done enough, it says so.
- The finish summary shows the workout's rating.

## Build 20
- **The workout screen looks and works like Strong's.** Top bar: collapse, rest-timer button (shows the time left; tap to add or take off 15 s or skip, or to start a rest by hand), the workout clock, FINISH. Sets show SET · PREVIOUS · LB · REPS · ✓; ticked sets turn green.
- **Rest timer in the set list:** each set has its rest time on a line under it (tap to change). The rest you are in counts down as a blue bar under the set you just ticked.
- **ADD SET (1:30)** under each exercise, and ADD EXERCISES / CANCEL WORKOUT at the bottom.
- **Three-dot menu per exercise:** Add note, Add sticky note (shown every time you do that exercise), Add warm-up sets (40/60/80% of your working weight), Update rest timers, Replace exercise, Create superset (rest runs after the last exercise of the superset), Preferences (move up or down, charts), Remove exercise.
- Tap a set number to make it a warm-up, drop or failure set, or to remove it.

## Build 19
- The workout clock counts seconds (12:34, or 1:02:05 past an hour), on the workout screen and on the Train tab's "In progress" card. The rest timer already did.

## Build 18
- **Strong's newer export imports.** Export Strong Data now produces columns like "Exercise", "Set", "Workout Duration (s)", "Duration (s)", "Distance (ft)" and "Timezone"; Buffnik read only the older "Exercise Name" / "Set Order" layout and said the file was not a Strong export. Both layouts now work. Tested on a real export: 185 workouts from May 2021 to December 2026.
- Timed and cardio sets from Strong (Stairmaster, walking, rowing) are kept with their time and distance, so they show in charts and history.
- Assisted sets ("-70 lb") keep the assistance, as with shared workouts.
- Each workout's time zone from the export is used, so workouts logged while travelling line up with Health Connect.

## Build 17
- **Training plan** (Train → Plan): one or more goals with weightings (lose weight, build strength, build muscle, improve cardio, general fitness), focus areas (chest, back, shoulders, arms, core, legs, glutes), sessions a week (any days), minutes a session, and a rotation of sessions (full body, upper, lower, push, pull, legs, arms, core, cardio) suggested from the goals and editable. Written recommendations for sets, reps, rest, progression and cardio follow the goals.
- **Gyms and equipment:** Equinox, Home, Hotel gym and Outside to start with; edit what each has, add your own.
- **Next up:** the Train tab shows the plan's next session and "Build it". Finishing that session moves the plan on.
- **Build a session:** pick the type, gym, time and extra focus; Buffnik picks exercises your gym has (favouring ones you already do), sets, reps and rest from your goals, fits the time, and adds a cardio finisher when weight loss or cardio matter. Shuffle for different picks; start it or save it as a routine.
- **Targets for today:** in a workout, choose Take it easy, Maintain or Push it. Each exercise gets targets from your last session: add reps until every set reaches the top of your goal's rep range, then add weight (5 lb, 10 lb on barbell leg lifts) and start again at the bottom; easier days are about 10% lighter. A note on each exercise says why.
- **Do a workout again:** tap any past workout (also Strong imports) and "Do this workout again" for the same exercises and sets, last time's numbers as targets.
- **Ask an AI, by copy and paste:** the plan, session builder and targets each share a prompt (with your goals, gym and recent workouts) to any AI app, or copy it. Paste the answer back (Train → Plan → Paste, or share it to Buffnik) to start or save the session, apply targets, or use the AI's rotation and tips. Buffnik itself sends nothing over the internet.
- **Reminders follow the plan:** with a plan, the daily nudge comes only when you are falling behind your weekly count (or it has been longer than usual since your last session) and names the next session.
- **Strong history:** Train → Import your Strong history (Strong → Settings → Export Strong Data → Buffnik) brings in every past workout for charts, records and repeating; workouts from before the game started earn no XP.

## Build 16
- **Log workouts in Buffnik.** The Workouts tab is now **Train**. Start an empty workout or a routine, add exercises, and tick sets. Empty fields use the grey value (the routine's target, the same set last time, or the set above), so you can tick straight through. Ticking a set closes the keyboard. Tap a set number to mark it warm-up, drop or failure; hold it to delete the set. The workout keeps its real start and end time, so it counts like any other workout (20 minutes or more). A workout in progress survives closing the app.
- **Rest timer.** Ticking a set starts the exercise's rest (90 seconds unless you change it; tap the rest time on an exercise to change it). The timer shows at the top with −15, +15 and Skip, and a notification alerts you when rest is over, also with the screen off (needs notifications allowed in Settings).
- **Routines, unlimited.** Make and edit routines (sets, warm-up sets, reps, optional weight, rest per exercise), start them, and save a finished workout as a routine or update its routine with today's exercises.
- **Exercise list.** About 150 common exercises named the way Strong names them, so they join up with your Strong history, plus every exercise in your history and your own.
- **Charts.** Train → Exercises & charts: for each exercise, estimated 1-rep max, heaviest weight and volume (reps for bodyweight, assistance for assisted exercises, time and distance for cardio) over 3 months, 1 year or all time, with records and history. Tap the chart to read a day.
- **Body.** Train → Body: weight, body fat, muscle mass and fat-free mass over time. Muscle mass is worked out the way Renpho shows it (fat-free mass minus bone mass). Buffnik now also reads bone mass from Health Connect; without it, muscle mass is estimated at 95% of fat-free mass [inference: from one Renpho reading] and shown hollow.
- **After a workout:** length, sets, XP, coins, level-ups, new personal records and loot.
- **Heart rate** from the ring is added to workouts logged in Buffnik once it reaches Health Connect, so hard minutes count.
- Assisted sets shared from Strong (for example "-70 lb") keep the assistance, for the assisted chart.

## Build 15
- **Share one workout from Strong.** Open a workout in Strong, tap Share and choose Buffnik. The text Strong sends ("Set 1: 55 lb × 12 reps" lines) now imports straight away. Before, only the CSV from Export Strong Data worked, and a shared workout showed "That did not look like a Strong export".
  - Assisted sets ("-70 lb") count as bodyweight. Timed sets such as Stairmaster or Walking add their minutes to the workout's length. Warm-up sets marked W are recognised.
  - Strong's shared text has no duration, so the 6-working-set rule applies: 6 or more working sets count, with the length estimated at 3 minutes a set. Tap the workout on the Workouts tab to set its real length.
  - Sharing the same workout twice, or importing it again later from the CSV export, counts it once.
- If Buffnik cannot read what was shared, the import screen shows what it received, so it can be copied and sent for a fix.

## Build 14
- **Worn gear is drawn on the character.** Equipped items now appear on the figure on the Hero tab and the Home tab, placed by slot: head items above the head, face items over the eyes, body items on the torso, gloves and watches at the hands, boots at the feet, bags behind and to the side, weapons at the side and other accessories floating beside the figure. [inference: items are flat front-view pictures, so they sit on the character like stickers and do not bend around the body or replace the outfit.]
- **Fit each item.** On the Hero tab, tap a worn item to move it (arrows) or resize it (Smaller, Bigger), or Reset. The fit is saved per character, so each base character can have its own.

## Build 13
- **Sheet import: Auto cutting.** The default "Joining nearby parts" setting now cuts the sheet three ways and keeps the cut whose item and outfit counts match your pasted list. On a real Gemini sheet (4 outfits, 24 items) it finds all 29 pieces. The settings card says which cut it used.
- The Gemini prompt now also asks for no glow, no stray extra figures and clear space between the character band and the items.

## Build 12
- **Sheet import: fewer merged pieces.** A faint glow or halo around an item no longer joins it to its neighbours. "Split more" now cuts at the pixel level and separates items that sit close together, instead of still joining anything within about 10 pixels. Pieces inside another piece's outline are only folded into it when they are much smaller.

## Build 11

### Strong imports
- **Workouts logged in Strong after the fact now count.** Strong times the app session, not the workout, so sets entered at the end give a timer of a few minutes. A Strong workout with at least 6 working sets (warm-ups excluded) now counts even when the timer is under 20 minutes. Its length is estimated at 3 minutes per working set, never below 20 minutes. [proposal: 6 sets and 3 minutes per set]
- **Set the real length of any workout.** Tap a workout on the Workouts tab and enter how long it took. The length you set survives re-importing the same Strong file, and "Back to the recorded length" undoes it.
- **The Workouts tab says why a workout is not counted** (under 20 minutes) and which lengths are estimated or set by hand.
- **The import summary reports** how many workouts counted by their sets and how many are still too short.
- **Newer Strong exports are read correctly.** Headers such as "Duration (sec)" and "Weight (kg)" are accepted. When the file names kg or lb, that unit is used instead of the one chosen on the import screen. Durations written as 1:05:00 are also read. [inference: some Strong versions export this way; it was seen in a third-party sample, not in Strong's documentation.]

### Shop
- **The treat budget counts up.** The Shop card reads "$X of $500 unlocked this month". It starts at $0 on the 1st and goes up as treats are bought with coins. The amount still available is a smaller line underneath. Prices, the 10 coins = $1 rate, the $500 ceiling and the monthly roll into the vault are unchanged.

### Art packs and gear
- Import a character sheet from one image (made with Gemini): cut into the base character, optional alternate outfits and shop items. See `docs/gemini-sheet-prompt.md`. Not yet tried on a real Gemini sheet.
- Gear items with equip slots, shown beside the character on the Hero tab. Gear costs 60 / 200 / 500 / 1,500 coins by rarity [proposal] and drops as loot together with outfits.
- Images shared to Buffnik open the sheet import.

## Build 10
- Fixes the launch crash in build 9 (the code shrinker removed a WorkManager class). Shrinking is off.

## Build 9
- Hero tab with 5 character slots, drawn figure with 5 build tiers, wardrobe and art-pack zip import.
- Shop: editable treats, Steam wishlist, buying looks with coins.
- Backup and restore through the share sheet. Heart-rate intensity from Health Connect.
