import QtQuick

// Before there is a planner to show: starting up, not set up, or signed out.
Item {
    id: screen
    property var app
    readonly property var latest: app.latest
    readonly property bool signIn: !!latest && latest.screen === "sign-in"
    readonly property bool typing: signIn && latest.codeSent

    Tap {
        app: screen.app
        x: 36 * app.u
        y: 24 * app.u
        label: "← Close"
        onTapped: screen.app.close()
    }

    Column {
        x: 200 * screen.app.u
        y: 320 * screen.app.u
        width: parent.width - 2 * x
        spacing: 40 * screen.app.u

        Text {
            text: "badumching"
            color: screen.app.ink
            font.family: screen.app.display
            font.weight: Font.DemiBold
            font.pixelSize: 96 * screen.app.u
        }
        Text {
            width: parent.width
            wrapMode: Text.Wrap
            textFormat: Text.PlainText
            text: !screen.latest ? "Starting…"
                : screen.latest.screen === "setup" ? "This tablet isn't set up yet. On your computer, run remarkable/deploy.sh from the badumching folder."
                : screen.typing ? "Enter the code sent to " + screen.latest.email + "."
                : screen.signIn ? "Sign in to bring your pages here. A code will be sent to " + screen.latest.email + "."
                : "Getting your pages…"
            color: screen.app.ink
            font.family: screen.app.sans
            font.pixelSize: 42 * screen.app.u
        }
        Text {
            width: parent.width
            wrapMode: Text.Wrap
            textFormat: Text.PlainText
            visible: text !== ""
            text: screen.latest ? screen.latest.note : ""
            color: screen.app.ink
            font.family: screen.app.sans
            font.weight: Font.DemiBold
            font.pixelSize: 38 * screen.app.u
        }
        Rectangle {
            visible: screen.typing
            width: parent.width
            height: 130 * screen.app.u
            radius: 14 * screen.app.u
            border.width: 3 * screen.app.u
            border.color: screen.app.ink
            TextInput {
                id: code
                anchors.fill: parent
                horizontalAlignment: TextInput.AlignHCenter
                verticalAlignment: TextInput.AlignVCenter
                maximumLength: 10
                color: screen.app.ink
                font.family: screen.app.sans
                font.letterSpacing: 14 * screen.app.u
                font.pixelSize: 68 * screen.app.u
            }
        }
        Keyboard {
            visible: screen.typing
            app: screen.app
            width: parent.width
            height: 620 * screen.app.u
            digits: true
            field: code
            doneLabel: "Sign in"
            onDone: {
                screen.app.send("sign-in", { text: code.text });
                code.text = "";
            }
        }
        Tap {
            visible: screen.signIn
            app: screen.app
            boxed: true
            strong: !screen.typing
            label: screen.typing ? "Send another code" : "Send me a code"
            onTapped: screen.app.send("send-code")
        }
    }
}
