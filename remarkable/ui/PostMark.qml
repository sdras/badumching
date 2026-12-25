import QtQuick

// Shape carries the stage even in monochrome. A past draft or scheduled post needs an answer.
Item {
    id: mark
    property var app
    property string stateName
    readonly property bool asking: stateName === "unconfirmed" || stateName === "lapsed"
    implicitWidth: 24 * app.u
    implicitHeight: width

    Rectangle {
        anchors.fill: parent
        visible: !mark.asking && mark.stateName !== "posted"
        radius: width / 2
        color: mark.stateName === "scheduled" ? mark.app.ink : "white"
        border.color: mark.app.ink
        border.width: Math.max(1, 3 * mark.app.u)

        Item {
            visible: mark.stateName === "draft"
            width: parent.width / 2
            height: parent.height
            clip: true
            Rectangle { width: 2 * parent.width; height: parent.height; radius: width / 2; color: mark.app.ink }
        }
    }
    Item {
        visible: mark.stateName === "posted"
        anchors.centerIn: parent
        width: parent.width * 0.5
        height: parent.height * 0.95
        rotation: 42
        Rectangle { anchors.right: parent.right; width: 4 * mark.app.u; height: parent.height; color: mark.app.ink }
        Rectangle { anchors.bottom: parent.bottom; height: 4 * mark.app.u; width: parent.width; color: mark.app.ink }
    }
    Text {
        anchors.centerIn: parent
        visible: mark.asking
        text: "?"
        font.family: mark.app.display
        font.weight: Font.DemiBold
        font.pixelSize: 1.4 * mark.width
        color: mark.app.ink
    }
}
