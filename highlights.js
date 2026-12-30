// 重点情報カードの組み立て。公開ページと管理画面のプレビューで共通。
// 先に safe.js と assets/highlight-sanitize.js を読み込むこと。
const HIGHLIGHT_BADGES = { "new": "NEW", "important": "重要", "recruiting": "募集中" };

// 画像の左右。"auto" は並び順で左右交互にする。
function highlightSide(item, index) {
    if (item.image_position === "left" || item.image_position === "right") return item.image_position;
    return index % 2 === 0 ? "left" : "right";
}

function highlightPercent(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 50;
}

function renderHighlightCard(item, index) {
    const image = safeUrl(item.image_url)
        ? '<div class="hl-media"><img loading="lazy" decoding="async" src="' + attrUrl(item.image_url) + '" alt="' +
          escapeHtml(item.image_alt || item.title) + '" style="object-position:' +
          highlightPercent(item.focal_x) + '% ' + highlightPercent(item.focal_y) + '%"></div>'
        : "";
    const badge = Object.prototype.hasOwnProperty.call(HIGHLIGHT_BADGES, item.badge)
        ? '<span class="hl-badge hl-badge-' + item.badge + '">' + HIGHLIGHT_BADGES[item.badge] + '</span>'
        : "";
    const buttons = (Array.isArray(item.buttons) ? item.buttons : []).slice(0, 2).filter(function(b) {
        return b && b.label && safeUrl(b.url);
    }).map(function(b) {
        const external = /^https?:/i.test(safeUrl(b.url)) ? ' target="_blank" rel="noopener noreferrer"' : "";
        return '<a class="hl-button" href="' + attrUrl(b.url) + '"' + external + '>' + escapeHtml(b.label) + '</a>';
    }).join("");
    return '<article class="hl-card hl-' + highlightSide(item, index) + (item.is_featured ? " hl-featured" : "") + '">' +
        image +
        '<div class="hl-content">' + badge +
        (item.title ? '<h3 class="hl-title">' + escapeHtml(item.title) + '</h3>' : "") +
        '<div class="hl-body">' + sanitizeHighlightHtml(item.body_html) + '</div>' +
        (buttons ? '<div class="hl-buttons">' + buttons + '</div>' : "") +
        '</div></article>';
}
