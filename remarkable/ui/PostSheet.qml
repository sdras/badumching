import QtQuick

// New and existing posts share the same writing space. Page the text instead of flicking it on e-ink.
Rectangle {
    id: sheet
    property var app
    readonly property real u: app.u
    readonly property real pad: 64 * u
    property bool pageMode: false
    property var form: null
    readonly property var view: pageMode ? { tags: [], maxPost: form && form.limit ? form.limit : 10000,
        ink: form ? form.spec : {} } : app.social
    readonly property bool allowInk: !pageMode || (!!form && !!form.allowInk)
    readonly property bool viewOnly: locked && !allowInk
    property var post: null
    property string stage: ""
    property string date: ""
    property string title: ""
    property var chosen: []
    property int tagPage: 0
    property bool keys: true
    property bool writing: false
    property string markerId: ""
    property bool markerUnavailable: false
    property string conversionId: ""
    readonly property bool converting: conversionId !== ""
    property string conversionError: ""
    property bool loading: false
    property bool saving: false
    property string error: ""
    readonly property bool locked: pageMode ? !!form && !!form.readOnly : !!post && !!post.readOnly
    readonly property bool tooLong: entry.length > view.maxPost
    readonly property bool changedElsewhere: !!post && !view.rows.some(r => r.id === post.id && r.date === post.date && r.text === post.text && r.inkId === post.inkId)
    readonly property bool copyInk: changedElsewhere && ink.points > 0 && ink.modified
    readonly property bool canSave: !loading && !saving && !converting && (!changedElsewhere || copyInk) && !tooLong &&
        (ink.points > 0 || !!entry.text.trim() || (!!form && !!form.clearable) || (!!post && !post.text && !post.inkId))
    readonly property string warning: error || (copyInk ? "Post changed elsewhere. Save your handwriting as a new draft." :
        changedElsewhere ? "Post changed elsewhere. Reopen to see changes." :
        tooLong ? "Over " + view.maxPost + " characters" : "")
    enabled: !saving
    visible: false
    color: "white"

    onVisibleChanged: {
        if (!visible) {
            inbox.visible = false;
            stopConversion();
            entry.focus = false;
        }
    }

    function stopConversion() {
        if (converting) {
            app.send("stopConversion");
            conversionId = "";
        }
    }
    function convert() {
        if (converting || locked || !ink.hasSelection || ink.drawing)
            return;
        conversionError = "";
        conversionId = String(Date.now());
        const box = ink.selection;
        app.send("convert", { id: conversionId, selection: { strokes: ink.strokes,
            box: { x: box.x, y: box.y, width: box.width, height: box.height } } });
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
    function openForm(input) {
        form = input;
        ink.reset(input.strokes || []);
        error = "";
        title = input.title;
        entry.text = input.text;
        entry.cursorPosition = locked ? 0 : entry.length;
        keyboard.symbols = false;
        keyboard.shift = !entry.length;
        visible = true;
        // A reviewed transcript lives in the normal text field. Keep the ink
        // one tap away and open the text directly.
        switchMode(!!input.pen || (!!input.inkId && !entry.text.trim()));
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
        switchMode(usePen || (loading && !entry.text.trim()));
        if (loading)
            app.send("ink", { post: { listId: view.listId, date: date, id: row.id, inkId: row.inkId } });
    }

    // Keep a short-lived subscription only while this writable pad is onscreen.
    // Map to the Qt window so any parent offset and AppLoad scaling are included.
    Timer {
        id: markerLease
        interval: 900
        repeat: true
        triggeredOnStart: true
        running: ink.visible && ink.enabled && !!sheet.Window.window && sheet.Window.window.visible &&
                 Qt.application.state === Qt.ApplicationActive
        onRunningChanged: {
            if (!running && sheet.markerId) {
                const id = sheet.markerId;
                sheet.markerId = "";
                ink.markerReady = false;
                sheet.markerUnavailable = false;
                sheet.app.send("marker", { id: id });
            }
        }
        onTriggered: {
            if (!sheet.markerId)
                sheet.markerId = String(Date.now());
            if (sheet.markerUnavailable)
                return;
            const win = sheet.Window.window;
            const a = ink.mapToItem(null, 0, 0);
            const b = ink.mapToItem(null, ink.width, ink.height);
            sheet.app.send("marker", { paper: {
                id: sheet.markerId, left: a.x / win.width, top: a.y / win.height,
                width: (b.x - a.x) / win.width, height: (b.y - a.y) / win.height
            } });
        }
    }
    Connections {
        target: sheet.app
        function onTranscript(result) {
            if (!sheet.visible || !sheet.converting || result.id !== sheet.conversionId)
                return;
            if (result.error || !result.text) {
                sheet.conversionError = result.error || "No words found. Try a different selection.";
                sheet.conversionId = "";
                return;
            }
            const append = (entry.text.trim() ? "\n\n" : "") + result.text;
            if (entry.length + append.length > sheet.view.maxPost) {
                sheet.conversionError = "Not enough text space. Select fewer words.";
                sheet.conversionId = "";
                return;
            }
            // Keep all original ink and let the writer edit the text before saving.
            entry.insert(entry.length, append);
            entry.cursorPosition = entry.length;
            keyboard.shift = false;
            ink.clearSelection();
            sheet.switchMode(false);
            sheet.conversionId = "";
        }
        function onMarkerData(packet) {
            if (!markerLease.running || packet.id !== sheet.markerId)
                return;
            sheet.markerUnavailable = !packet.ready;
            ink.markerReady = packet.ready;
            ink.receiveMarker(packet.events);
        }
        function onPageForm(input) {
            if (sheet.pageMode)
                sheet.openForm(input);
        }
        function onPageResult(problem) {
            if (!sheet.pageMode || !sheet.saving)
                return;
            sheet.saving = false;
            sheet.error = problem;
            if (!problem)
                sheet.visible = false;
        }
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

    function startWriting(line) {
        open(null, true);
        ink.firstStroke(line);
    }

    function save() {
        if (entry.inputMethodComposing)
            Qt.inputMethod.commit();
        if (!canSave || ink.drawing)
            return;
        if (pageMode) {
            if (viewOnly || (entry.text === form.text && !ink.modified)) {
                visible = false;
                return;
            }
            const answer = { text: entry.text };
            if (ink.modified)
                answer.strokes = ink.strokes;
            saving = true;
            error = "";
            app.send("pageAction", { id: form.key, answer: answer });
            return;
        }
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
        if (ink.modified && (ink.points || (post && post.inkId))) {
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
        label: sheet.converting ? "Stop" : ink.selecting ? "← Pen" : sheet.viewOnly ? "Done" : "Cancel"
        onTapped: {
            if (sheet.converting)
                sheet.stopConversion();
            else if (ink.selecting)
                ink.clearSelection();
            else
                sheet.visible = false;
        }
    }
    Text {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.verticalCenter: cancel.verticalCenter
        text: sheet.title
        textFormat: Text.PlainText
        width: 840 * sheet.u
        horizontalAlignment: Text.AlignHCenter
        elide: Text.ElideRight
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
        visible: !sheet.viewOnly
        label: sheet.pageMode ? "Save" : sheet.copyInk ? "New draft" : sheet.post ? "Save" : "Add"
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
            text: sheet.form ? (sheet.form.hint || "Start writing…") : sheet.locked ? "Untitled post" : sheet.stage === "idea" ? "Jot down an idea…" :
                sheet.stage === "draft" ? "Start a draft…" : "Write your post…"
            color: sheet.app.muted
            font.family: sheet.app.sans
            font.pixelSize: entry.font.pixelSize
        }
        TextEdit {
            id: entry
            onTextChanged: pasteText.emptyClipboard = false
            width: parent.width
            height: Math.max(contentHeight, tools.y - paper.y)
            y: -paper.page * paper.height
            textFormat: TextEdit.PlainText
            wrapMode: TextEdit.Wrap
            readOnly: sheet.locked || inbox.visible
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
        enabled: sheet.allowInk && !sheet.converting
        onSelectionChanged: sheet.conversionError = ""
        onSelectingChanged: sheet.conversionError = ""
        allowTouch: sheet.app.touchInk
        spec: sheet.view.ink
        visible: sheet.writing && !sheet.loading
    }
    Text {
        visible: sheet.writing
        x: sheet.pad
        y: ink.y + ink.height + 20 * sheet.u
        width: ink.width - (ink.selecting ? 0 : 320 * sheet.u)
        wrapMode: Text.Wrap
        text: sheet.warning || sheet.conversionError || (sheet.converting ? "Converting selected handwriting… Tap Stop to cancel." :
            ink.selecting ? (ink.hasSelection ? "Convert sends only the boxed ink to Claude. API charges may apply." :
                "Drag a box around words with the Marker or a finger, or tap Select all.") :
            sheet.loading ? "Loading handwriting…" :
            !sheet.allowInk ? "Read-only handwriting" :
            ink.full ? "Page full. Erase a stroke or save this page." :
            ink.erasing ? "Touch a stroke to erase it." :
            ink.allowTouch ? "Touch is enabled. Keep your palm off the writing area." :
            sheet.markerUnavailable ? "Marker unavailable. Use Touch on or reopen the pad." :
            ink.markerReady ? (entry.length ? "Marker ready. Text and ink will be saved together." : "Marker ready. Write on the lines above.") :
            "Write with the Marker or turn on touch.")
        color: sheet.warning || ink.full ? sheet.app.ink : sheet.app.muted
        font.family: sheet.app.sans
        font.pixelSize: 32 * sheet.u
    }
    Tap {
        visible: sheet.writing && sheet.allowInk && !ink.selecting
        app: sheet.app
        x: ink.x + ink.width - width
        anchors.verticalCenter: ink.bottom
        anchors.verticalCenterOffset: 46 * sheet.u
        label: ink.allowTouch ? "Touch on" : "Touch off"
        size: 30
        onTapped: sheet.app.touchInk = !sheet.app.touchInk
    }
    Row {
        visible: sheet.writing && !ink.selecting
        enabled: !sheet.loading && !ink.markerDown
        x: sheet.pad
        y: tools.y
        spacing: 20 * sheet.u
        Tap { app: sheet.app; width: 210 * sheet.u; visible: sheet.allowInk; label: "Pen"; boxed: true; strong: !ink.erasing; onTapped: ink.erasing = false }
        Tap { app: sheet.app; width: 222 * sheet.u; visible: sheet.allowInk; label: "Eraser"; boxed: true; strong: ink.erasing; onTapped: ink.erasing = true }
        Tap { app: sheet.app; width: 206 * sheet.u; visible: sheet.allowInk; label: "Undo"; enabled: ink.undoStack.length > 0; onTapped: ink.undo() }
        Tap { app: sheet.app; width: 206 * sheet.u; visible: sheet.allowInk; label: "Redo"; enabled: ink.redoStack.length > 0; onTapped: ink.redo() }
        Tap {
            app: sheet.app
            width: 234 * sheet.u
            visible: sheet.allowInk && !sheet.locked
            enabled: ink.points > 0
            label: "Select"
            boxed: true
            onTapped: {
                ink.erasing = false;
                sheet.conversionError = "";
                ink.selecting = true;
            }
        }
        Tap { app: sheet.app; width: 314 * sheet.u; label: sheet.locked ? "View text" : "Keyboard"; boxed: true; onTapped: sheet.switchMode(false) }
    }
    Row {
        visible: sheet.writing && ink.selecting
        enabled: !sheet.converting && !ink.drawing
        x: sheet.pad
        y: tools.y
        spacing: 26 * sheet.u
        Tap { app: sheet.app; width: 420 * sheet.u; label: "Back to pen"; boxed: true; onTapped: ink.clearSelection() }
        Tap { app: sheet.app; width: 420 * sheet.u; label: "Select all"; boxed: true; onTapped: ink.selectAll() }
        Tap { app: sheet.app; width: 600 * sheet.u; label: sheet.converting ? "Converting…" : "Convert"; enabled: ink.hasSelection; boxed: true; strong: true; onTapped: sheet.convert() }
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
            visible: sheet.allowInk || ink.points > 0
            app: sheet.app
            boxed: true
            label: ink.points ? "Handwriting" : "Handwrite"
            onTapped: sheet.switchMode(true)
        }
        Text {
            anchors.verticalCenter: parent.verticalCenter
            x: handwrite.visible ? handwrite.width + 28 * sheet.u : 0
            width: (paper.pages > 1 ? 560 * sheet.u : openInbox.visible ? openInbox.x - 16 * sheet.u : 1080 * sheet.u) - x
            text: sheet.warning || (pasteText.emptyClipboard ? "No text to paste." : "") || (sheet.locked ? (sheet.form ? sheet.form.readOnly : sheet.post.readOnly) :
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
            id: openInbox
            app: sheet.app
            anchors.right: pasteText.visible ? pasteText.left : keyboardToggle.left
            anchors.rightMargin: 12 * sheet.u
            visible: !sheet.locked
            enabled: !sheet.loading && !sheet.changedElsewhere
            label: "Inbox"
            boxed: true
            onTapped: {
                if (entry.inputMethodComposing)
                    Qt.inputMethod.commit();
                entry.focus = false;
                inbox.load(0);
            }
        }
        Tap {
            id: pasteText
            property bool emptyClipboard: false
            onVisibleChanged: emptyClipboard = false
            app: sheet.app
            anchors.right: keyboardToggle.left
            visible: sheet.allowInk && !sheet.locked
            label: "Paste"
            onTapped: {
                // Read the system clipboard only on an explicit tap. TextEdit
                // is PlainText so pasted markup stays literal.
                entry.forceActiveFocus();
                emptyClipboard = !entry.canPaste;
                if (emptyClipboard)
                    return;
                entry.paste();
                keyboard.shift = !entry.length;
            }
        }
        Tap {
            id: keyboardToggle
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
        visible: !sheet.pageMode
        x: sheet.pad
        width: paper.width
        y: (sheet.keys ? keyboard.y : sheet.height) - (sheet.pageMode ? 180 * sheet.u : height) - 46 * sheet.u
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
        doneLabel: sheet.form && sheet.form.limit ? "Done" : "Return"
        onDone: {
            if (sheet.form && sheet.form.limit) {
                sheet.save();
                return;
            }
            entry.insert(entry.cursorPosition, "\n");
            shift = true;
        }
    }
    NotebookInbox {
        id: inbox
        app: sheet.app
        anchors.fill: parent
        existing: entry.text
        limit: sheet.view.maxPost
        onInsertText: value => {
            if (sheet.locked || sheet.changedElsewhere || !inbox.canInsert)
                return;
            entry.insert(entry.length, value);
            entry.cursorPosition = entry.length;
            keyboard.shift = false;
        }
        onDismissed: if (sheet.visible && !sheet.locked) entry.forceActiveFocus()
    }
}
