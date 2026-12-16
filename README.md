# Board

Keep a Kanban board beside your OpenCode conversations. Write tasks in Markdown, track checklists and start a session from a card.

[npm](https://www.npmjs.com/package/opencode-board) · [Usage](https://github.com/dbpolito/opencode-board/blob/master/docs/usage.md) · [Agent tools](https://github.com/dbpolito/opencode-board/blob/master/docs/tools.md) · [MIT license](https://github.com/dbpolito/opencode-board/blob/master/LICENSE)

[![Watch the Board demo: agents managing tasks and checklists beside the conversation](https://raw.githubusercontent.com/dbpolito/opencode-board/master/docs/assets/demo-preview.jpg)](https://github.com/dbpolito/opencode-board/blob/master/docs/assets/demo.mp4)

## Install

Run this on the machine running OpenCode Dev (Rune).

```sh
opencode plugin add opencode-board
```

Approve `server-write` so Board can create sessions and send prompts. To update, run `opencode plugin update opencode-board`.

## Use the board

Run `/board` in a session. Drag cards between columns or ask your agent:

> Add a task to fix the login form. Include a checklist for keyboard navigation and error messages.

**Start session** sends the task to the agent immediately. Linked sessions appear on the card. You decide when to move it to Done.

Board saves tasks locally across projects. You can turn off agent tools in **Settings → Board**.

## Upgrading from an older install

If you installed a ZIP, move `opencode-board` out of Rune's `plugins` folder and reload plugins. The manual copy takes priority over npm. Leave `plugin-data` in place.

For Electron, use [opencode-board@0.3.1](https://github.com/dbpolito/opencode-board/tree/v0.3.1).
