import QtQuick

// One calendar date. The full list and its actions live below the calendar.
Item {
    id: cell
    property var app
    property var day
    property bool selected
    signal picked
    readonly property real inset: 14 * app.u

    Rectangle {
        width: parent.width
        height: Math.max(1, 2 * cell.app.u)
        color: cell.app.muted
    }
    Rectangle {
        height: parent.height
        width: Math.max(1, 2 * cell.app.u)
        color: "#aaaaaa"
    }
    Rectangle {
        anchors.fill: parent
        visible: cell.selected
        color: "transparent"
        border.width: Math.max(2, 4 * cell.app.u)
        border.color: cell.app.ink
        Rectangle { width: parent.width; height: 10 * cell.app.u; color: cell.app.accent }
    }
    Rectangle {
        id: stamp
        x: cell.inset
        y: cell.inset
        height: 66 * cell.app.u
        width: cell.day.today ? height : number.implicitWidth
        radius: height / 2
        color: cell.day.today ? cell.app.ink : "transparent"
        Text {
            id: number
            anchors.centerIn: parent
            text: cell.day.number
            font.family: cell.app.serif
            font.pixelSize: (cell.day.today ? 48 : 54) * cell.app.u
            color: cell.day.today ? "white" : cell.app.ink
        }
    }
    Text {
        anchors.right: parent.right
        anchors.rightMargin: cell.inset
        anchors.verticalCenter: stamp.verticalCenter
        horizontalAlignment: Text.AlignRight
        text: cell.day.month + (cell.day.count > 2 ? (cell.day.month ? "\n" : "") + "+" + (cell.day.count - 2) : "")
        color: cell.app.muted
        font.family: cell.app.sans
        font.weight: Font.DemiBold
        font.pixelSize: 27 * cell.app.u
    }
    Column {
        x: cell.inset
        y: stamp.y + stamp.height + 4 * cell.app.u
        spacing: 6 * cell.app.u
        width: parent.width - 2 * x
        Repeater {
            model: cell.day.posts
            Item {
                id: post
                required property var modelData
                width: parent.width
                height: preview.height
                PostMark {
                    app: cell.app
                    y: 8 * app.u
                    width: 20 * app.u
                    stateName: post.modelData.state
                }
                Text {
                    id: preview
                    x: 30 * cell.app.u
                    width: parent.width - x
                    text: post.modelData.text
                    textFormat: Text.PlainText
                    wrapMode: Text.Wrap
                    maximumLineCount: cell.day.count === 1 ? (cell.height >= 204 * cell.app.u ? 3 : 2) : 1
                    elide: Text.ElideRight
                    color: cell.app.ink
                    font.family: cell.app.sans
                    font.pixelSize: 28 * cell.app.u
                }
            }
        }
    }
    MouseArea { anchors.fill: parent; onClicked: cell.picked() }
}
