const gap = 6;
const columnGap = 10;
const columnInset = 8;
const cardsTop = 40;

function boardColumns(columns, widths, collapsed, cards, describe) {
    let x = 0;
    return columns.map((column, index) => {
        const width = widths[index];
        let y = 0;
        const items = cards.filter((card) => card.status === column.id).map((card) => {
            const summary = describe(card);
            const item = { card, y, height: summary.height, summary };
            y += item.height + gap;
            return item;
        });
        const result = { column, x, width, items, collapsed: collapsed[index] };
        x += width + columnGap;
        return result;
    });
}

function landingAt(columns, scroll, point, viewport, source, previous) {
    if (point.x < 0 || point.x >= viewport.width || point.y < 0 || point.y >= viewport.height) return;
    const x = point.x + scroll.x;
    const lane = columns.find((item) => x >= item.x && x < item.x + item.width);
    if (!lane || lane.collapsed) return;
    const xInViewport = lane.x + columnInset - scroll.x;
    const topInViewport = cardsTop - (scroll.columns.get(lane.column.id) ?? 0);
    const y = point.y - topInViewport;
    let removed = 0;
    let end = 0;
    let afterSlot = false;
    const tolerance = previous?.status === lane.column.id ? 12 : 0;
    for (const item of lane.items) {
        if (item.card.id === source) {
            removed = item.height + gap;
            continue;
        }
        afterSlot ||= item.card.id === previous?.before;
        if (y < item.y - removed + item.height / 2 + (afterSlot ? tolerance : -tolerance)) {
            return { status: lane.column.id, before: item.card.id, x: xInViewport, y: topInViewport + item.y - removed };
        }
        end = item.y - removed + item.height + gap;
    }
    return { status: lane.column.id, x: xInViewport, y: topInViewport + end };
}

module.exports = { boardColumns, landingAt, gap, columnGap, columnInset, cardsTop };
