import QtQuick

// New and existing posts share the same writing space. Page the text instead of flicking it on e-ink.
Rectangle {
    id: sheet
    property var app
    readonly property real u: app.u
    readonly property real pad: 64 * u
    readonly property var view: app.social
    property var post: null
    property string stage: ""
    property string date: ""
    property string title: ""
    property var chosen: []
    property int tagPage: 0
    property bool keys: true
    property bool writing: false
    property bool loading: false
    property bool saving: false
    property string error: ""
    readonly property bool locked: !!post && !!post.readOnly
    readonly property bool tooLong: entry.length > view.maxPost
    readonly property bool changedElsewhere: !!post && !view.rows.some(r => r.id === post.id && r.date === post.date && r.text === post.text && r.inkId === post.inkId)
    readonly property bool copyInk: changedElsewhere && ink.points > 0 && ink.undoStack.length > 0
    readonly property bool canSave: !loading && !saving && !ink.drawing && (!changedElsewhere || copyInk) && !tooLong &&
        (ink.points > 0 || !!entry.text.trim() || (!!post && !post.text && !post.inkId))
    readonly property string warning: error || (copyInk ? "Post changed elsewhere. Save your handwriting as a new draft." :
        changedElsewhere ? "Post changed elsewhere. Reopen to see changes." :
        tooLong ? "Over " + view.maxPost + " characters" : "")
    enabled: !saving
    visible: false
    color: "white"

    onVisibleChanged: {
        if (!visible)
            entry.focus = false;
    }

    function stageLabel(key) {
        return key.charAt(0).toUpperCase() + key.slice(1);
    }
    function switchMode(usePen) {
        writing = usePen;
        keys = !writing && !locked;
        entry.focus = keys;
        if (keys)
            entry.forceActiveFocus();
    }
    function open(row, usePen = false) {
        post = row;
        date = row ? row.date : view.tab === "day" ? view.date : "";
        title = date ? (row ? row.when : view.selected) : row ? stageLabel(row.stage) : view.tab === "idea" ? "New idea" : "New draft";
        stage = row ? row.stage : view.newStage;
        chosen = row ? row.platforms : [];
        tagPage = 0;
        ink.reset([]);
        error = "";
        loading = !!row && !!row.inkId;
        keyboard.symbols = false;
        keyboard.shift = !row || !row.text;
        entry.text = row ? row.text : "";
        entry.cursorPosition = locked ? 0 : entry.length;
        visible = true;
        switchMode(usePen || loading);
        if (loading)
            app.send("ink", { post: { listId: view.listId, date: date, id: row.id, inkId: row.inkId } });
    }

    Connections {
        target: sheet.app
        function onInkReceived(page) {
            if (!sheet.visible || !sheet.loading || page.id !== sheet.post.id || page.inkId !== sheet.post.inkId)
                return;
            if (!page.strokes) {
                sheet.error = "Couldn’t load handwriting. Reopen the post.";
                return;
            }
            ink.reset(page.strokes);
            sheet.loading = false;
        }
        function onPostResult(saved) {
            if (!sheet.saving)
                return;
            sheet.saving = false;
            if (saved)
                sheet.visible = false;
            else
                sheet.error = "Couldn’t save. Try again.";
        }
    }

    function save() {
        if (!canSave)
            return;
        if (copyInk) {
            // Preserve the remote post and give the writer a way to rescue unsaved pen work.
            submit({ listId: view.listId, date: "", stage: "draft", platforms: chosen,
                text: locked ? "" : entry.text, strokes: ink.strokes });
            return;
        }
        const edit = { listId: view.listId, date: date };
        if (post)
            edit.id = post.id;
        if (!post || stage !== post.stage)
            edit.stage = stage;
        if (!locked && entry.text.trim() !== (post ? post.text : ""))
            edit.text = entry.text;
        if (ink.undoStack.length && (ink.points || (post && post.inkId))) {
            edit.inkId = post ? post.inkId : "";
            edit.strokes = ink.strokes;
        }
        if (post ? chosen.join(",") !== post.platforms.join(",") : chosen.length)
            edit.platforms = chosen;
        if (edit.stage || edit.platforms || edit.text !== undefined || edit.strokes)
            submit(edit);
        else
            visible = false;
    }

    function submit(edit) {
        saving = true;
        error = "";
        app.send("post", { post: edit, confirmSave: true });
    }

    MouseArea { anchors.fill: parent }
    Tap {
        id: cancel
        app: sheet.app
        x: sheet.pad - 28 * sheet.u
        y: 24 * sheet.u
        label: "Cancel"
        onTapped: sheet.visible = false
    }
    Text {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.verticalCenter: cancel.verticalCenter
        text: sheet.title
        color: sheet.app.ink
        font.family: sheet.app.display
        font.weight: Font.DemiBold
        font.pixelSize: 54 * sheet.u
    }
    Tap {
        app: sheet.app
        anchors.right: parent.right
        anchors.rightMargin: sheet.pad
        y: cancel.y
        label: sheet.copyInk ? "New draft" : sheet.post ? "Save" : "Add"
        enabled: sheet.canSave
        boxed: true
        strong: true
        onTapped: sheet.save()
    }
    Rectangle { x: sheet.pad; y: 154 * sheet.u; width: paper.width; height: 3 * sheet.u; color: sheet.app.ink }

    Item {
        id: paper
        visible: !sheet.writing
        x: sheet.pad
        y: 190 * sheet.u
        width: parent.width - 2 * x
        readonly property real line: Math.max(1, entry.cursorRectangle.height)
        readonly property int lines: Math.max(1, Math.floor((tools.y - y - 8 * sheet.u) / line))
        readonly property int pages: Math.max(1, Math.ceil(entry.lineCount / lines))
        readonly property int page: Math.max(0, Math.min(pages - 1, Math.floor((entry.cursorRectangle.y + line / 2) / height)))
        height: lines * line
        clip: true
        function turn(n) {
            entry.cursorPosition = entry.positionAt(0, ((page + n) * lines + 0.5) * line);
        }
        Repeater {
            model: paper.lines
            Rectangle {
                required property int index
                width: paper.width
                height: Math.max(1, 2 * sheet.u)
                y: (index + 1) * paper.line - height
                color: "#cccccc"
            }
        }
        Text {
            visible: !entry.length
            x: 10 * sheet.u
            text: sheet.locked ? "Untitled post" : sheet.stage === "idea" ? "Jot down an idea…" :
                sheet.stage === "draft" ? "Start a draft…" : "Write your post…"
            color: sheet.app.muted
            font.family: sheet.app.sans
            font.pixelSize: entry.font.pixelSize
        }
        TextEdit {
            id: entry
            width: parent.width
            height: Math.max(contentHeight, tools.y - paper.y)
            y: -paper.page * paper.height
            textFormat: TextEdit.PlainText
            wrapMode: TextEdit.Wrap
            readOnly: sheet.locked
            // A steady caret avoids flashing the e-ink panel while the writer pauses.
            cursorDelegate: Rectangle { width: Math.max(2, 3 * sheet.u); color: sheet.app.ink }
            color: sheet.app.ink
            font.family: sheet.app.sans
            font.pixelSize: 46 * sheet.u
        }
    }

    InkPad {
        id: ink
        x: paper.x
        y: paper.y
        width: paper.width
        spec: sheet.view.ink
        visible: sheet.writing && !sheet.loading
    }
    Text {
        visible: sheet.writing
        x: sheet.pad
        y: ink.y + ink.height + 20 * sheet.u
        text: sheet.warning || (sheet.loading ? "Loading handwriting…" :
            ink.full ? "Page full. Erase a stroke or save this page." :
            ink.erasing ? "Touch a stroke to erase it." :
            entry.length ? "Your typing and handwriting will be saved together." :
            "Write with your pen. You can transcribe this later in the web app.")
        color: sheet.warning || ink.full ? sheet.app.ink : sheet.app.muted
        font.family: sheet.app.sans
        font.pixelSize: 32 * sheet.u
    }
    Row {
        visible: sheet.writing
        enabled: !sheet.loading && !ink.drawing
        x: sheet.pad
        y: tools.y
        spacing: 20 * sheet.u
        Tap { app: sheet.app; width: 260 * sheet.u; label: "Pen"; boxed: true; strong: !ink.erasing; onTapped: ink.erasing = false }
        Tap { app: sheet.app; width: 260 * sheet.u; label: "Eraser"; boxed: true; strong: ink.erasing; onTapped: ink.erasing = true }
        Tap { app: sheet.app; width: 260 * sheet.u; label: "Undo"; enabled: ink.undoStack.length > 0; onTapped: ink.undo() }
        Tap { app: sheet.app; width: 260 * sheet.u; label: "Redo"; enabled: ink.redoStack.length > 0; onTapped: ink.redo() }
        Tap { app: sheet.app; width: 372 * sheet.u; label: sheet.locked ? "View text" : "Keyboard"; boxed: true; onTapped: sheet.switchMode(false) }
    }
    Item {
        id: tools
        visible: !sheet.writing
        x: sheet.pad
        width: paper.width
        height: 100 * sheet.u
        y: options.y - height - 12 * sheet.u
        Tap {
            id: handwrite
            app: sheet.app
            boxed: true
            label: ink.points ? "Handwriting" : "Handwrite"
            onTapped: sheet.switchMode(true)
        }
        Text {
            anchors.verticalCenter: parent.verticalCenter
            x: handwrite.width + 28 * sheet.u
            width: (paper.pages > 1 ? 560 : 1080) * sheet.u - x
            text: sheet.warning || (sheet.locked ? sheet.post.readOnly :
                entry.length + (entry.length === 1 ? " character" : " characters"))
            color: sheet.tooLong || sheet.changedElsewhere ? sheet.app.ink : sheet.app.muted
            wrapMode: Text.Wrap
            font.family: sheet.app.sans
            font.pixelSize: 30 * sheet.u
        }
        Row {
            visible: paper.pages > 1
            anchors.horizontalCenter: parent.horizontalCenter
            Tap { app: sheet.app; label: "←"; enabled: paper.page > 0; onTapped: paper.turn(-1) }
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: (paper.page + 1) + " of " + paper.pages
                font.family: sheet.app.sans
                color: sheet.app.ink
                font.pixelSize: 30 * sheet.u
            }
            Tap { app: sheet.app; label: "→"; enabled: paper.page + 1 < paper.pages; onTapped: paper.turn(1) }
        }
        Tap {
            app: sheet.app
            anchors.right: parent.right
            anchors.rightMargin: -28 * sheet.u
            visible: !sheet.locked
            label: sheet.keys ? "Hide keyboard" : "Show keyboard"
            onTapped: {
                sheet.keys = !sheet.keys;
                entry.forceActiveFocus();
            }
        }
    }
    Column {
        id: options
        x: sheet.pad
        width: paper.width
        y: (sheet.keys ? keyboard.y : sheet.height) - height - 46 * sheet.u
        spacing: 18 * sheet.u
        Item {
            width: parent.width
            height: 100 * sheet.u
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: sheet.post && (sheet.post.state === "unconfirmed" || sheet.post.state === "lapsed") ? "Did it go out?" : "Status"
                color: sheet.app.ink
                font.family: sheet.app.sans
                font.weight: Font.DemiBold
                font.pixelSize: 35 * sheet.u
            }
            Row {
                x: 250 * sheet.u
                spacing: 20 * sheet.u
                Repeater {
                    model: sheet.date ? ["idea", "draft", "scheduled", "posted"] : ["idea", "draft"]
                    Tap {
                        required property string modelData
                        app: sheet.app
                        label: sheet.stageLabel(modelData)
                        width: (options.width - 310 * sheet.u) / 4
                        boxed: true
                        strong: modelData === sheet.stage
                        onTapped: sheet.stage = modelData
                    }
                }
            }
        }
        Item {
            visible: sheet.view.tags.length > 0
            width: parent.width
            height: 100 * sheet.u
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: "Platforms"
                font.family: sheet.app.sans
                font.weight: Font.DemiBold
                font.pixelSize: 35 * sheet.u
                color: sheet.app.ink
            }
            Row {
                x: 250 * sheet.u
                spacing: 20 * sheet.u
                Repeater {
                    model: sheet.view.tags.slice(sheet.tagPage * 3, (sheet.tagPage + 1) * 3)
                    Tap {
                        required property var modelData
                        app: sheet.app
                        width: (options.width - (more.visible ? 470 : 290) * sheet.u) / 3
                        label: modelData.name
                        strong: sheet.chosen.includes(modelData.id)
                        boxed: true
                        onTapped: sheet.chosen = strong ? sheet.chosen.filter(i => i !== modelData.id) : sheet.chosen.concat([modelData.id])
                    }
                }
                Tap {
                    id: more
                    visible: sheet.view.tags.length > 3
                    app: sheet.app
                    label: "More →"
                    size: 30
                    onTapped: sheet.tagPage = (sheet.tagPage + 1) % Math.ceil(sheet.view.tags.length / 3)
                }
            }
        }
    }
    Keyboard {
        id: keyboard
        app: sheet.app
        visible: sheet.keys
        x: sheet.pad
        y: parent.height - 660 * sheet.u
        width: paper.width
        height: 600 * sheet.u
        field: entry
        doneLabel: "Return"
        onDone: {
            entry.insert(entry.cursorPosition, "\n");
            shift = true;
        }
    }
}
