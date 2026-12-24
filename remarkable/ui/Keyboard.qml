import QtQuick

// Keys for a text field, or a number pad with `digits`.
Item {
    id: board
    property var app
    property var field
    property bool digits: false
    property string doneLabel: "Done"
    property bool shift: true
    property bool symbols: false
    signal done

    readonly property var letters: [["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"], ["a", "s", "d", "f", "g", "h", "j", "k", "l"], ["shift", "z", "x", "c", "v", "b", "n", "m", "delete"], ["symbols", ",", "space", ".", "done"]]
    readonly property var marks: [["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"], ["@", "#", "$", "%", "&", "*", "(", ")", "/"], ["-", "+", ":", ";", "'", "\"", "!", "?", "delete"], ["symbols", ",", "space", ".", "done"]]
    readonly property var pad: [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["delete", "0", "done"]]
    readonly property var rows: digits ? pad : symbols ? marks : letters
    readonly property real gap: 10 * app.u

    function share(key) {
        if (digits)
            return 1;
        return key === "space" ? 4.6 : key === "done" ? 2.2 : key === "delete" || key === "shift" || key === "symbols" ? 1.5 : 1;
    }
    function press(key) {
        if (key === "shift")
            shift = !shift;
        else if (key === "symbols")
            symbols = !symbols;
        else if (key === "done")
            done();
        else if (key === "delete") {
            if (field.cursorPosition > 0)
                field.remove(field.cursorPosition - 1, field.cursorPosition);
        } else {
            field.insert(field.cursorPosition, key === "space" ? " " : face(key));
            shift = false;
        }
        if (field.text === "")
            shift = true;
    }
    function face(key) {
        const names = { shift: "Shift", symbols: symbols ? "ABC" : "123", space: "", delete: "Delete", done: doneLabel };
        return key in names ? names[key] : shift && !digits ? key.toUpperCase() : key;
    }

    Column {
        anchors.fill: parent
        spacing: board.gap
        Repeater {
            model: board.rows
            Row {
                id: line
                required property var modelData
                readonly property real shares: modelData.reduce((n, k) => n + board.share(k), 0)
                // The top row sets the key size; shorter rows sit centred under it.
                readonly property real unit: board.digits ? (board.width - 2 * board.gap) / 3 : (board.width - 9 * board.gap) / Math.max(10, shares)
                anchors.horizontalCenter: parent.horizontalCenter
                spacing: board.gap
                Repeater {
                    model: line.modelData
                    Rectangle {
                        id: cap
                        required property string modelData
                        readonly property bool strong: modelData === "done" || (modelData === "shift" && board.shift)
                        width: line.unit * board.share(modelData)
                        height: (board.height - 3 * board.gap) / 4
                        radius: 12 * board.app.u
                        color: strong ? board.app.ink : "white"
                        border.width: Math.max(1, 2 * board.app.u)
                        border.color: board.app.ink
                        Text {
                            anchors.centerIn: parent
                            text: board.face(cap.modelData)
                            color: cap.strong ? "white" : board.app.ink
                            font.family: board.app.sans
                            font.weight: cap.modelData.length > 1 ? Font.DemiBold : Font.Normal
                            font.pixelSize: (cap.modelData.length > 1 ? 32 : 46) * board.app.u
                        }
                        MouseArea {
                            anchors.fill: parent
                            onPressed: board.press(cap.modelData)
                        }
                    }
                }
            }
        }
    }
}
