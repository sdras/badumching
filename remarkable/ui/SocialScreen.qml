import QtQuick

Item {
    id: screen
    property var app
    readonly property var view: app.social
    readonly property real u: app.u
    readonly property real pad: 64 * u
    readonly property real content: width - 2 * pad
    property var moving: null
    property int tagPage: 0
    onViewChanged: {
        if (view && tagPage * 3 >= view.tags.length)
            tagPage = 0;
    }

    function browse(changes) {
        const cursor = { listId: view.listId, start: view.start, date: view.date, tab: view.tab, page: 0 };
        app.send("social", { calendar: Object.assign(cursor, changes) });
    }
    function pick(date) {
        if (moving) {
            if (date === moving.date) {
                moving = null;
                return;
            }
            app.send("post", { post: { listId: view.listId, id: moving.id, date: moving.date, to: date } });
            moving = null;
        } else
            browse({ date: date, tab: "day" });
    }

    Tap {
        id: back
        app: screen.app
        x: screen.pad - 28 * screen.u
        y: 24 * screen.u
        label: app.latest.fromPages ? "← Pages" : "← Week"
        onTapped: app.send("back")
    }
    Tap {
        app: screen.app
        anchors.right: parent.right
        anchors.rightMargin: screen.pad - 28 * screen.u
        y: back.y
        size: 28
        label: screen.app.latest.status
        onTapped: app.send("sync")
    }

    Text {
        anchors.verticalCenter: back.verticalCenter
        anchors.horizontalCenter: parent.horizontalCenter
        width: 740 * screen.u
        text: screen.app.latest.note
        textFormat: Text.PlainText
        horizontalAlignment: Text.AlignHCenter
        elide: Text.ElideRight
        color: screen.app.muted
        font.family: screen.app.sans
        font.pixelSize: 28 * screen.u
    }
    Text {
        x: screen.pad
        y: 132 * screen.u
        width: screen.content - (other.visible ? other.width : 0)
        text: screen.view.name
        textFormat: Text.PlainText
        elide: Text.ElideRight
        color: screen.app.ink
        font.family: screen.app.display
        font.weight: Font.DemiBold
        font.pixelSize: 76 * screen.u
    }
    Tap {
        id: other
        app: screen.app
        anchors.right: parent.right
        anchors.rightMargin: screen.pad - 28 * screen.u
        y: 126 * screen.u
        visible: !!screen.view.nextId && !screen.moving
        label: "Next page →"
        onTapped: {
            screen.tagPage = 0;
            screen.browse({ listId: screen.view.nextId, tab: "day" });
        }
    }

    Text {
        x: screen.pad
        anchors.verticalCenter: navigation.verticalCenter
        text: screen.view.range
        color: screen.app.ink
        font.family: screen.app.sans
        font.weight: Font.DemiBold
        font.pixelSize: 44 * screen.u
    }
    Row {
        id: navigation
        y: 226 * screen.u
        anchors.right: parent.right
        anchors.rightMargin: screen.pad - 28 * screen.u
        spacing: 16 * screen.u
        Tap { app: screen.app; size: 48; width: 132 * screen.u; label: "←"; onTapped: screen.browse(screen.view.previous) }
        Tap { app: screen.app; boxed: true; label: "Today"; onTapped: screen.browse({ start: "", date: "", tab: "day" }) }
        Tap { app: screen.app; size: 48; width: 132 * screen.u; label: "→"; onTapped: screen.browse(screen.view.next) }
    }

    Repeater {
        model: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
        Text {
            required property int index
            required property string modelData
            x: screen.pad + index * calendar.width / 7 + 14 * screen.u
            anchors.bottom: calendar.top
            anchors.bottomMargin: 14 * screen.u
            text: modelData
            color: screen.app.ink
            font.family: screen.app.sans
            font.weight: Font.DemiBold
            font.pixelSize: 32 * screen.u
        }
    }
    Item {
        id: calendar
        x: screen.pad
        y: 398 * screen.u
        width: screen.content
        readonly property real rowHeight: 208 * screen.u
        height: rowHeight * screen.view.days.length / 7
        Repeater {
            model: screen.view.days.length
            SocialDay {
                required property int index
                app: screen.app
                x: (index % 7) * width
                y: Math.floor(index / 7) * height
                width: calendar.width / 7
                height: calendar.rowHeight
                day: screen.view.days[index]
                selected: day.date === (screen.moving ? screen.moving.date : screen.view.date)
                onPicked: screen.pick(day.date)
            }
        }
        Rectangle { anchors.right: parent.right; height: parent.height; width: 2 * screen.u; color: "#aaaaaa" }
        Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 2 * screen.u; color: screen.app.ink }
    }

    Row {
        anchors.horizontalCenter: parent.horizontalCenter
        y: calendar.y + calendar.height + 26 * screen.u
        spacing: 68 * screen.u
        Repeater {
            model: ["Idea", "Draft", "Scheduled", "Posted", "To confirm"]
            Row {
                id: key
                required property string modelData
                spacing: 14 * screen.u
                PostMark {
                    app: screen.app
                    anchors.verticalCenter: parent.verticalCenter
                    stateName: key.modelData === "To confirm" ? "unconfirmed" : key.modelData.toLowerCase()
                }
                Text {
                    text: key.modelData
                    font.family: screen.app.sans
                    font.pixelSize: 30 * screen.u
                    color: screen.app.ink
                }
            }
        }
    }

    Item {
        id: panel
        x: screen.pad
        y: calendar.y + calendar.height + 96 * screen.u
        readonly property real rowHeight: 174 * screen.u
        width: screen.content
        height: parent.height - y
        visible: !screen.moving
        Rectangle { width: parent.width; height: 2 * screen.u; color: screen.app.ink }
        Row {
            spacing: 14 * screen.u
            Repeater {
                model: [
                    { tab: "day", label: screen.view.selected },
                    { tab: "idea", label: "Ideas  " + screen.view.ideas },
                    { tab: "draft", label: "Drafts  " + screen.view.drafts },
                    { tab: "confirm", label: "To confirm  " + screen.view.confirm }
                ]
                Tap {
                    id: tabButton
                    required property var modelData
                    app: screen.app
                    height: 124 * screen.u
                    size: 36
                    label: modelData.label
                    onTapped: screen.browse({ tab: modelData.tab })
                    Rectangle {
                        width: parent.width
                        height: 10 * screen.u
                        color: screen.app.accent
                        visible: tabButton.modelData.tab === screen.view.tab
                    }
                }
            }
        }
        Tap {
            app: screen.app
            y: 12 * screen.u
            anchors.right: parent.right
            strong: true
            boxed: true
            visible: screen.view.tab !== "confirm"
            label: screen.view.tab === "idea" ? "+ Idea" : screen.view.tab === "draft" ? "+ Draft" : "+ Post"
            onTapped: sheet.open(null)
        }

        Text {
            visible: !screen.view.rows.length && screen.view.tab === "confirm"
            y: 172 * screen.u
            text: "All caught up."
            color: screen.app.muted
            font.family: screen.app.sans
            font.pixelSize: 36 * screen.u
        }
        Repeater {
            model: screen.view.rows
            Item {
                id: line
                required property int index
                required property var modelData
                readonly property var post: modelData
                width: panel.width
                height: panel.rowHeight
                y: 124 * screen.u + index * height
                Rectangle { width: parent.width; height: 2 * screen.u; color: "#aaaaaa" }
                PostMark { app: screen.app; width: 30 * screen.u; y: 30 * screen.u; stateName: line.post.state }
                Text {
                    id: name
                    x: 56 * screen.u
                    y: 18 * screen.u
                    width: actions.x - x - 20 * screen.u
                    text: {
                        if (line.post.text)
                            return line.post.text.replace(/\n+/g, "\n");
                        if (!line.post.inkId)
                            return "Untitled post";
                        return line.post.stage === "draft" ? "Handwritten draft" :
                            line.post.stage === "idea" ? "Handwritten idea" : "Handwritten post";
                    }
                    wrapMode: Text.Wrap
                    maximumLineCount: 2
                    textFormat: Text.PlainText
                    elide: Text.ElideRight
                    color: screen.app.ink
                    font.family: screen.app.sans
                    font.pixelSize: 38 * screen.u
                }
                Text {
                    x: name.x
                    anchors.top: name.bottom
                    anchors.topMargin: 6 * screen.u
                    width: name.width
                    text: {
                        const meta = [sheet.stageLabel(line.post.stage)];
                        if (line.post.inkId && line.post.text)
                            meta.push("Handwriting");
                        if (screen.view.tab !== "day" && line.post.when)
                            meta.push(line.post.when);
                        return meta.concat(screen.view.tags.filter(t => line.post.platforms.includes(t.id)).map(t => t.name)).join("  ·  ");
                    }
                    textFormat: Text.PlainText
                    elide: Text.ElideRight
                    color: screen.app.muted
                    font.family: screen.app.sans
                    font.pixelSize: 30 * screen.u
                }
                MouseArea { width: actions.x; height: parent.height; onClicked: sheet.open(line.post) }
                Row {
                    id: actions
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    Tap {
                        app: screen.app
                        size: 31
                        label: line.post.date ? "Move" : "Pick date"
                        onTapped: screen.moving = line.post
                    }
                    Tap {
                        app: screen.app
                        size: 31
                        boxed: true
                        label: line.post.readOnly && !line.post.inkId ? "Status" : "Edit"
                        onTapped: sheet.open(line.post)
                    }
                }
            }
        }

        // The writing area grows on quieter days. The whole space opens the same editor as + Post.
        Item {
            id: paper
            visible: screen.view.tab !== "confirm"
            width: parent.width
            y: 124 * screen.u + screen.view.rows.length * panel.rowHeight
            height: footer.y - y
            Rectangle { width: parent.width; height: 2 * screen.u; color: "#aaaaaa" }
            Text {
                x: 4 * screen.u
                y: 38 * screen.u
                text: screen.view.tab === "idea" ? "Tap to handwrite an idea…" : screen.view.tab === "draft" ?
                    "Tap to handwrite a draft…" : "Tap to handwrite a post for " + screen.view.selected + "…"
                font.family: screen.app.sans
                font.pixelSize: 38 * screen.u
                color: screen.app.muted
            }
            Repeater {
                model: Math.max(0, Math.floor((paper.height - 60 * screen.u) / (74 * screen.u)))
                Rectangle {
                    required property int index
                    width: paper.width
                    y: (104 + index * 74) * screen.u
                    height: Math.max(1, 2 * screen.u)
                    color: "#bbbbbb"
                }
            }
            // If the first gesture is writing rather than a tap, keep that stroke.
            PenInput {
                allowTouch: screen.app.touchInk
                property var path: []
                onBegin: (px, py) => {
                    path = [];
                    capture(px, py);
                }
                onExtend: (px, py) => capture(px, py)
                function capture(px, py) {
                    const spec = screen.view.ink;
                    const x = Math.round(px * spec.size / width);
                    const y = Math.round(py * spec.size / width);
                    if (x < 0 || y < 0 || x > spec.size || y > spec.size || path.length >= spec.maxPoints * 2)
                        return;
                    if (!path.length || x !== path[path.length - 2] || y !== path[path.length - 1])
                        path.push(x, y);
                }
                onFinish: sheet.startWriting(path)
                onClicked: if (!sheet.visible) sheet.open(null, true)
            }
        }

        Item {
            id: footer
            y: parent.height - 126 * screen.u
            width: parent.width
            height: 100 * screen.u
            Rectangle { width: parent.width; height: 2 * screen.u; color: screen.app.ink }
            Text {
                id: week
                anchors.verticalCenter: parent.verticalCenter
                text: screen.view.tags.length ? "Week of " + screen.view.week : ""
                color: screen.app.ink
                font.family: screen.app.sans
                font.weight: Font.DemiBold
                font.pixelSize: 29 * screen.u
            }
            Row {
                anchors.left: week.right
                anchors.leftMargin: 32 * screen.u
                anchors.verticalCenter: parent.verticalCenter
                spacing: 24 * screen.u
                Repeater {
                    model: screen.view.tags.slice(screen.tagPage * 3, screen.tagPage * 3 + 3)
                    Text {
                        required property var modelData
                        anchors.verticalCenter: parent.verticalCenter
                        text: modelData.name + "  " + modelData.count + (modelData.target ? "/" + modelData.target : "")
                        textFormat: Text.PlainText
                        width: Math.min(implicitWidth, 226 * screen.u)
                        elide: Text.ElideMiddle
                        color: screen.app.ink
                        font.family: screen.app.sans
                        font.pixelSize: 28 * screen.u
                    }
                }
                Tap {
                    app: screen.app
                    visible: screen.view.tags.length > 3
                    label: "…"
                    onTapped: screen.tagPage = (screen.tagPage + 1) % Math.ceil(screen.view.tags.length / 3)
                }
            }
            Row {
                visible: screen.view.pages > 1
                anchors.right: parent.right
                Tap { app: screen.app; label: "←"; enabled: screen.view.page > 0; onTapped: screen.browse({ page: screen.view.page - 1 }) }
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: (screen.view.page + 1) + " of " + screen.view.pages
                    color: screen.app.muted
                    font.family: screen.app.sans
                    font.pixelSize: 30 * screen.u
                }
                Tap { app: screen.app; label: "→"; enabled: screen.view.page + 1 < screen.view.pages; onTapped: screen.browse({ page: screen.view.page + 1 }) }
            }
        }
    }

    Column {
        x: screen.pad
        y: panel.y
        width: screen.content
        spacing: 34 * screen.u
        visible: !!screen.moving
        Rectangle { width: parent.width; height: 6 * screen.u; color: screen.app.ink }
        Text {
            text: "Pick a date above"
            color: screen.app.ink
            font.family: screen.app.display
            font.weight: Font.DemiBold
            font.pixelSize: 54 * screen.u
        }
        Text {
            width: parent.width
            text: screen.moving ? screen.moving.text : ""
            textFormat: Text.PlainText
            wrapMode: Text.Wrap
            maximumLineCount: 3
            elide: Text.ElideRight
            color: screen.app.ink
            font.family: screen.app.sans
            font.pixelSize: 40 * screen.u
        }
        Row {
            spacing: 24 * screen.u
            Tap { app: screen.app; boxed: true; label: "Cancel"; onTapped: screen.moving = null }
            Tap { app: screen.app; visible: !!screen.moving && !!screen.moving.date; label: "Take off calendar"; onTapped: screen.pick("") }
        }
    }

    PostSheet { id: sheet; anchors.fill: parent; app: screen.app }
}
