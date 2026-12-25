import QtQuick

// A text button with room for a finger around it.
Item {
    id: tap
    property var app
    property string label
    property real size: 34
    property bool boxed: false
    property bool strong: false
    signal tapped

    implicitWidth: text.implicitWidth + 56 * app.u
    implicitHeight: 100 * app.u
    opacity: enabled ? 1 : 0.35

    Rectangle {
        anchors.fill: parent
        anchors.topMargin: 8 * tap.app.u
        anchors.bottomMargin: 8 * tap.app.u
        visible: tap.boxed
        radius: 14 * tap.app.u
        color: tap.strong ? tap.app.ink : "white"
        border.width: Math.max(2, 3 * tap.app.u)
        border.color: tap.app.ink
    }
    Text {
        id: text
        anchors.centerIn: parent
        width: Math.max(0, tap.width - 32 * tap.app.u)
        horizontalAlignment: Text.AlignHCenter
        elide: Text.ElideMiddle
        text: tap.label
        textFormat: Text.PlainText
        color: tap.strong ? "white" : tap.app.ink
        font.family: tap.app.sans
        font.weight: Font.DemiBold
        font.pixelSize: tap.size * tap.app.u
    }
    MouseArea {
        anchors.fill: parent
        onClicked: tap.tapped()
    }
}
