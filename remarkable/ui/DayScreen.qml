import QtQuick

// One day, full screen: roomier lines, pages instead of scrolling, moving to another day, and adding.
Item {
    id: screen
    property var app
    readonly property var day: app.day
    readonly property real pad: 64 * app.u
    readonly property real rowHeight: 118 * app.u
    readonly property var items: day ? day.items : []
    readonly property int perPage: Math.max(1, Math.floor(list.height / rowHeight))
    readonly property int pages: Math.max(1, Math.ceil(items.length / perPage))
    property int page: 0
    property var moving: null
    property bool adding: false

    onPagesChanged: page = Math.min(page, pages - 1)
    onVisibleChanged: {
        page = 0;
        moving = null;
        adding = false;
        field.text = "";
    }
    function add() {
        if (field.text.trim())
            app.send("add", { day: day.key, text: field.text });
        field.text = "";
        adding = false;
    }

    // Under everything, so a tap in a gap never reaches the week behind.
    MouseArea { anchors.fill: parent }

    Tap {
        id: back
        app: screen.app
        x: screen.pad - 28 * app.u
        y: 24 * app.u
        label: "← Week"
        onTapped: screen.app.openDay = ""
    }
    Tap {
        app: screen.app
        anchors.horizontalCenter: parent.horizontalCenter
        y: back.y
        label: "Edit"
        boxed: true
        onTapped: screen.app.send("pages", { day: screen.day.key })
    }
    Text {
        anchors.right: parent.right
        anchors.rightMargin: screen.pad
        anchors.verticalCenter: back.verticalCenter
        text: screen.app.latest ? screen.app.latest.status : ""
        color: screen.app.ink
        font.family: screen.app.sans
        font.weight: Font.DemiBold
        font.pixelSize: 28 * screen.app.u
    }

    Text {
        id: number
        x: screen.pad
        y: 140 * screen.app.u
        visible: text !== ""
        text: screen.day ? screen.day.date : ""
        color: screen.day && screen.day.today ? screen.app.accent : screen.app.ink
        font.family: screen.app.serif
        font.pixelSize: 128 * screen.app.u
    }
    Text {
        anchors.left: number.visible ? number.right : parent.left
        anchors.leftMargin: number.visible ? 28 * screen.app.u : screen.pad
        anchors.verticalCenter: number.verticalCenter
        text: screen.day ? screen.day.label : ""
        color: screen.app.ink
        font.family: screen.app.display
        font.weight: Font.DemiBold
        font.pixelSize: 60 * screen.app.u
    }

    Item {
        id: list
        x: screen.pad
        y: 320 * screen.app.u
        width: parent.width - 2 * screen.pad
        height: (screen.adding ? entry.y : foot.y) - y - 20 * screen.app.u
        Column {
            width: parent.width
            Repeater {
                model: screen.items.slice(screen.page * screen.perPage, (screen.page + 1) * screen.perPage)
                PlannerItem {
                    id: line
                    required property var modelData
                    app: screen.app
                    item: modelData
                    width: list.width
                    height: screen.rowHeight
                    size: 40
                    wrap: true
                    rightRoom: move.width + 12 * app.u
                    Tap {
                        id: move
                        app: screen.app
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        visible: line.item.movable && !screen.adding
                        size: 30
                        label: "Move"
                        onTapped: screen.moving = line.item
                    }
                }
            }
        }
        Text {
            visible: screen.items.length === 0
            text: "Nothing here yet."
            color: screen.app.muted
            font.family: screen.app.sans
            font.pixelSize: 40 * screen.app.u
        }
    }

    Item {
        id: foot
        visible: !screen.adding
        x: screen.pad
        y: parent.height - 160 * screen.app.u
        width: list.width
        height: 100 * screen.app.u
        Tap {
            app: screen.app
            boxed: true
            strong: true
            label: "Add a to-do"
            onTapped: {
                screen.adding = true;
                field.forceActiveFocus();
            }
        }
        Row {
            anchors.right: parent.right
            visible: screen.pages > 1
            Tap {
                app: screen.app
                enabled: screen.page > 0
                label: "← Earlier"
                onTapped: screen.page--
            }
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: (screen.page + 1) + " of " + screen.pages
                color: screen.app.muted
                font.family: screen.app.sans
                font.pixelSize: 32 * screen.app.u
            }
            Tap {
                app: screen.app
                enabled: screen.page < screen.pages - 1
                label: "Later →"
                onTapped: screen.page++
            }
        }
    }

    Item {
        id: entry
        visible: screen.adding
        width: parent.width
        height: 780 * screen.app.u
        y: parent.height - height
        Rectangle {
            x: screen.pad
            width: list.width
            height: 116 * screen.app.u
            radius: 14 * screen.app.u
            border.width: 3 * screen.app.u
            border.color: screen.app.ink
            clip: true
            // A Type Folio types straight into this; the keys below are for a bare tablet.
            TextInput {
                id: field
                anchors.fill: parent
                anchors.margins: 24 * screen.app.u
                verticalAlignment: TextInput.AlignVCenter
                maximumLength: 300
                color: screen.app.ink
                font.family: screen.app.sans
                font.pixelSize: 42 * screen.app.u
                onAccepted: screen.add()
            }
        }
        Keyboard {
            app: screen.app
            x: screen.pad
            y: 140 * screen.app.u
            width: list.width
            height: 600 * screen.app.u
            field: field
            doneLabel: field.text.trim() ? "Add" : "Cancel"
            onDone: screen.add()
        }
    }

    Rectangle {
        anchors.fill: parent
        visible: screen.moving !== null
        color: "white"
        MouseArea { anchors.fill: parent }
        Column {
            x: screen.pad
            y: 140 * screen.app.u
            width: list.width
            spacing: 14 * screen.app.u
            Text {
                width: parent.width
                text: "Move “" + (screen.moving ? screen.moving.text : "") + "” to"
                textFormat: Text.PlainText
                wrapMode: Text.Wrap
                maximumLineCount: 3
                elide: Text.ElideRight
                bottomPadding: 30 * screen.app.u
                color: screen.app.ink
                font.family: screen.app.display
                font.weight: Font.DemiBold
                font.pixelSize: 56 * screen.app.u
            }
            Repeater {
                model: screen.app.week ? screen.app.week.days.filter(d => !screen.day || d.key !== screen.day.key) : []
                Tap {
                    required property var modelData
                    app: screen.app
                    boxed: true
                    width: list.width
                    height: 140 * app.u
                    size: 40
                    label: modelData.label + (modelData.date ? " " + modelData.date : "") + (modelData.today ? ", today" : "")
                    onTapped: {
                        app.send("move", { id: screen.moving.id, day: modelData.key });
                        screen.moving = null;
                    }
                }
            }
            Tap {
                app: screen.app
                label: "Cancel"
                onTapped: screen.moving = null
            }
        }
    }
}
