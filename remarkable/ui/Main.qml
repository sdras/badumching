import QtQuick
import net.asivery.AppLoad 1.0

// The root AppLoad loads. It holds what the backend last said and passes taps back; every screen
// draws from `latest`. No animation anywhere: on e-ink each frame is a flash.
Rectangle {
    id: root
    anchors.fill: parent
    color: "white"

    signal close
    signal inkReceived(var page)
    signal postResult(bool saved)
    signal pageForm(var form)
    signal pageResult(string error)
    signal markerData(var packet)
    signal transcript(var result)
    signal inboxPreview(var preview)
    function unloading() {
        // Ends the backend too; it sends anything still waiting before it exits.
        endpoint.terminate();
    }

    property var latest: null
    // The day opened full screen, by key; empty shows the week.
    property string openDay: ""
    // An opt-in for tablets whose pen arrives as touch. Reset on the next app launch.
    property bool touchInk: false
    readonly property var week: latest && latest.week ? latest.week : null
    readonly property var social: latest && latest.social ? latest.social : null
    readonly property var page: latest && latest.page ? latest.page : null
    readonly property var day: {
        if (!week || !openDay)
            return null;
        return week.days.find(d => d.key === openDay) || null;
    }

    function send(op, more) {
        endpoint.sendMessage(1, JSON.stringify(Object.assign({ op: op }, more || {})));
    }

    // Pixels at the Paper Pro's own width, so other sizes scale.
    readonly property real u: width / 1620
    readonly property color ink: "black"
    readonly property color muted: "#555555"
    readonly property color accent: week ? week.accent : social ? social.accent : page ? page.accent : "#5b5bd6"
    readonly property string sans: hanken.name
    readonly property string display: gabarito.name
    readonly property string serif: caslon.name

    FontLoader { id: caslon; source: "qrc:/fonts/LibreCaslonDisplay-Regular.ttf" }
    FontLoader { id: hanken; source: "qrc:/fonts/HankenGrotesk-Regular.ttf" }
    FontLoader { source: "qrc:/fonts/HankenGrotesk-SemiBold.ttf" }
    FontLoader { id: gabarito; source: "qrc:/fonts/Gabarito-SemiBold.ttf" }

    AppLoad {
        id: endpoint
        applicationID: "badumching"
        onMessageReceived: (type, contents) => {
            if (type === 101)
                root.latest = JSON.parse(contents);
            else if (type === 102)
                root.inkReceived(JSON.parse(contents));
            else if (type === 103)
                root.postResult(JSON.parse(contents));
            else if (type === 104)
                root.pageForm(JSON.parse(contents));
            else if (type === 105)
                root.pageResult(JSON.parse(contents).error);
            else if (type === 106)
                root.markerData(JSON.parse(contents));
            else if (type === 107)
                root.transcript(JSON.parse(contents));
            else if (type === 108)
                root.inboxPreview(JSON.parse(contents));
        }
    }

    WeekScreen {
        anchors.fill: parent
        app: root
        visible: root.week !== null && root.day === null
    }

    DayScreen {
        anchors.fill: parent
        app: root
        visible: root.day !== null
    }

    Loader {
        anchors.fill: parent
        active: root.social !== null
        sourceComponent: SocialScreen { app: root }
    }

    Loader {
        anchors.fill: parent
        active: root.page !== null
        sourceComponent: PageScreen { app: root }
    }

    SignInScreen {
        anchors.fill: parent
        app: root
        visible: root.week === null && root.social === null && root.page === null
    }
}
