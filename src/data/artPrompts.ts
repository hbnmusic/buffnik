/** Prompts for an image AI such as Gemini. Buffnik never sends them anywhere: they are shared or copied by hand. */

const RULES = `HARD RULES:
- The whole background is one flat solid colour, pure magenta (#FF00FF). No gradient, no floor, no shadow on the ground, no texture.
- No glow, aura, halo or soft shadow around the figure. Edges are clean and sharp.
- Do not use magenta or hot pink anywhere on the figure.
- One figure only. No text, no logo, no frame, no extra poses, no props lying around, nothing in the hands.
- The figure fills about 92% of the image height, from the top of the head to the soles of the feet, with plain magenta on every side. Nothing is cut off.`;

const POSE = `POSE (the same every time, so outfits can be mixed): standing upright, full body, front view with the head turned very slightly to one side, legs straight and a little apart with a clear gap between them down to the feet, arms relaxed and held slightly away from the body, hands open and empty, feet flat on the same level.`;

const STYLE = `STYLE: polished 2D game character art, anime-inspired, clean dark outlines of even thickness, crisp cel shading with one light from the upper left, rich but natural colours, fine detail in the face, hair, fabric and metal. The quality of official key art for a premium mobile RPG.`;

/** One figure per image, so it is several times sharper than a figure on a sheet. */
export const FIGURE_PROMPT = `Create ONE portrait image (9:16) at the highest resolution you can: a single full-body character for a game. Use the attached picture as the reference for the face, hair, body proportions and drawing style.

WHAT TO DRAW: [the same character in the same outfit as the reference, redrawn larger and sharper] OR [the same character in a new outfit: describe it, for example "a long navy winter coat with silver buttons, grey scarf, black boots"]

${POSE} Match the pose, the height of the shoulders, hips and knees, and the size of the head to the reference exactly.

${STYLE}

CLOTHES: the neck is visible between the head and the collar. The lower legs from the knee down are visible: coats, dresses and capes end at the knee or above.

${RULES}

Reply with the image only.`;

/** For a first character, with or without photos. */
export const HERO_PROMPT = `Create ONE portrait image (9:16) at the highest resolution you can: a single full-body original character, the hero of a fitness RPG.

THE HERO: [describe them: for example "a lean, strong man in his thirties with short black hair and a calm smile", or attach a photo and write "based on the attached photo, as a game character"]

OUTFIT: simple starting clothes for training: a fitted charcoal T-shirt, dark joggers that taper at the ankle, white and grey trainers, a thin violet wristband.

${POSE}

${STYLE}

${RULES}

Reply with the image only.

After this I will ask for new outfits. For each one, keep the face, hair, body, pose and size exactly the same and change only the clothes.`;

/** The whole sheet: one character, four outfits and a grid of items. */
export const SHEET_PROMPT = `Create ONE image: a 2D game asset sheet for a single character. Use the attached reference images as the only source for the character's face, hair, body shape, colours and costume design. Keep the design faithful to the references.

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

Reply with the image only. Do not write a list.`;

/** Sent after the sheet, in the same chat. */
export const LIST_PROMPT = `Look at the sheet image you just made. Ignore any list you wrote earlier. Name each item you can actually see in the item grid, in reading order: left to right, then top to bottom. Reply with a plain text list and nothing else, in exactly this format, one entry per line:

CHARACTER | [character name]             (omit if the sheet has no top band)
OUTFIT | [outfit name] | [rarity]        (the alternate full-body outfits, left to right, not counting the first, base character; omit if none)
1 | [item name] | [slot] | [rarity]      (one line per item)

slot is one of: head, face, body, hands, feet, back, weapon, accessory
rarity is one of: common, rare, epic, legendary
Item names are two to four words and describe what is drawn. The number of lines must equal the number of items in the image.`;

export interface ArtPrompt {
  id: string;
  title: string;
  about: string;
  text: string;
}

export const ART_PROMPTS: ArtPrompt[] = [
  { id: 'figure', title: 'Sharper character or new outfit', about: 'One large figure per image. Attach a picture of your character. The sharpest art you can get.', text: FIGURE_PROMPT },
  { id: 'hero', title: 'A new hero from scratch', about: 'For your own main character. Describe them or attach a photo.', text: HERO_PROMPT },
  { id: 'sheet', title: 'Character sheet', about: 'One character, four outfits and 24 items in one image.', text: SHEET_PROMPT },
  { id: 'list', title: 'Names for a sheet', about: 'Send this after the sheet, in the same chat, then paste the reply when you import.', text: LIST_PROMPT },
];
