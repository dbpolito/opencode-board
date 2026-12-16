# Board for OpenCode Rune

## Install

Follow the [npm installation instructions](../README.md#install). For local development, see the [development guide](development.md).

## Use the board

- Open a session and click **Board** in its header. You can also use `/board`, **Board: Open board** in the command palette, or **Board** in the panel launcher.
- Create a task with a title, Markdown description, labels, column, and optional project. **New Task from this Session** generates an editable description using the conversation's model and offers to link the conversation on save.
- Click anywhere on a card to open it, or drag from anywhere on it to reorder or move it when filters are clear. The card follows your pointer and the destination reserves a slot; Escape cancels. Drag a column heading to either side of another heading to rearrange columns, or use its menu to reorder, rename, recolor, collapse, or remove it.
- Tick simple Markdown task lists directly in the description. Checkboxes in more complex Markdown are available in a separate **Checklist** section. Right-click a card for quick edit and remove actions.
- Choose **Overlay**, **Split**, or **Full** from the Board options menu. Overlay opens over the board while leaving the conversation available; Split puts details beside the columns; Full uses the entire Board tab. Drag the divider to resize Overlay and Split independently.
- **Start session** uses the current conversation's model and the task's assigned project/server, falling back to the current conversation's directory/server. It links the session and sends the task immediately. Linking or starting a session leaves the card in its current column.
- A card's border animates while a linked session runs. Reduced motion keeps the running indicator steady and disables card and column transitions.

Rune saves its board locally and shares it across windows, projects, and servers. Tasks from Electron are stored separately and are not imported automatically.

## Agent tools

Rune exposes Board tools through its client MCP integration. Toggle them under **Settings → Board**, or click the gear next to the Board title. With tools enabled, agents can list, read, create, update, move, and remove tasks, link sessions, start work, and wait for linked replies. Wait calls accept up to 20 seconds per attempt so they can return within Rune's 30-second plugin-tool deadline. Retry if a linked session is still running.
