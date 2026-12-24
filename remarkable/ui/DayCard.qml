import QtQuick

// A day on the week: the date stamp, then as many lines as fit. Tapping the stamp opens the day.
Item {
    id: card
    property var app
    property var day
    readonly property real rowHeight: 68 * app.u
    readonly property int room: Math.max(1, Math.floor(list.height / rowHeight))
    readonly property bool cut: day.items.length > room
    readonly property int shown: cut ? room - 1 : day.items.length

    Rectangle {
        width: parent.width
        height: (card.day.today ? 8 : 2) * card.app.u
        color: card.day.today ? card.app.accent : card.app.ink
    }

    Item {
        id: head
        y: 12 * card.app.u
        width: parent.width
        height: 84 * card.app.u
        Text {
            id: number
            anchors.left: parent.left
            anchors.verticalCenter: parent.verticalCenter
            visible: card.day.date !== ""
            text: card.day.date
            color: card.day.today ? card.app.accent : card.app.ink
            font.family: card.app.serif
            font.pixelSize: 68 * card.app.u
        }
        Text {
            anchors.left: number.visible ? number.right : parent.left
            anchors.leftMargin: number.visible ? 18 * card.app.u : 0
            anchors.verticalCenter: parent.verticalCenter
            text: card.day.label
            color: card.day.today ? card.app.accent : card.app.ink
            font.family: card.app.sans
            font.weight: Font.DemiBold
            font.pixelSize: 32 * card.app.u
        }
        Text {
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            visible: card.day.open > 0
            text: card.day.open + " open"
            color: card.app.muted
            font.family: card.app.sans
            font.pixelSize: 28 * card.app.u
        }
        MouseArea {
            anchors.fill: parent
            onClicked: card.app.openDay = card.day.key
        }
    }

    Item {
        id: list
        anchors.top: head.bottom
        anchors.bottom: parent.bottom
        width: parent.width

        // Empty space under the list opens the day as well, which is where adding happens.
        MouseArea {
            anchors.fill: parent
            onClicked: card.app.openDay = card.day.key
        }
        Column {
            width: parent.width
            Repeater {
                model: card.day.items.slice(0, card.shown)
                PlannerItem {
                    required property var modelData
                    app: card.app
                    item: modelData
                    width: list.width
                    height: card.rowHeight
                }
            }
            Text {
                visible: card.cut
                height: card.rowHeight
                verticalAlignment: Text.AlignVCenter
                text: (card.day.items.length - card.shown) + " more"
                color: card.app.muted
                font.family: card.app.sans
                font.weight: Font.DemiBold
                font.pixelSize: 30 * card.app.u
            }
        }
    }
}
