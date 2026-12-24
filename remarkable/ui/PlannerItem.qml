import QtQuick

// One line of a day. The whole line ticks a to-do off: a checkbox alone is too small a target.
Item {
    id: row
    property var app
    property var item
    property real size: 32
    property bool wrap: false
    property real rightRoom: 0
    readonly property real box: size * 1.05 * app.u
    readonly property bool todo: item.kind === "todo"

    Rectangle {
        visible: row.item.kind === "rule"
        anchors.verticalCenter: parent.verticalCenter
        width: parent.width
        height: Math.max(1, 2 * row.app.u)
        color: row.app.muted
    }

    Rectangle {
        id: check
        visible: row.todo
        x: row.item.depth * row.size * 1.3 * row.app.u
        anchors.verticalCenter: parent.verticalCenter
        width: row.box
        height: row.box
        radius: 6 * row.app.u
        color: row.item.done ? row.app.ink : "white"
        border.width: Math.max(2, 3 * row.app.u)
        border.color: row.app.ink
        Canvas {
            anchors.fill: parent
            visible: row.item.done
            onPaint: {
                const c = getContext("2d");
                c.reset();
                c.strokeStyle = "white";
                c.lineWidth = width * 0.13;
                c.lineCap = "round";
                c.lineJoin = "round";
                c.moveTo(width * 0.24, height * 0.53);
                c.lineTo(width * 0.43, height * 0.71);
                c.lineTo(width * 0.77, height * 0.31);
                c.stroke();
            }
        }
    }

    Text {
        anchors.left: parent.left
        anchors.leftMargin: check.x + (row.todo ? row.box + 18 * row.app.u : 0)
        anchors.right: parent.right
        anchors.rightMargin: row.rightRoom
        anchors.verticalCenter: parent.verticalCenter
        text: row.item.text
        textFormat: Text.PlainText
        elide: Text.ElideRight
        wrapMode: row.wrap ? Text.Wrap : Text.NoWrap
        maximumLineCount: row.wrap ? 2 : 1
        lineHeight: 1.05
        color: row.item.done ? row.app.muted : row.app.ink
        font.family: row.app.sans
        font.weight: row.item.kind === "heading" ? Font.DemiBold : Font.Normal
        font.strikeout: row.item.done
        font.pixelSize: row.size * row.app.u
    }

    MouseArea {
        anchors.fill: parent
        anchors.rightMargin: row.rightRoom
        enabled: row.todo
        onClicked: row.app.send("toggle", { id: row.item.id, done: !row.item.done })
    }
}
