import QtQuick

Item {
    id: screen
    property var app
    readonly property real pad: 64 * app.u
    readonly property real gap: 56 * app.u

    Tap {
        id: leave
        app: screen.app
        x: screen.pad - 28 * app.u
        y: 24 * app.u
        label: "← Pages"
        onTapped: screen.app.send("pages")
    }
    Tap {
        app: screen.app
        anchors.horizontalCenter: parent.horizontalCenter
        y: leave.y
        visible: !!screen.app.week && !!screen.app.week.socialId
        label: "Social calendar →"
        onTapped: screen.app.send("social", { calendar: { listId: screen.app.week.socialId } })
    }
    Tap {
        app: screen.app
        anchors.right: parent.right
        anchors.rightMargin: screen.pad - 28 * app.u
        y: leave.y
        size: 28
        label: screen.app.latest ? screen.app.latest.status : ""
        onTapped: screen.app.send("sync")
    }

    Text {
        id: title
        x: screen.pad
        y: 132 * screen.app.u
        text: screen.app.week ? screen.app.week.title : ""
        color: screen.app.ink
        font.family: screen.app.display
        font.weight: Font.DemiBold
        font.pixelSize: 76 * screen.app.u
    }
    Text {
        x: screen.pad
        anchors.top: title.bottom
        width: parent.width - 2 * screen.pad
        // Something wrong matters more than the intention line, and there is room for one of them.
        text: screen.app.latest && screen.app.latest.note ? screen.app.latest.note : screen.app.week ? screen.app.week.intention : ""
        textFormat: Text.PlainText
        elide: Text.ElideRight
        color: screen.app.muted
        font.family: screen.app.sans
        font.pixelSize: 34 * screen.app.u
    }

    Grid {
        id: days
        x: screen.pad
        y: 300 * screen.app.u
        width: parent.width - 2 * screen.pad
        columns: 2
        columnSpacing: screen.gap
        rowSpacing: 20 * screen.app.u
        readonly property real cardHeight: (screen.height - y - 40 * screen.app.u - 3 * rowSpacing) / 4
        Repeater {
            model: screen.app.week ? screen.app.week.days.filter(d => d.key !== "notes") : []
            DayCard {
                required property var modelData
                app: screen.app
                day: modelData
                width: (days.width - screen.gap) / 2
                height: days.cardHeight
            }
        }
    }
    Repeater {
        model: screen.app.week ? screen.app.week.days.filter(d => d.key === "notes") : []
        DayCard {
            required property var modelData
            app: screen.app
            day: modelData
            x: screen.pad
            y: days.y + 3 * (days.cardHeight + days.rowSpacing)
            width: days.width
            height: days.cardHeight
        }
    }
}
