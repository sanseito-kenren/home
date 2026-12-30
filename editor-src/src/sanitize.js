// 重点情報の本文(HTML)の消毒。管理画面を通さず直接書き込まれる場合もあるので、
// 表示するたびに必ず通す。許可したタグ・属性・装飾だけを残す。
import createDOMPurify from "dompurify";

const purifier = createDOMPurify(window);
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.\s,%]+\))$/i;
const STYLE_RULES = {
    "color": COLOR,
    "background-color": COLOR,
    "font-size": /^(0\.875|1|1\.25|1\.5|1\.875)rem$/,
    "text-align": /^(left|center|right)$/,
};
const SAFE_PROTOCOLS = ["http:", "https:", "mailto:", "tel:"];

purifier.addHook("afterSanitizeAttributes", function (node) {
    if (node.hasAttribute("style")) {
        const kept = [];
        for (const [prop, rule] of Object.entries(STYLE_RULES)) {
            const value = node.style.getPropertyValue(prop).trim();
            if (value && rule.test(value)) kept.push(prop + ": " + value);
        }
        if (kept.length) node.setAttribute("style", kept.join("; "));
        else node.removeAttribute("style");
    }
    if (node.hasAttribute("data-box") && !/^(info|warn)$/.test(node.getAttribute("data-box"))) {
        node.removeAttribute("data-box");
    }
    node.removeAttribute("target");
    node.removeAttribute("rel");
    if (node.nodeName === "A" && node.hasAttribute("href")) {
        let protocol = "";
        try { protocol = new URL(node.getAttribute("href"), window.location.href).protocol; } catch (e) { /* 不正なURL */ }
        if (!SAFE_PROTOCOLS.includes(protocol)) {
            node.removeAttribute("href");
        } else if (protocol === "http:" || protocol === "https:") {
            node.setAttribute("target", "_blank");
            node.setAttribute("rel", "noopener noreferrer");
        }
    }
});

window.sanitizeHighlightHtml = function (html) {
    return purifier.sanitize(String(html || ""), {
        ALLOWED_TAGS: ["p", "br", "h2", "h3", "strong", "b", "em", "i", "u", "s", "mark", "span",
            "a", "ul", "ol", "li", "blockquote", "hr", "div"],
        ALLOWED_ATTR: ["href", "style", "data-box", "start"],
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: false,
    });
};
