// 重点情報の編集部品(Tiptap)。管理画面だけで読み込む。
import { Editor, Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle, Color, FontSize } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";

// 囲み枠(お知らせ・注意)
const Callout = Node.create({
    name: "callout",
    group: "block",
    content: "block+",
    defining: true,
    addAttributes() {
        return {
            box: {
                default: "info",
                parseHTML: (el) => el.getAttribute("data-box"),
                renderHTML: (attrs) => ({ "data-box": attrs.box }),
            },
        };
    },
    parseHTML() { return [{ tag: "div[data-box]" }]; },
    renderHTML({ HTMLAttributes }) { return ["div", mergeAttributes(HTMLAttributes), 0]; },
});

window.HighlightEditor = {
    create({ element, content, onChange }) {
        return new Editor({
            element,
            content,
            extensions: [
                StarterKit.configure({
                    heading: { levels: [2, 3] },
                    code: false,
                    codeBlock: false,
                    link: { openOnClick: false, defaultProtocol: "https" },
                }),
                TextStyle, Color, FontSize,
                Highlight.configure({ multicolor: true }),
                TextAlign.configure({ types: ["heading", "paragraph"] }),
                Callout,
            ],
            onUpdate: onChange,
            onSelectionUpdate: onChange,
        });
    },
};
