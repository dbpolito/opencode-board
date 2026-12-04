const { labels, moveCard, nextTimestamp } = require("./model");

const string = { type: "string" };
const taskId = { task_id: string };
const target = { session_id: string, server: string };
const fields = {
    title: { type: "string", minLength: 1 },
    description: string,
    labels: { ...string, description: "Comma-separated labels" },
    project: {
        type: ["object", "null"],
        properties: { server: string, directory: string, name: string },
        required: ["server", "directory"],
        additionalProperties: false,
    },
};

const tools = {
    list: ["List board tasks in priority order.", { query: string, column_id: string, label: string, project_directory: string }, []],
    get: ["Read a task's Markdown description, priority, and linked sessions.", taskId],
    create: ["Create a task without starting work. Defaults to the first column.", { ...fields, column_id: string }, ["title"]],
    update: ["Update supplied fields. To check off an item, read the task, change only the matching Markdown checkbox, and send the full description with expected_updated_at. Set project to null to unassign it.",
        { ...taskId, ...fields, expected_updated_at: { type: "number" } }],
    move: ["Move a task to a column at a zero-based position. Omit position to append.", { ...taskId, column_id: string, position: { type: "integer", minimum: 0 } }],
    link_session: ["Link or unlink a session without changing the conversation. Defaults to the calling session.", { ...taskId, ...target, unlink: { type: "boolean" } }],
    start_session: ["Create a linked session and immediately send the task. Inherits the calling model and uses the task project if assigned.", {
        ...taskId, open: { type: "boolean", description: "Open a background tab for the new session." },
    }],
    wait: ["Wait for a linked session's latest outcome and reply. Excludes the calling session. Retry if work is still running.", {
        ...taskId, ...target, timeout_seconds: { type: "integer", minimum: 1, maximum: 20, default: 20 },
    }],
    remove: ["Remove a task without deleting its linked conversations.", taskId],
};

function taskResult(board, card) {
    return { ...card, position: board.cards.filter((item) => item.status === card.status).findIndex((item) => item.id === card.id) };
}

function registerBoardTools(ctx, stores, sessions) {
    const { System, Tabs } = ctx.services;

    function call(name, args, context) {
        if (!stores.toolsEnabled.Get()) throw new Error("Board agent tools are disabled in Rune settings.");
        const board = stores.board.Get();
        function checkColumn(id) {
            if (!board.columns.some((column) => column.id === id)) throw new Error(`Unknown column: ${id}`);
            return id;
        }
        function save(card) {
            const cards = board.cards.some((item) => item.id === card.id)
                ? board.cards.map((item) => item.id === card.id ? card : item)
                : [...board.cards, card];
            const next = { ...board, cards };
            stores.board.Set(next);
            return taskResult(next, card);
        }
        function patch(card) {
            const updated = { ...card, updatedAt: nextTimestamp(card) };
            for (const key of ["title", "description", "labels"]) {
                if (args[key] === undefined) continue;
                if (typeof args[key] !== "string" || (key === "title" && !args[key].trim())) throw new Error(`Invalid ${key}.`);
                updated[key] = key === "title" ? args[key].trim() : args[key];
            }
            if (args.project === null) delete updated.project;
            else if (args.project !== undefined) {
                const project = args.project;
                if (typeof project?.server !== "string" || !project.server.trim() ||
                    typeof project.directory !== "string" || !project.directory.trim()) throw new Error("Invalid project.");
                updated.project = { server: project.server, directory: project.directory };
                if (typeof project.name === "string") updated.project.name = project.name;
            }
            return updated;
        }

        if (name === "list") {
            if (args.column_id !== undefined) checkColumn(args.column_id);
            const query = (args.query ?? "").trim().toLowerCase();
            const cards = board.columns.flatMap((column) => board.cards.filter((card) => card.status === column.id));
            const tasks = cards.filter((card) =>
                (!args.column_id || card.status === args.column_id) &&
                (!args.label || labels(card.labels).includes(args.label)) &&
                (args.project_directory === undefined || (card.project?.directory ?? "") === args.project_directory) &&
                `${card.title} ${card.description} ${card.labels}`.toLowerCase().includes(query)
            ).map((card) => {
                const { description, ...summary } = taskResult(board, card);
                return summary;
            });
            return { columns: board.columns, tasks };
        }
        if (name === "create") {
            if (typeof args.title !== "string" || !args.title.trim()) throw new Error("Title is required.");
            const status = checkColumn(args.column_id ?? board.columns[0].id);
            return save(patch({ id: System.RandomId(), title: "", description: "", labels: "", status, links: [] }));
        }

        const card = board.cards.find((item) => item.id === args.task_id);
        if (!card) throw new Error(`Unknown task: ${args.task_id}`);
        if (name === "get") return taskResult(board, card);
        if (name === "update") {
            if (args.expected_updated_at !== undefined && args.expected_updated_at !== card.updatedAt) {
                throw new Error("Task changed. Read it again before updating.");
            }
            return save(patch(card));
        }
        if (name === "remove") {
            stores.board.Set({ ...board, cards: board.cards.filter((item) => item.id !== card.id) });
            return { task_id: card.id, removed: true };
        }
        if (name === "move") {
            const position = args.position;
            if (position !== undefined && (!Number.isSafeInteger(position) || position < 0)) throw new Error("Invalid position.");
            const next = moveCard(board, card.id, checkColumn(args.column_id ?? card.status), position);
            stores.board.Set(next);
            return taskResult(next, next.cards.find((item) => item.id === card.id));
        }

        const origin = sessions.callingSession(context);
        if (name === "start_session") {
            if (!origin) throw new Error("The calling session's server could not be identified. Open that session in Rune first.");
            return sessions.start(card, origin, args.open
                ? (link) => Tabs.Open({ sessionId: link.id, server: link.server, focus: false })
                : undefined);
        }
        const server = args.server ?? origin?.serverId;
        const id = args.session_id ?? context.sessionId;
        if (name === "link_session") {
            if (!server || !id) throw new Error("Specify a session ID and server key.");
            const links = card.links.filter((link) => link.id !== id || link.server !== server);
            if (!args.unlink) links.push({ id, server });
            return save({ ...card, links, updatedAt: nextTimestamp(card) });
        }
        if (args.server !== undefined && args.session_id === undefined) throw new Error("server requires session_id.");
        const seconds = args.timeout_seconds ?? 20;
        if (!Number.isInteger(seconds) || seconds < 1 || seconds > 20) throw new Error("timeout_seconds must be between 1 and 20.");
        const links = card.links.filter((link) => !(link.id === context.sessionId && (!origin || link.server === origin.serverId)) &&
            (args.session_id === undefined || (link.id === id && (!server || link.server === server))));
        if (!links.length) throw new Error("No matching linked sessions to wait for (the calling session is excluded).");
        return Promise.all(links.map((link) => sessions.waitForReply(link, seconds))).then((results) => ({
            task_id: card.id,
            timed_out: results.some((item) => item.outcome === "timed_out"),
            all_succeeded: results.every((item) => item.outcome === "succeeded"),
            sessions: results,
        }));
    }

    let contributions = [];
    function registerTools() {
        if (!stores.toolsEnabled.Get()) {
            for (const contribution of contributions) contribution.Withdraw();
            contributions = [];
            return;
        }
        if (contributions.length) return;
        contributions = Object.entries(tools).map(([name, [description, properties, required = ["task_id"]]]) =>
            ctx.AddMcpTool({
                name: `board_${name}`, description,
                inputSchema: { type: "object", properties, required, additionalProperties: false },
                call: (args, context) => call(name, args, context),
            }));
    }
    stores.toolsEnabled.Changed.Connect(registerTools);
    registerTools();
}

module.exports = { registerBoardTools };
