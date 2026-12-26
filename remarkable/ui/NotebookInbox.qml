import QtQuick

// A preview is transient. Only Insert hands text back to the current, unsaved editor.
Rectangle {
    id: box
    property var app
    property string existing
    property int limit
    signal insertText(string value)
    signal dismissed
    readonly property real u: app.u
    readonly property real pad: 64 * u
    property var preview: null
    property string requestId: ""
    property int turn: 0
    readonly property string words: preview && preview.text ? preview.text : ""
    readonly property string addition: (existing.trim() ? "\n\n" : "") + words
    readonly property bool tooLong: existing.length + addition.length > limit
    readonly property bool duplicate: !!words && (existing === words || existing.endsWith("\n" + words))
    readonly property bool canInsert: !!words && !tooLong && !duplicate
    visible: false
    color: "white"

    function load(index) {
        turn = 0;
        preview = null;
        visible = true;
        requestId = String(Date.now());
        timeout.restart();
        app.send("inbox", { id: requestId, index: index });
    }
    function close() {
        visible = false;
        dismissed();
    }
    onVisibleChanged: if (!visible) {
        timeout.stop();
        preview = null;
        requestId = "";
    }
    Timer {
        id: timeout
        interval: 8000
        onTriggered: {
            box.requestId = "";
            box.preview = { error: "No reply. Close the notebook and tap Refresh." };
        }
    }
    Connections {
        target: box.app
        function onInboxPreview(result) {
            if (!box.visible || !box.requestId || result.id !== box.requestId)
                return;
            timeout.stop();
            box.requestId = "";
            box.preview = result;
        }
    }
    MouseArea { anchors.fill: parent }

    Tap {
        id: back
        app: box.app
        x: box.pad - 28 * box.u
        y: 24 * box.u
        label: "← Back"
        onTapped: box.close()
    }
    Text {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.verticalCenter: back.verticalCenter
        text: "Badumching Inbox"
        font.family: box.app.display
        font.weight: Font.DemiBold
        font.pixelSize: 54 * box.u
        color: box.app.ink
    }
    Tap {
        app: box.app
        anchors.right: parent.right
        anchors.rightMargin: box.pad
        y: back.y
        label: "Insert text"
        enabled: box.canInsert
        boxed: true
        strong: true
        onTapped: {
            box.insertText(box.addition);
            box.close();
        }
    }
    Rectangle { x: box.pad; y: 154 * box.u; width: paper.width; height: 3 * box.u; color: box.app.ink }

    Item {
        x: box.pad
        y: 196 * box.u
        width: paper.width
        height: 100 * box.u
        visible: !!box.preview && !!box.preview.count
        Tap {
            app: box.app
            label: "← Newer"
            visible: box.preview && box.preview.count > 1
            enabled: box.preview && box.preview.index > 0
            boxed: true
            onTapped: box.load(box.preview.index - 1)
        }
        Text {
            anchors.centerIn: parent
            text: box.preview && box.preview.page ? "Page " + box.preview.page + " of " + box.preview.count +
                (box.preview.index === 0 ? "   ·   Last edited" : "") : ""
            color: box.app.ink
            font.family: box.app.sans
            font.pixelSize: 38 * box.u
            font.weight: Font.DemiBold
        }
        Tap {
            app: box.app
            anchors.right: parent.right
            label: "Older →"
            visible: box.preview && box.preview.count > 1
            enabled: box.preview && box.preview.index + 1 < box.preview.count
            boxed: true
            onTapped: box.load(box.preview.index + 1)
        }
    }

    Item {
        id: paper
        x: box.pad
        y: 360 * box.u
        width: box.width - 2 * x
        readonly property int rows: Math.max(1, Math.floor((footer.y - y - 42 * box.u) / line))
        readonly property int pages: Math.max(1, Math.ceil(body.lineCount / rows))
        readonly property int line: Math.ceil(64 * box.u)
        height: rows * line
        visible: !!box.words
        clip: true
        Repeater {
            model: paper.rows
            Rectangle {
                required property int index
                width: paper.width
                height: Math.max(1, 2 * box.u)
                y: (index + 1) * paper.line - height
                color: "#cccccc"
            }
        }
        Text {
            id: body
            y: -box.turn * paper.height
            width: paper.width
            text: box.words
            textFormat: Text.PlainText
            lineHeightMode: Text.FixedHeight
            lineHeight: paper.line
            wrapMode: Text.Wrap
            font.pixelSize: 43 * box.u
            font.family: box.app.sans
            color: box.app.ink
        }
    }

    Column {
        x: box.pad
        y: 456 * box.u
        width: paper.width
        visible: !box.words
        spacing: 50 * box.u
        Text {
            width: parent.width
            wrapMode: Text.Wrap
            text: !box.preview ? "Reading the notebook…" : box.preview.error || "No converted or typed text on this page."
            font.family: box.app.display
            font.weight: Font.DemiBold
            font.pixelSize: 56 * box.u
            color: box.app.ink
        }
        Repeater {
            model: box.preview ? [
                "Write in Badumching Inbox with the reMarkable pen tools. Start a fresh page for each draft.",
                "Circle the words with the selection tool and tap the conversion icon (a). You can also type.",
                "Close the notebook, then open Inbox here. Only the text on the chosen page will be inserted."
            ] : []
            Item {
                required property int index
                required property string modelData
                width: paper.width
                height: instruction.implicitHeight
                Text {
                    text: parent.index + 1
                    color: box.app.ink
                    font.family: box.app.display
                    font.pixelSize: 46 * box.u
                }
                Text {
                    id: instruction
                    x: 80 * box.u
                    width: parent.width - x
                    text: parent.modelData
                    wrapMode: Text.Wrap
                    font.family: box.app.sans
                    font.pixelSize: 43 * box.u
                    color: box.app.ink
                }
            }
        }
    }
    Item {
        id: footer
        x: box.pad
        y: parent.height - 298 * box.u
        width: paper.width
        height: 100 * box.u
        Tap {
            app: box.app
            label: "Refresh"
            enabled: !!box.preview
            boxed: true
            onTapped: box.load(0)
        }
        Row {
            visible: paper.visible && paper.pages > 1
            anchors.horizontalCenter: parent.horizontalCenter
            Tap { app: box.app; label: "←"; enabled: box.turn > 0; onTapped: --box.turn }
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: "Preview " + (box.turn + 1) + " of " + paper.pages
                font.family: box.app.sans
                font.pixelSize: 34 * box.u
                color: box.app.ink
            }
            Tap { app: box.app; label: "→"; enabled: box.turn + 1 < paper.pages; onTapped: ++box.turn }
        }
        Text {
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            visible: !!box.words
            text: box.words.length + (box.words.length === 1 ? " character" : " characters")
            font.family: box.app.sans
            font.pixelSize: 34 * box.u
            color: box.app.muted
        }
    }
    Rectangle { x: box.pad; y: footer.y + 134 * box.u; width: paper.width; height: 2 * box.u; color: box.app.ink }
    Text {
        x: box.pad
        y: footer.y + 166 * box.u
        width: paper.width
        wrapMode: Text.Wrap
        text: !box.words ? "The notebook stays on your reMarkable. Inbox reads text only." :
            box.duplicate ? "This text is already at the end of your draft." :
            box.tooLong ? "This won’t fit. Split the text into shorter notebook pages or try an empty entry." :
            "Insert the whole page as editable text. Your notebook stays unchanged."
        font.family: box.app.sans
        font.pixelSize: 36 * box.u
        color: box.app.ink
    }
}
