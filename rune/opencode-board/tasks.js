const ui = require("@opencode/ui");
const { descriptionBlocks, moveCard, nextTimestamp, projectKey, projectTitle } = require("./model");

const button = (text, onPress, props) => ui.button({ text, onPress, size: "small", ...props });
const weak = (text) => ui.text(text, { size: 12, color: "text-weak" });

function taskDialogs(ctx, stores, sessions, projects) {
    const { Dialog, I18n, Sessions, System, Tabs, Toast } = ctx.services;
    const { board, starting } = stores;
    const changed = ctx.CreateSignal();
    const title = ctx.CreateEditor();
    const description = ctx.CreateEditor();
    const labels = ctx.CreateEditor();
    let form;
    let generation;
    let detailId;

    // Rune builds text fields from the editor snapshot each time their view renders.
    for (const editor of [title, description, labels]) {
        editor.Changed.Connect(() => changed.Fire());
        editor.KeyPressed.Connect((key) => {
            if (key === "Escape" && form?.inPanel) cancelEdit();
        });
    }
    board.Changed.Connect(() => changed.Fire());
    starting.Changed.Connect(() => changed.Fire());
    Tabs.Changed.Connect(() => changed.Fire());

    function lookup(id) {
        return board.Get().cards.find((item) => item.id === id);
    }

    function update(id, transform) {
        const current = board.Get();
        const card = current.cards.find((item) => item.id === id);
        if (!card) return;
        const patch = transform(card);
        if (patch) board.Set({
            ...current,
            cards: current.cards.map((item) => item.id === id ? { ...patch, updatedAt: nextTimestamp(card) } : item),
        });
    }

    function open(id, inPanel = true) {
        if (!lookup(id)) return;
        if (form) {
            title.Focus();
            return;
        }
        detailId = id;
        changed.Fire();
        if (!inPanel) Dialog.Open("task");
    }

    function cancelEdit() {
        if (generation) task.cancel(generation);
        generation = undefined;
        form = undefined;
        changed.Fire();
    }

    function closeDetail() {
        if (Dialog.IsOpen("task")) Dialog.Close();
        detailId = undefined;
        if (form?.inPanel) cancelEdit();
        changed.Fire();
    }

    function edit(options) {
        if (form) {
            title.Focus();
            return false;
        }
        const origin = Sessions.Routed();
        const card = options.card;
        const project = options.project === undefined && origin?.directory
            ? { server: origin.serverId, directory: origin.directory }
            : options.project;
        const link = origin ? { id: origin.id, server: origin.serverId } : undefined;
        form = {
            card,
            status: card?.status ?? options.status ?? board.Get().columns[0].id,
            project: projectKey(card ? card.project : project),
            initialProject: card ? card.project : project,
            link, linked: !!options.summarize,
            preview: false, loading: !!options.summarize,
            inPanel: !!options.inPanel,
        };
        title.SetText(card?.title ?? (options.summarize ? origin.title : ""));
        description.SetText(card?.description ?? "");
        labels.SetText(card?.labels ?? "");
        changed.Fire();
        if (form.inPanel) title.Focus();
        else Dialog.Open("editor");
        return true;
    }

    function fromSession() {
        const origin = Sessions.Routed();
        if (!origin || !edit({ summarize: true })) return;
        const pending = form;
        generation = task.spawn(async () => {
            try {
                const summary = await sessions.summarize(origin);
                if (form === pending) description.SetText(summary);
            } catch (error) {
                if (form === pending) Toast.Error("Could not generate a description", error.message);
            } finally {
                if (form === pending) {
                    generation = undefined;
                    pending.loading = false;
                    changed.Fire();
                }
            }
        });
    }

    function save() {
        const value = board.Get();
        const name = title.Text().trim();
        if (!form || form.loading) return;
        if (!name) {
            Toast.Error("Enter a task title");
            title.Focus();
            return;
        }
        if (!value.columns.some((column) => column.id === form.status)) {
            Toast.Error("Column was removed", "Choose a column and try again.");
            return;
        }
        const original = form.card;
        const card = original && value.cards.find((item) => item.id === original.id);
        if (original && (!card || card.updatedAt !== original.updatedAt)) {
            Toast.Error("Task changed", "Close the editor and reopen the task before editing it again.");
            return;
        }
        const assignment = [...projects(), form.initialProject].find((item) => item && projectKey(item) === form.project);
        if (form.project !== "none" && !assignment) {
            Toast.Error("Project is unavailable", "Choose another project and try again.");
            return;
        }
        const next = {
            id: card?.id ?? System.RandomId(),
            title: name, description: description.Text(), labels: labels.Text(), status: form.status,
            links: card?.links ?? (form.linked && form.link ? [form.link] : []),
            updatedAt: nextTimestamp(card ?? {}),
        };
        if (assignment) next.project = assignment;
        board.Set({
            ...value,
            cards: card && card.status === next.status
                ? value.cards.map((item) => item.id === card.id ? next : item)
                : [...value.cards.filter((item) => item.id !== next.id), next],
        });
        const inPanel = form.inPanel;
        cancelEdit();
        if (card || inPanel) open(next.id, inPanel);
        else Dialog.Close();
    }

    function renderEditor() {
        changed.Version();
        if (!form) return null;
        const selected = form.initialProject;
        const options = projects();
        const keys = form.inPanel ? ["Escape"] : undefined;
        if (selected && !options.some((item) => projectKey(item) === projectKey(selected))) options.unshift(selected);
        return ui.col({ key: "task-form", pad: 16, gap: 8, w: "full", minH: 0, shrink: true, scrollY: !!form.inPanel }, [
            ui.row({ align: "center" }, [
                ui.text(form.card ? "Edit task" : "New task", { size: 16, weight: "semibold" }),
                ui.spacer(),
                ...(form.inPanel ? [button("Close", closeDetail, { variant: "ghost" })] : []),
            ]),
            weak("Title"),
            ui.field({ key: "task-title", editor: title, label: "Title", placeholder: "What needs to be done?", w: "full", keys }),
            ui.row({ align: "center", gap: 6 }, [
                weak("Description"),
                ui.spacer(),
                button("Write", () => {
                    form.preview = false;
                    changed.Fire();
                    description.Focus();
                }, { pressed: !form.preview, disabled: form.loading }),
                button("Preview", () => { form.preview = true; changed.Fire(); }, { pressed: form.preview, disabled: form.loading }),
            ]),
            form.loading ? weak("Generating description…") : form.preview
                ? ui.markdown({ source: description.Text() || "_No description._", w: "full", minH: 72 })
                : ui.col({ key: "description-area", onPress: () => description.Focus() }, [
                    ui.field({
                    key: "task-description", editor: description, label: "Description", placeholder: "Markdown description",
                    multiline: true, w: "full", h: 128, keys,
                    // Rune builds that submit Enter in this field still need to insert a line break.
                    onSubmit: () => description.Insert("\n"),
                    }),
                ]),
            weak("Labels"),
            ui.field({ key: "task-labels", editor: labels, label: "Labels", placeholder: "Comma-separated labels", w: "full", keys }),
            weak("Column"),
            ui.select({
                label: "Column", value: form.status, placeholder: "Choose a column",
                options: board.Get().columns.map((column) => ({ value: column.id, label: column.title })),
                onChange: (event) => { form.status = event.value; changed.Fire(); },
            }),
            weak("Project"),
            ui.select({
                label: "Project", value: form.project,
                options: [{ value: "none", label: "No project" }, ...options.map((item) => ({ value: projectKey(item), label: projectTitle(item) }))],
                onChange: (event) => { form.project = event.value; changed.Fire(); },
            }),
            ...(!form.card && form.link ? [ui.checkbox({
                text: "Link current session", checked: form.linked,
                onChange: (event) => { form.linked = !!event.checked; changed.Fire(); },
            })] : []),
            ui.row({ gap: 8 }, [
                ui.spacer(),
                button("Cancel", () => {
                    const inPanel = form.inPanel;
                    cancelEdit();
                    if (!inPanel) Dialog.Close();
                }, { variant: "ghost" }),
                button("Save task", save, { disabled: form.loading || !title.Text().trim(), variant: "primary" }),
            ]),
        ]);
    }

    async function remove(card) {
        if (!await Dialog.ConfirmAsync({
            title: `Remove ${card.title}?`, body: "Linked sessions will stay in OpenCode.", destructive: true, confirmLabel: "Remove task",
        })) return;
        const value = board.Get();
        board.Set({ ...value, cards: value.cards.filter((item) => item.id !== card.id) });
        if (detailId === card.id) closeDetail();
    }

    async function move(card) {
        const status = await Dialog.SelectAsync({
            title: "Move task", value: card.status,
            options: board.Get().columns.map((column) => ({ value: column.id, label: column.title })),
        });
        if (status) board.Set(moveCard(board.Get(), card.id, status));
    }

    async function start(card) {
        try {
            await sessions.start(card, Sessions.Routed(), (link) => {
                closeDetail();
                Tabs.Open({ sessionId: link.id, server: link.server });
            });
        } catch (error) {
            Toast.Error("Could not start session", error.message);
        }
    }

    function renderTask(view, inPanel = false) {
        const card = lookup(detailId);
        const origin = Sessions.Routed();
        const linked = card?.links.map((link) => Sessions.Get(link.id, link.server));
        const version = JSON.stringify([changed.Version(), inPanel, origin?.id, origin?.serverId, linked?.map((item) => item?.version)]);
        return view.Memo("task", version, () => {
            if (!card) return ui.col({ pad: 16 }, [weak("This task was removed.")]);
            const { blocks, remaining } = descriptionBlocks(card.description);
            const alreadyLinked = origin && card.links.some((link) => link.id === origin.id && link.server === origin.serverId);
            const column = board.Get().columns.find((item) => item.id === card.status);
            const checkbox = (item) => ui.checkbox({
                key: `check-${item.offset}`, text: item.text || "Checklist item", checked: item.checked,
                onChange: (event) => update(card.id, (current) => {
                    if (current.description !== card.description) {
                        Toast.Error("Description changed", "Use the updated checklist and try again.");
                        return;
                    }
                    const source = current.description;
                    return { ...current, description: source.slice(0, item.offset) + (event.checked ? "x" : " ") + source.slice(item.offset + 1) };
                }),
            });
            const content = ui.col({ pad: 16, gap: 12, w: "full", grow: 1, minH: 0, shrink: true, scrollY: true }, [
                ui.row({ align: "start", gap: 4 }, [
                    ui.text(card.title, { size: 16, weight: "semibold", grow: 1, minW: 0 }),
                    ui.iconButton({ icon: "edit-task", label: "Edit task", help: "Edit task", size: "small", onPress: () => edit({ card, inPanel }) }),
                    ui.iconButton({ icon: "remove-task", label: "Remove task", help: "Remove task", size: "small", color: "status-danger", onPress: () => remove(card) }),
                ]),
                ui.row({}, [button(column?.title ?? "Move task", () => move(card), { label: "Move task", help: "Change column" })]),
                weak([
                    card.project ? `Project: ${projectTitle(card.project)}` : "No project",
                    card.updatedAt ? `Updated ${I18n.Date(card.updatedAt, "monthDayYear")}` : "",
                    card.labels,
                ].filter(Boolean).join("  ·  ")),
                ui.divider(),
                weak("Description"),
                ...blocks.flatMap((block) => block.rows ? block.rows.map(checkbox) : [ui.markdown({ source: block.text, w: "full" })]),
                ...(!blocks.length ? [weak("No description")] : []),
                ...(remaining.length ? [weak("Checklist"), ...remaining.map(checkbox)] : []),
                ui.divider(),
                weak("Linked sessions"),
                ...(!card.links.length ? [ui.text("Start a new session with this task, or link the current session. Task status stays manual.", {
                    w: "full", wrap: true, size: 12, color: "text-weak",
                })] : []),
                ...card.links.map((link, index) => ui.row({ key: JSON.stringify([link.server, link.id]), gap: 6, align: "center" }, [
                    button(linked[index]?.title || link.id, () => {
                        if (Tabs.Open({ sessionId: link.id, server: link.server })) closeDetail();
                        else Toast.Error("Could not open session", "Check that its server is connected.");
                    }, { variant: "ghost", grow: 1, minW: 0 }),
                    ...(linked[index]?.busy ? [weak("Running")] : []),
                    button("Unlink", () => update(card.id, (current) => ({
                        ...current, links: current.links.filter((item) => item.id !== link.id || item.server !== link.server),
                    })), { variant: "ghost" }),
                ])),
                ui.row({ gap: 8, wrap: true }, [
                    button("Start session", () => start(card), { variant: "neutral", disabled: !origin, loading: !!starting.Get()[card.id] }),
                    button("Link current session", () => update(card.id, (current) => {
                        const link = { id: origin.id, server: origin.serverId };
                        if (current.links.some((item) => item.id === link.id && item.server === link.server)) return;
                        return { ...current, links: [...current.links, link] };
                    }), { disabled: !origin || !!alreadyLinked, variant: "neutral" }),
                ]),
            ]);
            if (!inPanel) return content;
            return ui.col({ w: "full", h: "full", minH: 0 }, [
                ui.row({ px: 12, py: 6, align: "center" }, [
                    weak("Task details"),
                    ui.spacer(),
                    ui.iconButton({ icon: "close", label: "Close task details", size: "small", onPress: closeDetail }),
                ]),
                ui.divider(),
                content,
            ]);
        });
    }

    ctx.AddDialog({ id: "editor", title: "Task editor", size: "tall", render: renderEditor, onDismiss: cancelEdit });
    ctx.AddDialog({ id: "task", title: "Board task", size: "tall", render: (view) => renderTask(view), onDismiss: closeDetail });
    return {
        open, edit, fromSession, remove, closeDetail,
        selected: () => detailId,
        renderDetail(view) {
            changed.Version();
            if (form?.inPanel) return renderEditor();
            if (lookup(detailId)) return renderTask(view, true);
            return null;
        },
    };
}

module.exports = { taskDialogs };
