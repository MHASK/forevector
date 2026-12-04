---
name: mobile-screen
description: Design a phone app screen or a short flow of screens at real device sizes, with safe areas, touch targets and native-feeling navigation. Use when asked for a mobile screen, an iOS or Android view, an app flow, or onboarding on a phone.
---

# Mobile screen

## Frame

- One frame per screen, 390 × 844 for a modern iPhone or 412 × 915 for Android, unless the brief names a device. Name it for the screen ("Checkout · Payment").
- Leave the status bar (47 px on iPhone) and the home indicator (34 px) clear; keep content inside a 16–20 px side margin.
- Lay screens of a flow out left to right, 80 px apart, in the order a person meets them.

## Before you draw

Read the file's design memory and brand, then reuse its variables, text styles and components. If the file already has screens, match their navigation, radius and spacing.

## Layout

- Use auto layout for every stack; nothing positioned by hand except overlays.
- Navigation: a top bar with the title and at most two actions, and a tab bar of three to five items when the app has sections. Mark the current tab.
- Touch targets at least 44 × 44 px; primary actions full width near the bottom, within thumb reach.
- Lists: rows 56–72 px tall with a clear leading element and one line of secondary text.
- Text: body 16–17 px, never below 12 px; titles 22–28 px.

## States

Show what the screen does when it matters: empty, loading, error and filled. Draw them as extra frames beside the main one when the brief asks for a flow.

## Finish

Export each screen (`export_image`) and check it at its real size: nothing cut off at the edges, nothing under the status bar or home indicator, every tap target big enough.

If someone should check it, ask for a review of the frame with `request_review` (the reviews skill says how).
