// 重点情報の一覧・編集画面(管理画面専用)。
// admin.html の dbFetch / dbInsert / dbUpdate / dbDelete / uploadPhoto などを使う。
// 権限の最終判定はデータベースの RLS が行う。画面側の出し分けは表示上のもの。
(function() {
    const TABLE = "kenren_highlights";
    const TEXT_COLORS = [["#374151", "黒"], ["#dc2626", "赤"], ["#ea580c", "オレンジ"], ["#16a34a", "緑"], ["#2563eb", "青"], ["#7c3aed", "紫"]];
    const MARKERS = [["#fef08a", "黄"], ["#fbcfe8", "ピンク"], ["#bbf7d0", "緑"], ["#bfdbfe", "青"]];
    const EMOJIS = [
        ["よく使う", "📣 📢 🔥 ⭐ ✨ 🎉 ✅ ❗ ❓ ⚠️ 💡 📌 🔔 👉 🆕 🎯"],
        ["人と活動", "🙌 👏 🙏 💪 🤝 😊 😄 🧑‍🤝‍🧑 👨‍👩‍👧‍👦 🗣️ 🎤 🚶 🚗 📝 🗳️ 🏛️"],
        ["暮らしと自然", "🌸 🌻 🍁 ⛄ ☀️ ☔ 🌾 🍚 🥕 🐟 🌳 🌊 🏠 🏫 🏥 🇯🇵"],
        ["予定と連絡", "📅 🕒 📍 ✉️ 📞 💻 📱 🔗 ➡️ ⬇️ 🆓 💴 📷 🎬 📰 📚"]
    ];
    const BTN = "px-2 py-1 min-w-[2.25rem] rounded-lg border border-gray-200 bg-white text-sm hover:bg-orange-50";

    let root = null;
    let items = [];
    let draft = null;   // 編集中の1件
    let editor = null;
    let dirty = false;
    // 公開ページのカード幅(max-w-6xl から左右の余白を引いた値)と、スマホの幅
    const PC_PREVIEW_WIDTH = 1120;
    const PHONE_PREVIEW_WIDTH = 360;
    let previewWidth = PC_PREVIEW_WIDTH;
    let previewObserver = null;

    function canWrite() { return CURRENT_ADMIN_ROLE && CURRENT_ADMIN_ROLE !== "viewer"; }
    function $(sel) { return root.querySelector(sel); }

    function destroyEditor() {
        if (editor) editor.destroy();
        editor = null;
        if (previewObserver) previewObserver.disconnect();
        previewObserver = null;
    }

    function shell(title, actions, body) {
        destroyEditor();
        root.innerHTML =
            '<div class="sticky top-0 z-10 bg-white shadow-sm px-4 py-3 flex items-center justify-between gap-3">' +
            '<h3 class="font-bold text-gray-800 text-lg"><i class="fa-solid fa-bolt mr-2 text-orange-500"></i>' + title + '</h3>' +
            '<div class="flex gap-2">' + actions + '</div></div>' +
            '<div class="p-4 md:p-6 max-w-7xl mx-auto">' + body + '</div>';
        root.scrollTop = 0;
    }

    window.openHighlightManager = async function() {
        if (!root) {
            root = document.createElement("div");
            root.className = "fixed inset-0 z-[60] bg-gray-100 overflow-y-auto";
            document.body.appendChild(root);
        }
        await showList();
    };

    // force=true はログアウト時。未保存でも確認せずに閉じる。
    window.closeHighlightManager = function(force) {
        if (!root) return;
        if (!force && dirty && !window.confirm("保存していない変更があります。破棄してよいですか？")) return;
        destroyEditor();
        root.remove();
        root = null;
        dirty = false;
        draft = null;
    };

    // ===== 一覧 =====
    async function showList() {
        dirty = false;
        draft = null;
        const kenrenId = await getCurrentKenrenId();
        items = await dbFetch(TABLE, "kenren_id=eq." + kenrenId + "&order=sort_order.asc,created_at.asc");
        if (!root) return;
        const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
        const rows = items.map(function(item, i) {
            let state = ["下書き", "bg-gray-100 text-gray-600"];
            if (item.is_published) {
                if (item.start_date && item.start_date > today) state = ["掲載前", "bg-blue-100 text-blue-700"];
                else if (item.end_date && item.end_date < today) state = ["期間終了", "bg-red-100 text-red-700"];
                else state = ["公開中", "bg-green-100 text-green-700"];
            }
            const period = (item.start_date || item.end_date) ? (item.start_date || "") + " 〜 " + (item.end_date || "") : "期間指定なし";
            return '<li data-index="' + i + '" ' + (canWrite() ? 'draggable="true"' : "") + ' class="bg-white rounded-2xl shadow p-4 flex flex-wrap items-center gap-3">' +
                (canWrite() ? '<i class="fa-solid fa-grip-vertical text-gray-300 cursor-grab"></i>' : "") +
                (safeUrl(item.image_url) ? '<img src="' + attrUrl(item.image_url) + '" alt="" class="w-16 h-12 object-cover rounded-lg">' : '<span class="w-16 h-12 rounded-lg bg-gray-100"></span>') +
                '<div class="flex-1 min-w-[10rem]"><div class="font-bold text-gray-800">' + (item.is_featured ? "★ " : "") + escapeHtml(item.title || "（見出しなし）") + '</div>' +
                '<div class="text-xs text-gray-400">' + escapeHtml(period) + '</div></div>' +
                '<span class="text-xs font-bold px-3 py-1 rounded-full ' + state[1] + '">' + state[0] + '</span>' +
                (canWrite()
                    ? '<button type="button" data-act="up" class="' + BTN + '" aria-label="上へ">↑</button>' +
                      '<button type="button" data-act="down" class="' + BTN + '" aria-label="下へ">↓</button>' +
                      '<button type="button" data-act="edit" class="bg-blue-50 text-blue-600 px-3 py-2 rounded-lg font-bold text-sm"><i class="fa-solid fa-pen mr-1"></i>編集</button>' +
                      '<button type="button" data-act="delete" class="bg-red-50 text-red-500 px-3 py-2 rounded-lg font-bold text-sm"><i class="fa-solid fa-trash"></i></button>'
                    : "") +
                '</li>';
        }).join("");
        shell("重点情報",
            (canWrite() ? '<button type="button" data-act="new" class="bg-orange-500 text-white font-bold px-4 py-2 rounded-xl">＋ 追加</button>' : "") +
            '<button type="button" data-act="close" class="bg-gray-100 text-gray-700 font-bold px-4 py-2 rounded-xl">閉じる</button>',
            items.length ? '<ul class="space-y-3">' + rows + '</ul>'
                : '<p class="bg-white rounded-2xl p-10 text-center text-gray-400 shadow">まだ登録がありません</p>');
        root.onclick = onListClick;
        root.oninput = null;
        root.onchange = null;
        enableDrag();
    }

    function onListClick(e) {
        const button = e.target.closest("[data-act]");
        if (!button) return;
        const act = button.dataset.act;
        if (act === "close") return closeHighlightManager();
        if (act === "new") return showEditor(null);
        const index = Number(button.closest("[data-index]").dataset.index);
        const item = items[index];
        if (act === "edit") showEditor(item);
        if (act === "up") move(index, index - 1);
        if (act === "down") move(index, index + 1);
        if (act === "delete") {
            confirmStepDelete(button, async function() {
                if (await dbDelete(TABLE, item.id)) showToast("削除しました");
                await showList();
            });
        }
    }

    function enableDrag() {
        let from = null;
        root.querySelectorAll("li[draggable]").forEach(function(li) {
            li.addEventListener("dragstart", function(e) { from = Number(li.dataset.index); e.dataTransfer.setData("text/plain", li.dataset.index); });
            li.addEventListener("dragover", function(e) { e.preventDefault(); });
            li.addEventListener("drop", function(e) {
                e.preventDefault();
                if (from !== null) move(from, Number(li.dataset.index));
                from = null;
            });
        });
    }

    async function move(from, to) {
        if (to < 0 || to >= items.length || from === to) return;
        items.splice(to, 0, items.splice(from, 1)[0]);
        for (let i = 0; i < items.length; i++) {
            if (items[i].sort_order !== i + 1 && !(await dbUpdate(TABLE, items[i].id, { sort_order: i + 1 }))) break;
        }
        await showList();
    }

    // ===== 編集 =====
    function field(label, inner) {
        return '<label class="block mb-4"><span class="block text-sm font-bold text-gray-700 mb-1">' + label + '</span>' + inner + '</label>';
    }
    function input(name, type, value, extra) {
        return '<input type="' + type + '" name="' + name + '" value="' + escapeHtml(value == null ? "" : value) + '" ' + (extra || "") +
            ' class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 bg-white focus:outline-none focus:border-orange-400">';
    }
    function select(name, value, options) {
        return '<select name="' + name + '" class="w-full border-2 border-gray-200 rounded-xl px-3 py-2 bg-white">' +
            options.map(function(o) { return '<option value="' + o[0] + '"' + (o[0] === value ? " selected" : "") + '>' + o[1] + '</option>'; }).join("") +
            '</select>';
    }
    function tool(cmd, label, title, value) {
        return '<button type="button" data-cmd="' + cmd + '" data-value="' + escapeHtml(value || "") + '" title="' + title + '" aria-label="' + title + '" class="' + BTN + '">' + label + '</button>';
    }
    function icon(name) { return '<i class="fa-solid ' + name + '"></i>'; }

    function toolbar() {
        const sizes = [["", "標準"], ["0.875rem", "小"], ["1.25rem", "大"], ["1.5rem", "特大"], ["1.875rem", "最大"]];
        return '<div id="hl-toolbar" class="flex flex-wrap gap-1 p-2 border-b border-gray-200 bg-gray-50 rounded-t-xl">' +
            tool("undo", icon("fa-rotate-left"), "元に戻す") + tool("redo", icon("fa-rotate-right"), "やり直し") +
            '<select data-select="block" aria-label="段落の種類" class="border border-gray-200 rounded-lg text-sm px-1"><option value="0">本文</option><option value="2">見出し（大）</option><option value="3">見出し（小）</option></select>' +
            '<select data-select="size" aria-label="文字の大きさ" class="border border-gray-200 rounded-lg text-sm px-1">' +
            sizes.map(function(s) { return '<option value="' + s[0] + '">' + s[1] + '</option>'; }).join("") + '</select>' +
            tool("bold", icon("fa-bold"), "太字") + tool("italic", icon("fa-italic"), "斜体") +
            tool("underline", icon("fa-underline"), "下線") + tool("strike", icon("fa-strikethrough"), "取り消し線") +
            '<span class="flex items-center gap-1 px-1 text-xs text-gray-500">文字色' +
            TEXT_COLORS.map(function(c) { return '<button type="button" data-cmd="color" data-value="' + c[0] + '" title="' + c[1] + '" aria-label="文字色 ' + c[1] + '" class="w-6 h-6 rounded-full border border-gray-300" style="background:' + c[0] + '"></button>'; }).join("") +
            '<input type="color" data-color="text" title="ほかの色" class="w-7 h-7"></span>' +
            '<span class="flex items-center gap-1 px-1 text-xs text-gray-500">マーカー' +
            MARKERS.map(function(c) { return '<button type="button" data-cmd="marker" data-value="' + c[0] + '" title="' + c[1] + '" aria-label="マーカー ' + c[1] + '" class="w-6 h-6 rounded border border-gray-300" style="background:' + c[0] + '"></button>'; }).join("") +
            tool("nomarker", "消", "マーカーを消す") + '</span>' +
            tool("align", icon("fa-align-left"), "左揃え", "left") + tool("align", icon("fa-align-center"), "中央揃え", "center") + tool("align", icon("fa-align-right"), "右揃え", "right") +
            tool("bullet", icon("fa-list-ul"), "箇条書き") + tool("ordered", icon("fa-list-ol"), "番号付きリスト") +
            tool("quote", icon("fa-quote-left"), "引用") + tool("hr", icon("fa-minus"), "区切り線") +
            tool("callout", "ℹ️枠", "お知らせの囲み枠", "info") + tool("callout", "⚠️枠", "注意の囲み枠", "warn") +
            tool("link", icon("fa-link"), "リンク") + tool("unlink", icon("fa-link-slash"), "リンクを外す") +
            tool("emoji", "😊", "絵文字") + tool("clear", icon("fa-eraser"), "書式を消す") +
            '</div>' +
            '<div id="hl-link" class="hidden flex gap-2 p-2 border-b border-gray-200">' +
            '<input type="text" id="hl-link-url" placeholder="https://… / mailto:… / tel:…" class="flex-1 border border-gray-300 rounded-lg px-2 py-1 text-sm">' +
            tool("applylink", "設定", "リンクを設定") + '</div>' +
            '<div id="hl-emoji" class="hidden p-2 border-b border-gray-200 max-h-48 overflow-y-auto">' +
            EMOJIS.map(function(group) {
                return '<div class="text-xs text-gray-400 mt-1">' + group[0] + '</div><div class="flex flex-wrap gap-1">' +
                    group[1].split(" ").map(function(e) { return '<button type="button" data-cmd="insert" data-value="' + e + '" class="text-xl w-9 h-9 rounded hover:bg-orange-50">' + e + '</button>'; }).join("") + '</div>';
            }).join("") +
            '<p class="text-xs text-gray-400 mt-2">ほかの絵文字は Windows キー ＋ .（ピリオド）でも入力できます。</p></div>';
    }

    function showEditor(item) {
        draft = Object.assign({
            title: "", body_html: "", image_url: "", image_alt: "", image_position: "auto", focal_x: 50, focal_y: 50,
            badge: "", buttons: [], is_featured: false, is_published: false, start_date: null, end_date: null,
            sort_order: items.reduce(function(max, x) { return Math.max(max, x.sort_order); }, 0) + 1
        }, item || {});
        const buttons = [0, 1].map(function(i) { return (draft.buttons || [])[i] || { label: "", url: "" }; });
        shell(item ? "重点情報の編集" : "重点情報の追加",
            '<button type="button" data-act="save" class="bg-orange-500 text-white font-bold px-4 py-2 rounded-xl">保存</button>' +
            '<button type="button" data-act="back" class="bg-gray-100 text-gray-700 font-bold px-4 py-2 rounded-xl">戻る</button>',
            '<div class="grid gap-6 xl:grid-cols-2 items-start">' +
            '<form id="hl-form" class="min-w-0">' +
            field("見出し", input("title", "text", draft.title, 'maxlength="120"')) +
            '<div class="mb-4"><span class="block text-sm font-bold text-gray-700 mb-1">本文</span>' +
            '<div class="border-2 border-gray-200 rounded-xl bg-white">' + toolbar() + '<div id="hl-editor" class="hl-body"></div></div></div>' +
            '<div class="mb-4"><span class="block text-sm font-bold text-gray-700 mb-1">画像（1枚）</span>' +
            '<input type="file" id="hl-file" accept="image/jpeg,image/png,image/webp,image/gif" class="text-sm">' +
            '<div id="hl-image"></div></div>' +
            field("画像の説明（読み上げ用の代替テキスト）", input("image_alt", "text", draft.image_alt, 'maxlength="200"')) +
            '<div class="grid sm:grid-cols-2 gap-x-4">' +
            field("画像の位置", select("image_position", draft.image_position, [["auto", "自動（左右交互）"], ["left", "左"], ["right", "右"]])) +
            field("バッジ", select("badge", draft.badge, [["", "なし"], ["new", "NEW"], ["important", "重要"], ["recruiting", "募集中"]])) +
            field("掲載開始日", input("start_date", "date", draft.start_date)) +
            field("掲載終了日", input("end_date", "date", draft.end_date)) + '</div>' +
            buttons.map(function(b, i) {
                return '<div class="grid sm:grid-cols-2 gap-x-4">' +
                    field("ボタン" + (i + 1) + "の文言", input("label" + i, "text", b.label, 'maxlength="30"')) +
                    field("ボタン" + (i + 1) + "のリンク先", input("url" + i, "text", b.url, 'placeholder="https://…"')) + '</div>';
            }).join("") +
            '<label class="flex items-center gap-2 mb-3 font-bold text-gray-700"><input type="checkbox" name="is_featured" class="w-5 h-5 accent-orange-500"' + (draft.is_featured ? " checked" : "") + '>注目カード（大きく表示）</label>' +
            '<label class="flex items-center gap-2 mb-6 font-bold text-gray-700"><input type="checkbox" name="is_published" class="w-5 h-5 accent-orange-500"' + (draft.is_published ? " checked" : "") + '>公開する（外すと下書き）</label>' +
            '</form>' +
            '<div class="min-w-0 xl:sticky xl:top-20"><div class="flex items-center gap-2 mb-2">' +
            '<span class="text-sm font-bold text-gray-700">プレビュー</span>' +
            '<button type="button" data-act="pc" class="' + BTN + '">パソコン</button>' +
            '<button type="button" data-act="phone" class="' + BTN + '">スマホ</button></div>' +
            '<div id="hl-preview" class="hl-list mx-auto"></div></div></div>');

        editor = window.HighlightEditor.create({
            element: $("#hl-editor"),
            content: sanitizeHighlightHtml(draft.body_html),
            onChange: onEditorChange
        });
        editor.view.dom.classList.add("min-h-[14rem]", "p-3", "focus:outline-none");
        editor.view.dom.setAttribute("aria-label", "本文");

        root.onclick = onEditorClick;
        root.oninput = onFormInput;
        root.onchange = onFormChange;
        // ツールのボタンを押しても本文の選択が外れないようにする
        $("#hl-toolbar").onmousedown = function(e) { if (e.target.closest("button")) e.preventDefault(); };
        $("#hl-emoji").onmousedown = function(e) { e.preventDefault(); };
        $("#hl-form").onsubmit = function(e) { e.preventDefault(); };
        renderImageBox();
        renderPreview();
        const column = $("#hl-preview").parentElement;
        // 狭い画面でパソコン表示を縮めると読めないので、最初はスマホ表示にする
        previewWidth = column.clientWidth < 520 ? PHONE_PREVIEW_WIDTH : PC_PREVIEW_WIDTH;
        // 監視の中で直接大きさを変えるとブラウザの警告が出るので、次の描画で合わせる
        previewObserver = new ResizeObserver(function() { requestAnimationFrame(function() { if (root) fitPreview(); }); });
        previewObserver.observe(column);
        fitPreview();
        dirty = false;
    }

    function onEditorChange() {
        if (!editor) return;
        const html = editor.getHTML();
        if (html !== draft.body_html && editor.isFocused) dirty = true;
        draft.body_html = editor.isEmpty ? "" : html;
        root.querySelectorAll("#hl-toolbar button[data-cmd]").forEach(function(b) {
            const names = { bold: "bold", italic: "italic", underline: "underline", strike: "strike", bullet: "bulletList", ordered: "orderedList", quote: "blockquote", link: "link" };
            const name = names[b.dataset.cmd];
            if (name) b.classList.toggle("!bg-orange-200", editor.isActive(name));
        });
        $('[data-select="block"]').value = editor.isActive("heading", { level: 2 }) ? "2" : editor.isActive("heading", { level: 3 }) ? "3" : "0";
        $('[data-select="size"]').value = editor.getAttributes("textStyle").fontSize || "";
        renderPreview();
    }

    function runCommand(cmd, value) {
        const chain = editor.chain().focus();
        const simple = {
            undo: "undo", redo: "redo", bold: "toggleBold", italic: "toggleItalic", underline: "toggleUnderline",
            strike: "toggleStrike", bullet: "toggleBulletList", ordered: "toggleOrderedList", quote: "toggleBlockquote",
            hr: "setHorizontalRule", nomarker: "unsetHighlight", unlink: "unsetLink"
        };
        dirty = true;
        if (simple[cmd]) chain[simple[cmd]]().run();
        else if (cmd === "color") chain.setColor(value).run();
        else if (cmd === "marker") chain.setHighlight({ color: value }).run();
        else if (cmd === "align") chain.setTextAlign(value).run();
        else if (cmd === "insert") chain.insertContent(value).run();
        else if (cmd === "clear") chain.unsetAllMarks().clearNodes().unsetTextAlign().run();
        else if (cmd === "callout") {
            if (editor.isActive("callout", { box: value })) chain.lift("callout").run();
            else if (editor.isActive("callout")) chain.updateAttributes("callout", { box: value }).run();
            else chain.wrapIn("callout", { box: value }).run();
        }
        else if (cmd === "emoji") $("#hl-emoji").classList.toggle("hidden");
        else if (cmd === "link") {
            $("#hl-link").classList.toggle("hidden");
            $("#hl-link-url").value = editor.getAttributes("link").href || "";
            $("#hl-link-url").focus();
        }
        else if (cmd === "applylink") {
            const url = $("#hl-link-url").value.trim();
            if (!safeUrl(url)) { window.alert("リンク先は https:// 、mailto: 、tel: などで入力してください。"); return; }
            if (editor.state.selection.empty && !editor.isActive("link")) {
                chain.insertContent({ type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] }).run();
            } else {
                chain.extendMarkRange("link").setLink({ href: url }).run();
            }
            $("#hl-link").classList.add("hidden");
        }
    }

    async function onEditorClick(e) {
        const command = e.target.closest("[data-cmd]");
        if (command) return runCommand(command.dataset.cmd, command.dataset.value);
        const focal = e.target.closest("#hl-focal");
        if (focal) {
            const box = focal.getBoundingClientRect();
            draft.focal_x = highlightPercent((e.clientX - box.left) / box.width * 100);
            draft.focal_y = highlightPercent((e.clientY - box.top) / box.height * 100);
            dirty = true;
            renderImageBox();
            renderPreview();
            return;
        }
        const button = e.target.closest("[data-act]");
        if (!button) return;
        const act = button.dataset.act;
        if (act === "back") {
            if (!dirty || window.confirm("保存していない変更があります。破棄してよいですか？")) await showList();
        }
        if (act === "pc") { previewWidth = PC_PREVIEW_WIDTH; fitPreview(); }
        if (act === "phone") { previewWidth = PHONE_PREVIEW_WIDTH; fitPreview(); }
        if (act === "noimage") { draft.image_url = ""; $("#hl-file").value = ""; dirty = true; renderImageBox(); renderPreview(); }
        if (act === "save") save(button);
    }

    function readForm() {
        const form = $("#hl-form");
        ["title", "image_alt", "image_position", "badge"].forEach(function(n) { draft[n] = form.elements[n].value.trim(); });
        draft.start_date = form.elements.start_date.value || null;
        draft.end_date = form.elements.end_date.value || null;
        draft.is_featured = form.elements.is_featured.checked;
        draft.is_published = form.elements.is_published.checked;
        draft.buttons = [0, 1].map(function(i) {
            return { label: form.elements["label" + i].value.trim(), url: form.elements["url" + i].value.trim() };
        }).filter(function(b) { return b.label || b.url; });
    }

    function onFormInput(e) {
        if (e.target.dataset.color === "text") return runCommand("color", e.target.value);
        if (!e.target.name) return;
        dirty = true;
        readForm();
        renderPreview();
    }

    async function onFormChange(e) {
        if (e.target.dataset.select === "block") {
            const level = Number(e.target.value);
            dirty = true;
            if (level) editor.chain().focus().setHeading({ level: level }).run();
            else editor.chain().focus().setParagraph().run();
            return;
        }
        if (e.target.dataset.select === "size") {
            dirty = true;
            if (e.target.value) editor.chain().focus().setFontSize(e.target.value).run();
            else editor.chain().focus().unsetFontSize().run();
            return;
        }
        if (e.target.id === "hl-file" && e.target.files[0]) {
            const current = draft;
            $("#hl-image").textContent = "画像を送信中...";
            const url = await uploadPhoto(e.target.files[0]);
            if (!root || draft !== current) return;
            if (url) { draft.image_url = url; draft.focal_x = 50; draft.focal_y = 50; dirty = true; }
            renderImageBox();
            renderPreview();
            return;
        }
        onFormInput(e);
    }

    function renderImageBox() {
        $("#hl-image").innerHTML = safeUrl(draft.image_url)
            ? '<p class="text-xs text-gray-400 mt-2">画像をクリックすると、切り抜きの中心を指定できます。</p>' +
              '<div id="hl-focal" class="relative inline-block cursor-crosshair">' +
              '<img src="' + attrUrl(draft.image_url) + '" alt="" class="block max-h-48 rounded-lg">' +
              '<span class="absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full border-4 border-orange-500 bg-white/70" style="left:' + highlightPercent(draft.focal_x) + '%;top:' + highlightPercent(draft.focal_y) + '%"></span></div>' +
              '<div><button type="button" data-act="noimage" class="text-sm text-red-500 mt-1">画像を外す</button></div>'
            : "";
    }

    // 公開ページと同じ幅で組んでから、表示欄に収まるように縮小する
    function fitPreview() {
        const preview = $("#hl-preview");
        if (!preview) return;
        preview.style.width = previewWidth + "px";
        preview.style.zoom = Math.min(1, preview.parentElement.clientWidth / previewWidth) || 1;
    }

    function renderPreview() {
        const preview = $("#hl-preview");
        if (!preview) return;
        const position = items.findIndex(function(x) { return x.id === draft.id; });
        preview.innerHTML = renderHighlightCard(draft, position >= 0 ? position : items.length);
        preview.querySelectorAll("a").forEach(function(a) { a.addEventListener("click", function(e) { e.preventDefault(); }); });
    }

    async function save(button) {
        readForm();
        if (!draft.title && !draft.body_html && !draft.image_url) { window.alert("見出し・本文・画像のいずれかを入力してください。"); return; }
        if (draft.start_date && draft.end_date && draft.start_date > draft.end_date) { window.alert("掲載終了日は開始日以降にしてください。"); return; }
        if (draft.buttons.some(function(b) { return !b.label || !safeUrl(b.url); })) { window.alert("ボタンは、文言と正しいリンク先の両方を入力してください。"); return; }
        const data = {};
        ["title", "image_url", "image_alt", "image_position", "focal_x", "focal_y", "badge", "buttons", "is_featured", "is_published", "start_date", "end_date", "sort_order"]
            .forEach(function(key) { data[key] = draft[key]; });
        data.body_html = sanitizeHighlightHtml(draft.body_html);
        if (data.body_html.length > 20000) { window.alert("本文が長すぎます。短くしてください。"); return; }
        button.disabled = true;
        const ok = draft.id ? await dbUpdate(TABLE, draft.id, data) : await dbInsert(TABLE, data);
        if (!root) return;
        button.disabled = false;
        if (ok) { showToast("保存しました"); await showList(); }
    }
})();
