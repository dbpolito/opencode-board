// Rune settles unprompted store updates and native drops in place. Drive the
// short visual transitions explicitly; saved positions always change immediately.
function boardMotion(ctx, changed) {
    const App = ctx.GetService("App");
    const tracks = new Map();
    let clock;

    function clear() {
        if (clock) task.cancel(clock);
        clock = undefined;
        tracks.clear();
    }

    App.ReducedMotionChanged.Connect(() => {
        if (App.ReducedMotion()) {
            clear();
            changed.Fire();
        }
    });
    ctx.Disposing.Connect(clear);

    function start(key, from, to, seconds) {
        if (App.ReducedMotion()) return;
        tracks.set(key, { from, to, seconds, elapsed: 0 });
        if (clock) return;
        clock = task.spawn(async () => {
            while (tracks.size) {
                const dt = await task.wait();
                for (const [id, track] of tracks) {
                    track.elapsed += dt;
                    if (track.elapsed >= track.seconds) tracks.delete(id);
                }
                changed.Fire();
            }
            clock = undefined;
        });
    }

    function value(key, fallback) {
        const track = tracks.get(key);
        if (!track) return fallback;
        const remaining = (1 - track.elapsed / track.seconds) ** 3;
        return track.to.map((end, i) => end + (track.from[i] - end) * remaining);
    }

    return { start, value };
}

function cardPositions(board) {
    const columns = new Map(board.columns.map((column, i) => [column.id, { index: i, count: 0 }]));
    const positions = new Map();
    for (const card of board.cards) {
        const column = columns.get(card.status);
        if (column) positions.set(card.id, { status: card.status, column: column.index, order: column.count++ });
    }
    return positions;
}

module.exports = { boardMotion, cardPositions };
