---
name: landing-page
description: Design a marketing landing page as editable layers, from a short brief to a full desktop frame with hero, proof, features, pricing or sign-up, and footer. Use when asked for a landing page, a homepage, a product page, or a launch page.
---

# Landing page

Build one desktop frame, 1440 wide, that reads top to bottom as a single argument for the product.

## Before you draw

1. Read the file's design memory and brand first: rules the team wrote, frames pinned as its look, colours, type and voice. Follow them over anything below.
2. List the variables and styles the file already has (`list_variables`, `list_styles`) and the components it offers (`list_components`). Use them instead of new values.
3. If the brief is thin, decide the audience, the one action the page asks for, and three reasons to take it. Write them down in your reply in one line each before drawing.

## Structure

Make each section its own auto-layout frame inside the page frame, named for what it is:

- **Header**: logo or wordmark, three to five links, the main action as a button.
- **Hero**: a headline of at most eight words, one supporting sentence, the main action and a quieter second one, and a visual (product shot, illustration, or a stock photo through `search_stock_photos`).
- **Proof**: customer logos, a number that matters, or one short quote with a name.
- **Features**: three or four, each a title, two lines of text and an icon (`search_icons`, `insert_icon`).
- **Detail**: one deeper section that shows the product working.
- **Pricing or sign-up**: whichever the brief asks for, with the same main action.
- **Footer**: links in columns, legal line.

## Craft

- One type scale: headline, section title, body, small. Body 16–18 px with 1.5 line height.
- One spacing scale in steps of 8; sections 96–128 px apart, content 1120–1200 px wide and centred.
- One accent colour for actions only. Text contrast at least 4.5:1.
- Real copy, never lorem ipsum. Short sentences, the product's own words.
- Build with `render` in a few large calls, section by section, rather than many small edits.

## Finish

Export a screenshot of the frame (`export_image`), look at it, and fix spacing, alignment and contrast before you say you are done. Name every layer you made.

If someone should check it, ask for a review of the frame with `request_review` (the reviews skill says how).
