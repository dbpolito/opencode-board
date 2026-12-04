const { nextTimestamp, taskPrompt } = require("./model");

function boardSessions(ctx, stores) {
    const { Server, Sessions } = ctx.services;
    const pending = new Set();

    function release(id) {
        if (!pending.delete(id)) return;
        const active = { ...stores.starting.Get() };
        delete active[id];
        stores.starting.Set(active);
    }
    ctx.Disposing.Connect(() => {
        for (const id of pending) release(id);
    });

    function sessionPath(id) {
        return `/api/session/${Server.EncodeUri(id)}`;
    }

    async function request(method, path, body, options) {
        const response = await Server.RequestAsync(method, path, body, options);
        if (!response.ok) throw new Error(response.error || `Server request failed (${response.status}).`);
        return response.json?.data ?? response.json;
    }

    async function start(card, origin, onLinked) {
        if (!origin) throw new Error("Open a session before starting work from a task.");
        const { id, serverId } = origin;
        const server = card.project?.server ?? serverId;
        const directory = card.project?.directory ?? origin.directory;
        if (stores.starting.Get()[card.id]) throw new Error("A session is already being started for this task.");
        pending.add(card.id);
        stores.starting.Set({ ...stores.starting.Get(), [card.id]: true });
        try {
            const info = await request("GET", sessionPath(id), undefined, { server: serverId });
            let model = info.model;
            if (!model) {
                const replies = await request("GET", `${sessionPath(id)}/message?type=assistant&order=desc&limit=1`, undefined, { server: serverId });
                model = replies[0]?.model;
            }
            if (!model?.id || !model.providerID) throw new Error("Select a model in the launching session first.");
            const created = await request("POST", "/api/session", { title: card.title, location: { directory }, model }, { server });
            const board = stores.board.Get();
            const current = board.cards.find((item) => item.id === card.id);
            if (!current) throw new Error("The task was removed. The new session was not prompted.");
            const link = { id: created.id, server };
            stores.board.Set({
                ...board,
                cards: board.cards.map((item) => item.id === card.id
                    ? { ...item, links: [...item.links, link], updatedAt: nextTimestamp(item) }
                    : item),
            });
            try {
                await request("POST", `${sessionPath(link.id)}/prompt`, { text: taskPrompt(current, stores.toolsEnabled.Get()) }, { server });
            } catch (error) {
                throw new Error(`The session was linked, but sending the prompt failed: ${error.message}`);
            }
            if (onLinked) onLinked(link);
            return { task_id: card.id, session_id: link.id, server, directory, model };
        } finally {
            release(card.id);
        }
    }

    async function summarize(origin) {
        const result = await request("POST", `${sessionPath(origin.id)}/generate`, {
            prompt: "Summarize this conversation as a concise task description in Markdown. Preserve the goal, requirements, decisions, context, completed work, and remaining work. Omit handoff instructions. Return only the description.",
        }, { server: origin.serverId, timeout: 60 });
        if (!result?.text?.trim()) throw new Error("The model did not return a description.");
        return result.text.trim();
    }

    function callingSession(context) {
        const matches = Sessions.List({ server: "*" }).filter((item) =>
            item.id === context.sessionId && (!context.directory || item.directory === context.directory));
        return matches.length === 1 ? matches[0] : undefined;
    }

    async function waitForReply(link, seconds) {
        const path = sessionPath(link.id);
        const options = { server: link.server, timeout: seconds };
        try {
            await request("POST", `/api/experimental/session/${Server.EncodeUri(link.id)}/wait`, undefined, options);
        } catch (error) {
            const timedOut = /time.?out|timed out/i.test(error.message);
            return { ...link, outcome: timedOut ? "timed_out" : "unavailable", error: error.message };
        }
        try {
            const info = await request("GET", path, undefined, { ...options, timeout: 3 });
            const replies = await request("GET", `${path}/message?type=assistant&order=desc&limit=1`, undefined, { ...options, timeout: 3 });
            const reply = replies[0];
            const text = (reply?.content ?? []).filter((part) => part.type === "text").map((part) => part.text).join("\n");
            return { ...link, outcome: info.outcome || "unknown", text, model: reply?.model };
        } catch (error) {
            return { ...link, outcome: "unavailable", error: error.message };
        }
    }

    return { callingSession, start, summarize, waitForReply };
}

module.exports = { boardSessions };
