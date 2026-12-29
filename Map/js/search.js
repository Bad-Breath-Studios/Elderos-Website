// Name search over the map's markers. Pure: no page, no drawing.

/** Kinds listed first when names match equally well. */
const KIND_ORDER = ['kingdom', 'town', 'island', 'place'];

function rank(name, query) {
    if (name === query) return 0;
    if (name.startsWith(query)) return 1;
    if (name.split(/[^a-z0-9]+/).some((word) => word.startsWith(query))) return 2;
    if (name.includes(query)) return 3;
    return -1;
}

/**
 * Markers whose name or kind label matches the text, best first. Empty text gives nothing.
 * @param labels kind -> the word shown for it (so "bank" finds every bank)
 */
export function search(markers, text, labels = {}, limit = 8) {
    const query = (text || '').trim().toLowerCase();
    if (!query) return [];
    const hits = [];
    for (const marker of markers) {
        const byName = rank(marker.name.toLowerCase(), query);
        const byKind = rank((labels[marker.type] || marker.type).toLowerCase(), query);
        const best = byName >= 0 ? byName : byKind >= 0 ? byKind + 4 : -1;
        if (best < 0) continue;
        const kind = KIND_ORDER.indexOf(marker.type);
        hits.push({ marker, best, kind: kind < 0 ? KIND_ORDER.length : kind });
    }
    hits.sort((a, b) => a.best - b.best || a.kind - b.kind || a.marker.name.localeCompare(b.marker.name)
        || a.marker.id.localeCompare(b.marker.id));
    return hits.slice(0, limit).map((hit) => hit.marker);
}
