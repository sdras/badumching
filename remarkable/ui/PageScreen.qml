import QtQuick

Item {
    id: screen
    property var app
    readonly property var page: app.page
    readonly property real u: app.u
    readonly property real pad: 64 * u
    readonly property real span: width - 2 * pad
    readonly property bool timeline: page.layout === "timeline"
    readonly property bool calendar: page.layout === "calendar"
    property string problem: ""
    function run(action) {
        if (!action || !action.key)
            return;
        problem = "";
        app.send("pageAction", { id: action.key });
    }
    Connections {
        target: screen.app
        function onPageResult(error) { screen.problem = error; }
    }
    component Label: Text {
        color: screen.app.ink
        font.family: screen.app.sans
        font.pixelSize: 36 * screen.u
        textFormat: Text.PlainText
        elide: Text.ElideRight
    }
    component Hairline: Rectangle {
        width: parent.width
        color: "#aaaaaa"
        height: Math.max(1, 2 * screen.u)
    }
    Tap {
        id: back
        app: screen.app
        x: screen.pad - 28 * screen.u
        y: 24 * screen.u
        label: screen.page.depth > 1 ? "← Back" : screen.app.openDay ? "← Day" : "← Close"
        onTapped: {
            if (screen.page.depth > 1 || screen.app.openDay)
                screen.app.send("back");
            else
                screen.app.close();
        }
    }
    Tap {
        app: screen.app
        anchors.horizontalCenter: parent.horizontalCenter
        y: back.y
        label: screen.page.depth > 1 || screen.app.openDay ? "All pages" : "Tablet guide"
        onTapped: {
            if (screen.page.depth > 1 || screen.app.openDay) {
                screen.app.openDay = "";
                screen.app.send("pages");
            } else screen.run(screen.page.guide);
        }
    }
    Tap {
        app: screen.app
        anchors.right: parent.right
        anchors.rightMargin: screen.pad - 28 * screen.u
        y: back.y
        label: screen.app.latest.status
        size: 28
        onTapped: screen.app.send("sync")
    }
    Label {
        x: screen.pad
        y: 145 * screen.u
        width: screen.span
        text: screen.page.title
        font.family: screen.app.display
        font.weight: Font.DemiBold
        font.pixelSize: 76 * screen.u
    }
    Label {
        x: screen.pad
        y: 248 * screen.u
        width: screen.span
        text: screen.problem || screen.app.latest.note || screen.page.caption
        color: screen.problem ? screen.app.ink : screen.app.muted
        font.pixelSize: 34 * screen.u
    }
    Row {
        id: actions
        x: screen.pad
        y: 324 * screen.u
        spacing: 18 * screen.u
        Repeater {
            model: screen.page.actions
            Tap {
                required property var modelData
                required property int index
                app: screen.app
                boxed: true
                strong: index === 0 && label.charAt(0) === "+"
                width: Math.min((screen.span + actions.spacing) / screen.page.actions.length - actions.spacing,
                                Math.max(220 * screen.u, implicitWidth + 20 * screen.u))
                label: modelData.label
                onTapped: screen.run(modelData)
            }
        }
    }
    Item {
        id: body
        x: screen.pad
        y: (screen.page.actions.length ? 462 : 340) * screen.u
        width: screen.span
        height: footer.y - y
        Hairline { color: screen.app.ink; height: 3 * screen.u }
        Label {
            visible: !screen.page.count
            y: grid.height + 80 * screen.u
            width: parent.width
            text: screen.page.empty
            wrapMode: Text.Wrap
            color: screen.app.muted
        }
        Item {
            id: grid
            visible: screen.timeline || screen.calendar
            width: screen.timeline ? parent.width * 0.59 : parent.width
            anchors.right: parent.right
            height: (screen.calendar ? 440 : screen.timeline ? 95 : 0) * screen.u
            Repeater {
                model: screen.page.dates
                Rectangle {
                    id: cell
                    required property int index
                    required property var modelData
                    readonly property int cols: screen.timeline ? 21 : 7
                    readonly property bool chosen: modelData.date === screen.page.selected
                    x: (index % cols) * width
                    y: Math.floor(index / cols) * height + (screen.timeline ? 0 : 45 * screen.u)
                    width: grid.width / cols
                    height: (screen.timeline ? 95 : 123) * screen.u
                    color: chosen ? "black" : "transparent"
                    border.width: modelData.date === screen.page.today ? 4 * screen.u : 0
                    border.color: screen.app.accent
                    Label {
                        visible: screen.calendar && cell.index < 7
                        anchors.horizontalCenter: parent.horizontalCenter
                        y: -40 * screen.u
                        text: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][cell.index % 7]
                        font.pixelSize: 28 * screen.u
                    }
                    Label {
                        anchors.centerIn: parent
                        color: cell.chosen ? "white" : screen.app.ink
                        text: Number(cell.modelData.date.slice(-2)) + (cell.modelData.count ? "   · " + cell.modelData.count : "")
                        font.pixelSize: (screen.timeline ? 26 : 36) * screen.u
                        font.weight: cell.modelData.count ? Font.DemiBold : Font.Normal
                    }
                    Hairline { anchors.bottom: parent.bottom }
                    MouseArea { anchors.fill: parent; enabled: screen.calendar; onClicked: screen.run(cell.modelData) }
                }
            }
        }
        Repeater {
            model: screen.page.rows
            Item {
                id: row
                required property var modelData
                required property int index
                readonly property bool heading: ["h1", "h2"].includes(modelData.icon)
                readonly property bool check: !!modelData.tick || modelData.icon === "todo"
                readonly property bool glyph: !!modelData.icon && !check && !["text","h1","h2","number","rule"].includes(modelData.icon)
                width: body.width
                height: (body.height - grid.height) / screen.page.per
                y: grid.height + index * height
                Hairline { visible: row.index > 0 || screen.calendar }
                MouseArea {
                    anchors.fill: parent
                    onClicked: screen.run(row.modelData)
                }
                PageIcon {
                    visible: row.glyph
                    kind: row.modelData.icon || ""
                    width: 52 * screen.u
                    height: width
                    anchors.verticalCenter: parent.verticalCenter
                }
                Rectangle {
                    visible: row.check
                    anchors.verticalCenter: parent.verticalCenter
                    width: 48 * screen.u
                    height: width
                    radius: 7 * screen.u
                    border.width: 3 * screen.u
                    color: row.modelData.done ? "black" : "white"
                    Label { anchors.centerIn: parent; text: row.modelData.done ? "✓" : ""; color: "white" }
                    MouseArea {
                        anchors.centerIn: parent
                        width: 120 * screen.u
                        height: width
                        enabled: !!row.modelData.tick
                        onClicked: screen.run(row.modelData.tick)
                    }
                }
                Column {
                    x: row.glyph || row.check ? 94 * screen.u : 0
                    width: screen.timeline ? body.width - grid.width - 20 * screen.u : body.width - x - end.width - 20 * screen.u
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 9 * screen.u
                    Label {
                        text: row.modelData.label
                        width: parent.width
                        maximumLineCount: row.height > 191 * screen.u || !row.modelData.meta ? 2 : 1
                        wrapMode: Text.Wrap
                        font.weight: row.heading || row.modelData.meta ? Font.DemiBold : Font.Normal
                        font.pixelSize: (row.heading ? 52 : 40) * screen.u
                        font.strikeout: !!row.modelData.done && row.modelData.icon === "todo"
                    }
                    Label {
                        visible: !!text
                        text: row.modelData.meta || ""
                        width: parent.width
                        maximumLineCount: screen.page.per === 8 && row.height > 190 * screen.u ? 2 : 1
                        wrapMode: Text.Wrap
                        font.pixelSize: (screen.timeline ? 25 : 30) * screen.u
                        color: screen.app.muted
                    }
                }
                Item {
                    visible: screen.timeline
                    width: grid.width
                    height: parent.height
                    anchors.right: parent.right
                    Repeater {
                        model: screen.timeline ? 21 : 0
                        Rectangle {
                            required property int index
                            x: index * parent.width / 21
                            width: Math.max(1, (index % 7 === 0 ? 3 : 1) * screen.u)
                            height: parent.height
                            color: index % 7 === 0 ? "#888888" : "#dddddd"
                        }
                    }
                    Rectangle {
                        visible: screen.timeline && row.modelData.to >= 0 && row.modelData.from < 21
                        x: visible ? Math.max(0, row.modelData.from) * parent.width / 21 : 0
                        width: visible ? Math.max(0, (Math.min(20, row.modelData.to) + 1) * parent.width / 21 - x) : 0
                        anchors.verticalCenter: parent.verticalCenter
                        height: 48 * screen.u
                        radius: 9 * screen.u
                        border.width: 2 * screen.u
                        color: row.index % 2 === 0 ? screen.app.ink : "#aaaaaa"
                    }
                }
                Tap {
                    id: end
                    app: screen.app
                    anchors.verticalCenter: parent.verticalCenter
                    anchors.right: parent.right
                    visible: !screen.timeline || row.modelData.to < 0 || row.modelData.from >= 21
                    width: (screen.timeline ? 170 : 130) * screen.u
                    label: row.modelData.extra ? row.modelData.extra.label : row.modelData.count !== undefined ? String(row.modelData.count) : row.modelData.key ? "→" : ""
                    size: 32
                    boxed: screen.timeline
                    onTapped: screen.run(row.modelData.extra || row.modelData)
                }
            }
        }
        Row {
            visible: screen.page.layout === "board"
            anchors.fill: parent
            spacing: 24 * screen.u
            Repeater {
                model: screen.page.board
                Column {
                    id: lane
                    required property var modelData
                    width: (body.width - 48 * screen.u) / 3
                    spacing: 22 * screen.u
                    Tap {
                        app: screen.app
                        width: parent.width
                        height: 140 * screen.u
                        label: lane.modelData.heading.label + "   " + lane.modelData.heading.count
                        onTapped: screen.run(lane.modelData.heading)
                    }
                    Repeater {
                        model: lane.modelData.cards
                        Rectangle {
                            id: card
                            required property var modelData
                            width: lane.width
                            height: 213 * screen.u
                            radius: 14 * screen.u
                            border.width: Math.max(1, 2 * screen.u)
                            Column {
                                x: 24 * screen.u
                                width: parent.width - 2 * x
                                anchors.verticalCenter: parent.verticalCenter
                                spacing: 12 * screen.u
                                Label {
                                    text: card.modelData.label
                                    width: parent.width
                                    font.pixelSize: 37 * screen.u
                                    maximumLineCount: 2
                                    wrapMode: Text.Wrap
                                    font.weight: Font.DemiBold
                                }
                                Label {
                                    text: card.modelData.meta || ""
                                    visible: !!text
                                    width: parent.width
                                    font.pixelSize: 28 * screen.u
                                    color: screen.app.muted
                                }
                            }
                            MouseArea { anchors.fill: parent; onClicked: screen.run(card.modelData) }
                        }
                    }
                    Tap {
                        app: screen.app
                        boxed: true
                        width: parent.width
                        label: lane.modelData.heading.count > 5 ? "All cards →" : "Open column →"
                        onTapped: screen.run(lane.modelData.heading)
                    }
                }
            }
        }
    }
    Item {
        id: footer
        x: screen.pad
        width: screen.span
        y: screen.height - 156 * screen.u
        height: 135 * screen.u
        Hairline { color: screen.app.ink }
        Tap {
            visible: !!screen.page.previous
            app: screen.app
            y: 14 * screen.u
            label: "← Previous"
            onTapped: screen.run(screen.page.previous)
        }
        Label {
            anchors.centerIn: parent
            visible: screen.page.pages > 1
            text: (screen.page.page + 1) + " of " + screen.page.pages
            font.pixelSize: 31 * screen.u
        }
        Tap {
            app: screen.app
            visible: !!screen.page.next
            anchors.right: parent.right
            y: 14 * screen.u
            label: "Next →"
            onTapped: screen.run(screen.page.next)
        }
    }
    PostSheet {
        id: editor
        app: screen.app
        pageMode: true
        anchors.fill: parent
    }
}
