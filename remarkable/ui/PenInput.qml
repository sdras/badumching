import QtQuick

// Hold the press until release, including the last sample. Some AppLoad builds
// deliver Marker input as mouse events, others as native tablet events.
MouseArea {
    id: surface
    anchors.fill: parent
    preventStealing: true
    acceptedButtons: Qt.AllButtons
    property bool allowTouch: false
    property bool tracking: false
    signal begin(real px, real py)
    signal extend(real px, real py)
    signal finish()

    function startAt(px, py) {
        if (tracking)
            return;
        tracking = true;
        begin(px, py);
    }
    function endAt(px, py) {
        if (!tracking)
            return;
        extend(px, py);
        stop();
    }
    function stop() {
        if (tracking) {
            tracking = false;
            finish();
        }
    }
    onPressed: mouse => {
        if (allowTouch || !finger.active)
            startAt(mouse.x, mouse.y);
    }
    onPositionChanged: mouse => {
        if (tracking && pressed && !marker.active)
            extend(mouse.x, mouse.y);
    }
    onReleased: mouse => {
        if (!marker.active)
            endAt(mouse.x, mouse.y);
    }
    onCanceled: stop()
    onVisibleChanged: if (!visible) tracking = false

    PointHandler {
        id: finger
        target: null
        acceptedDevices: PointerDevice.TouchScreen
        onActiveChanged: {
            if (!surface.allowTouch || marker.active)
                return;
            if (active)
                surface.startAt(point.position.x, point.position.y);
            else
                surface.endAt(point.position.x, point.position.y);
        }
        onPointChanged: if (surface.allowTouch && active && surface.tracking && !marker.active)
            surface.extend(point.position.x, point.position.y)
    }
    PointHandler {
        id: marker
        target: null
        acceptedDevices: PointerDevice.Stylus
        acceptedButtons: Qt.AllButtons
        onActiveChanged: {
            if (active)
                surface.startAt(point.position.x, point.position.y);
            else
                surface.endAt(point.position.x, point.position.y);
        }
        onPointChanged: if (active && surface.tracking) surface.extend(point.position.x, point.position.y)
    }
}
