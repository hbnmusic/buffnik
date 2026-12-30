# Making character art with Gemini

Buffnik turns pictures into a character, outfits you can mix, and gear. There are two ways to make them. The same prompts are in the app: Hero, Characters (top right), Prompts for Gemini.

| | One figure per picture | Whole sheet |
|---|---|---|
| Sharpness | Best. The figure can be about twice as large as on a sheet [inference: depends on the size Gemini gives you]. | Good |
| Gives you | One character or one outfit | A character, four outfits and up to 24 items |
| Use it for | Your main character and favourite outfits | Starting a new character, and gear |

A good order: make a sheet, import it, then remake the character and the outfits you like most one at a time with the single-figure prompt, and import those as "Sharper picture".

## How outfits work in Buffnik

- Every outfit from your art is split into three pieces: head, top and legs. Each is bought or found as loot on its own, and any three can be worn together. When you own all three, the whole outfit is yours.
- This works because all outfits of one character are drawn in the same pose and size. That is what the pose rules in the prompts are for. If an outfit is drawn in a different pose, it still works as a whole, but its pieces may not line up with the others.
- The split lines are the neck and the hem of the skirt or coat. Outfits mix best when the neck and the lower legs can be seen.
- Weapons, things worn on the back and accessories are drawn on the character, and you can drag, resize, turn and flip them. Clothing items from the item grid (gloves, boots, hats) are collected and worn but not drawn on the character unless you press Show, because a flat icon does not fit a body.

## Prompt 1: sharper character or new outfit

Attach a picture of your character (the base character cut from the sheet, or the best picture you have). Keep one of the two options under WHAT TO DRAW and delete the other.

```
Create ONE portrait image (9:16) at the highest resolution you can: a single full-body character for a game. Use the attached picture as the reference for the face, hair, body proportions and drawing style.

WHAT TO DRAW: [the same character in the same outfit as the reference, redrawn larger and sharper] OR [the same character in a new outfit: describe it, for example "a long navy winter coat with silver buttons, grey scarf, black boots"]

POSE (the same every time, so outfits can be mixed): standing upright, full body, front view with the head turned very slightly to one side, legs straight and a little apart with a clear gap between them down to the feet, arms relaxed and held slightly away from the body, hands open and empty, feet flat on the same level. Match the pose, the height of the shoulders, hips and knees, and the size of the head to the reference exactly.

STYLE: polished 2D game character art, anime-inspired, clean dark outlines of even thickness, crisp cel shading with one light from the upper left, rich but natural colours, fine detail in the face, hair, fabric and metal. The quality of official key art for a premium mobile RPG.

CLOTHES: the neck is visible between the head and the collar. The lower legs from the knee down are visible: coats, dresses and capes end at the knee or above.

HARD RULES:
- The whole background is one flat solid colour, pure magenta (#FF00FF). No gradient, no floor, no shadow on the ground, no texture.
- No glow, aura, halo or soft shadow around the figure. Edges are clean and sharp.
- Do not use magenta or hot pink anywhere on the figure.
- One figure only. No text, no logo, no frame, no extra poses, no props lying around, nothing in the hands.
- The figure fills about 92% of the image height, from the top of the head to the soles of the feet, with plain magenta on every side. Nothing is cut off.

Reply with the image only.
```

Import it: share the picture to Buffnik, check that "One figure" is selected, then choose New character, New outfit or Sharper picture.

## Prompt 2: a new hero from scratch

For a main character of your own instead of the simple drawn one. Attach a photo if you want them to look like someone.

```
Create ONE portrait image (9:16) at the highest resolution you can: a single full-body original character, the hero of a fitness RPG.

THE HERO: [describe them: for example "a lean, strong man in his thirties with short black hair and a calm smile", or attach a photo and write "based on the attached photo, as a game character"]

OUTFIT: simple starting clothes for training: a fitted charcoal T-shirt, dark joggers that taper at the ankle, white and grey trainers, a thin violet wristband.

POSE (the same every time, so outfits can be mixed): standing upright, full body, front view with the head turned very slightly to one side, legs straight and a little apart with a clear gap between them down to the feet, arms relaxed and held slightly away from the body, hands open and empty, feet flat on the same level.

STYLE: polished 2D game character art, anime-inspired, clean dark outlines of even thickness, crisp cel shading with one light from the upper left, rich but natural colours, fine detail in the face, hair, fabric and metal. The quality of official key art for a premium mobile RPG.

HARD RULES:
- The whole background is one flat solid colour, pure magenta (#FF00FF). No gradient, no floor, no shadow on the ground, no texture.
- No glow, aura, halo or soft shadow around the figure. Edges are clean and sharp.
- Do not use magenta or hot pink anywhere on the figure.
- One figure only. No text, no logo, no frame, no extra poses, no props lying around, nothing in the hands.
- The figure fills about 92% of the image height, from the top of the head to the soles of the feet, with plain magenta on every side. Nothing is cut off.

Reply with the image only.

After this I will ask for new outfits. For each one, keep the face, hair, body, pose and size exactly the same and change only the clothes.
```

Import it as One figure, New character. Then ask for outfits in the same chat and import each as New outfit.

## Prompt 3: whole character sheet

Attach 4 to 8 reference images of the character (varied angles, full body) and fill in the fields in [brackets]. Use a landscape (16:9) picture and download it at full size.

```
Create ONE image: a 2D game asset sheet for a single character. Use the attached reference images as the only source for the character's face, hair, body shape, colours and costume design. Keep the design faithful to the references.

CHARACTER: [character name and where they are from]
TOP BAND: [include, or omit for a sheet with items only]
ITEM FOCUS FOR THIS SHEET: [for example "weapons and things worn on the back", or "accessories, jewellery and props"]
NUMBER OF ITEMS: [24]
ART STYLE: anime, cel-shaded 2D, clean dark outlines, flat colours with simple shading, the same style and lighting on every piece.

LAYOUT (landscape 16:9, strict):
1. Top band (skip this entire point if TOP BAND says omit): the base character on the left, standing, full body from head to feet, front view, neutral pose, arms slightly away from the body, legs a little apart, in the character's signature outfit. To the right of the base character, in one row at the same scale and height, four alternate full-body outfits of the same character (same face, hair, body and exactly the same pose), each clearly different. The neck and the lower legs are visible on every figure: coats and dresses end at the knee or above.
2. Below the top band: a grid of exactly [24] separate items, arranged in rows of [8], filled strictly left to right, then top to bottom. Each item is drawn alone as a game inventory icon, in a front or neutral view, NOT worn by anyone and NOT held by a hand.

HARD RULES:
- The entire background is one flat solid colour, pure magenta (#FF00FF). No gradient, no texture, no floor, no cast shadows on the background, no glow, no vignette.
- Leave a clear gap of plain magenta between every piece, at least 3% of the image width. No piece may touch, overlap or be cut off by another piece or by the image edge. Keep a margin around the whole sheet.
- Each piece is one connected object. A pair (gloves, boots) is drawn as a single pair object, not scattered.
- No text, no numbers, no labels, no captions, no frames, no borders, no grid lines, no watermark anywhere in the image.
- Do not use magenta in any piece.
- No glow, aura, halo, outline glow or soft shadow around any piece, including magic or electronic items.
- Draw only the pieces asked for. No extra figures, faces, ghost images or decorations anywhere on the sheet, and keep every item well clear of the character band.
- Items in the same row are about the same size. Long items such as weapons may be larger, and are drawn upright with the grip at the bottom.
- Mix of items: roughly 60% plain everyday items, 25% nicer ones, 10% elaborate ones, 5% very ornate "legendary" ones. Include items from the character's own world, new items that fit their style, and a few casual or sporty items (sweatband, gym bag, water bottle, trainers) since the sheet is for a fitness game.
- Item categories to cover across the sheet: weapon, back, accessory, head, face, body, hands, feet. Weapons, things worn on the back and accessories are drawn on the character in the game, so make at least half of the items those.

Reply with the image only. Do not write a list.
```

For more than about 24 items, make several sheets and add each one to the same pack. Smaller sheets give larger, more consistent items. [inference: image generators tend to blur and repeat items when asked for 50 or more in one picture.]

## Prompt 4: names for the sheet

Send this in the same chat right after the sheet, and paste the reply into Buffnik when you import. Do not use a list Gemini wrote together with the picture, because it often does not match what was drawn.

```
Look at the sheet image you just made. Ignore any list you wrote earlier. Name each item you can actually see in the item grid, in reading order: left to right, then top to bottom. Reply with a plain text list and nothing else, in exactly this format, one entry per line:

CHARACTER | [character name]             (omit if the sheet has no top band)
OUTFIT | [outfit name] | [rarity]        (the alternate full-body outfits, left to right, not counting the first, base character; omit if none)
1 | [item name] | [slot] | [rarity]      (one line per item)

slot is one of: head, face, body, hands, feet, back, weapon, accessory
rarity is one of: common, rare, epic, legendary
Item names are two to four words and describe what is drawn. The number of lines must equal the number of items in the image.
```

## If the result is off

- Items touching or overlapping: "Regenerate. Keep the character and the item designs, but put at least 3% of the image width of empty magenta between every piece."
- Background not flat or a different colour: "Regenerate with the background as one flat solid magenta (#FF00FF), no gradient and no shadow." A different solid colour also works as long as no piece uses it. Strong colours such as magenta or green cut cleanest.
- An outfit in a different pose: "Regenerate this outfit in exactly the same pose, size and position as the reference picture. Change only the clothes."
- Names do not match the pictures: use prompt 4 again, or edit the list text before importing.
- Text or numbers drawn on the sheet: ask again with "no text of any kind in the image".

## Replacing pictures you already have

- One outfit: import a single figure as Sharper picture and tap the outfit it is for.
- A whole sheet: import the sheet again, choose the pack, then "Replace pictures of sheet 1". Everything you own stays yours. Sheets imported before build 24 were shrunk to 2048 pixels, so importing the original again makes them sharper.

## Cutting settings in the app

"Joining nearby parts" defaults to Auto: it cuts the sheet three ways and keeps the cut whose piece count matches the pasted list. If it is still wrong, pick "Split more" (items stuck together) or "Merge more" (one item cut into two) and cut again.

## What the importer does

- Reads the background colour from the image border and removes it from every pixel, including the soft edges and glows where it is mixed in, so no pink rim is left.
- Finds each separate piece. The largest tall piece is the base character, other tall pieces are outfits, and the rest are items in reading order.
- Measures each figure (neck, hem, legs) so outfits can be mixed.
- Prices by rarity (common, rare, epic, legendary): outfit pieces 70, 200, 500 and 1,350 coins; items 60, 200, 500 and 1,500 [proposal]. The base character is yours from the start.
