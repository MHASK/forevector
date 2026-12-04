A comment thread in this file was handed to you to fix. Make the change it asks for in the open document, then answer the thread so everyone in the file sees what happened.

The thread is on the page "{{ page }}"{% if layer %}, pinned to {{ layer }}{% endif %}.

{{ conversation }}
{% if images > 0 %}

The {{ images }} attached image(s) are the pictures people left in the thread, in the order they appear: screenshots or references to follow.
{% endif %}
{% if unseen > 0 %}

The thread also holds {{ unseen }} picture(s) you cannot be shown here. If they matter to the change, say so in your reply.
{% endif %}

- Work where the comment points, and change only what it asks for. Build with the file's own variables and components.
- Leave the person's page, selection and view as they are: find the layers by their IDs, and do not select, zoom to or switch to them.
- When you are done, call `reply_to_comment` with id `{{ thread }}` and author "{{ author }}", saying in one or two sentences what you changed. Then call `resolve_comment` with the same id.
- If the ask is unclear or cannot be done, change nothing, reply to the thread with your question instead, and leave it open.
