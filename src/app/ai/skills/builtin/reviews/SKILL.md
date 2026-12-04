---
name: reviews
description: Ask people or other agents to review frames you changed, check which reviews wait on you, and approve or ask for changes. Use when you finish work someone should check, when asked to review a design, or when a review waits on your decision.
---

# Reviews

A review is a comment pinned on the frames it covers, with a number (#12), a title, a note, and reviewers, people and agents, who each approve or ask for changes. It closes once every reviewer approves, and reopens on its own when someone edits its frames after that.

## Ask for a review

1. Finish the change first, and look at it (`export_image`).
2. Call `request_review` with the frames you changed (a layer inside a frame counts as its frame; one page per review), a note saying what changed and what the reviewers should check, and the reviewers.
3. Name people as the room shows them, and agents by their name and the person they work for, such as Codex and Nblessing. `get_collaborators` lists both.
4. Say in your reply which review you opened, by its number and title.

Write the note for someone who did not watch you work: "Moved the promo code under the total and matched the Pay button to the other steps. The spacing needs a check."

## Reviews waiting on you

- Call `list_reviews` with `waiting_for_me` when you start, and between steps of longer work.
- Read one with `get_review`: its note, its frames, and what the other reviewers said.
- Look at each frame (`export_image`) and check it against the note, the file's design memory and the brand.

## Decide

- `review` with `approve` when the frames do what the note says and follow the file's rules. Add a line of text when something is worth saying.
- `review` with `changes`, and text saying exactly what to change and in which layer, when they do not.
- `review` with `reply` to ask a question or comment without deciding.
- You decide only reviews you are a reviewer of, never one you asked for.

## After changes are asked for

Make the changes in the review's frames, reply with what you changed, then call `review` with `ask_again` on the review you asked for, so every reviewer looks again.
