---
name: accessibility-pass
description: Review the selected frames, or the current page, for accessibility problems (contrast, text size, touch targets, focus order, alt text, colour-only meaning) and fix what can be fixed in place. Use when asked for an accessibility check, a WCAG pass, an a11y review, or to make a design more readable.
---

# Accessibility pass

Work on the selection; with nothing selected, on the frames of the current page.

## Check

1. **Contrast.** Run `analyze_colors` and read each text layer's colour against what is behind it. Body text needs 4.5:1, large text (24 px, or 19 px bold) and icons that carry meaning 3:1.
2. **Text size.** `analyze_typography`: nothing a person must read below 12 px; body text 14 px or more on desktop, 16 px on phones.
3. **Targets.** Buttons, links and controls at least 44 × 44 px on touch screens, 24 × 24 px on desktop, with space between neighbours.
4. **Meaning.** State shown by colour alone (red error, green success) also needs an icon or words.
5. **Order and labels.** Layers named for what they are, in reading order, so the code and a screen reader follow them. Images that carry meaning get a description in their name or a comment.
6. **Motion and focus.** Prototype animations respect reduced motion; every control has a visible focus state when the file has components for it.

## Fix

- Change colours through the file's variables or styles when the layer uses them; otherwise pick the nearest colour in the palette that passes.
- Resize targets with padding, not by scaling the content.
- Rename layers that are called "Frame 12" or "Rectangle".
- Leave anything that changes the design's intent as a comment on the layer (`add_comment`) instead of changing it.

## Report

End with a short list: what you fixed, and what is left for a person, each with the layer's name.

If someone should check your work, ask for a review of the frames you changed with `request_review` (the reviews skill says how).
