---
name: design-system-tidy
description: Tidy a file's design system: merge near-duplicate colours and type into variables and styles, name layers and components clearly, group variants into component sets, and remove unused styles. Use when asked to clean up a file, organise components, set up tokens or variables, or prepare a file for handoff.
---

# Design system tidy

Change structure, not looks: after the tidy every frame should render the same.

## Survey

1. `list_variables`, `list_styles`, `list_components` and `analyze_colors`, `analyze_typography`, `analyze_spacing` across the file.
2. Read the design memory for naming rules the team already set.
3. Write the plan in your reply before changing anything: which values become which variables, which components merge, what gets renamed.

## Tokens

- Colours: one collection, named by role (`text/primary`, `surface/raised`, `accent/default`), with modes for light and dark when the file has both.
- Merge colours that differ by less than a step a person would notice into one variable, then bind every use to it (`bind_variable`).
- Spacing and radius: a number collection on a scale of 4 or 8.
- Type: text styles for each size and weight in use, named by role (`Heading/L`, `Body/M`).

## Components

- Name components `Category/Name`, and variants with properties (`Size=Small, State=Hover`).
- Group variants of one thing into a component set (`combine_as_variants`).
- Turn repeated hand-built groups into components (`convert_to_components`) and swap the copies for instances.

## Clean up

- Rename layers still called "Frame", "Group" or "Rectangle" by what they are.
- Remove styles and variables nothing uses, after listing them in your reply.
- Run `lint` and fix what it reports.

## Report

Summarise the new collections, styles and components, what merged, and anything a person should decide.

If someone should check your work, ask for a review of the frames you changed with `request_review` (the reviews skill says how).
