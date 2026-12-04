---
name: brand-pass
description: Bring the selected frames, or the current page, in line with the team's brand kit and design memory (colours, type, spacing, radius, imagery and voice), replacing stray values with the file's variables and styles. Use when asked to make something on brand, apply the brand, match the brand kit, or clean up off-brand colours and fonts.
---

# Brand pass

## Learn the brand

1. Read the file's design memory and brand: the rules, the pinned reference frames, the colours, type, voice and imagery rules.
2. List the file's variables, styles and components, and the libraries it uses.
3. If there is no brand kit and no memory, say so, and offer to use the most common values in the file as the brand instead.

## Find what drifts

Work on the selection, or the frames of the current page.

- Colours that are not a brand colour or variable (`analyze_colors` groups near-duplicates).
- Fonts, sizes and weights outside the type scale (`analyze_typography`).
- Spacing and radius values off the scale (`analyze_spacing`).
- Hand-built buttons, inputs or cards where the file has a component for them.
- Copy that breaks the voice: tone, terms the team avoids, title or sentence case.
- Images that break the imagery rules.

## Fix

- Bind fills, strokes, text and spacing to the variables (`bind_variable`) or apply the styles (`apply_style`) rather than pasting the same values.
- Swap hand-built parts for instances of the components, keeping their text.
- Rewrite copy in the brand's voice, keeping its meaning.
- Never change a frame a pinned reference shows as the look unless asked.

## Report

List what changed, grouped by colour, type, spacing, components and copy, with counts, and anything you left alone and why.

If someone should check your work, ask for a review of the frames you changed with `request_review` (the reviews skill says how).
