import QtQuick

// Fixed page coordinates keep the same handwriting on different screen sizes.
// Strokes are immutable after pen-up, so undo only needs shallow page copies.
Item {
    id: pad
    property var spec
    property var strokes: []
    property var undoStack: []
    property var redoStack: []
    property bool historyClipped: false
    readonly property bool modified: historyClipped || undoStack.length > 0
    property bool erasing: false
    property bool selecting: false
    property point startCorner
    property point endCorner
    readonly property rect selection: Qt.rect(Math.min(startCorner.x, endCorner.x), Math.min(startCorner.y, endCorner.y),
                                                Math.abs(endCorner.x - startCorner.x), Math.abs(endCorner.y - startCorner.y))
    readonly property bool hasSelection: selecting && selection.width >= 8 && selection.height >= 8
    function selectAll() {
        selecting = true;
        startCorner = Qt.point(0, 0);
        endCorner = Qt.point(spec.size, spec.size);
    }
    function clearSelection() {
        selecting = false;
        startCorner = endCorner = Qt.point(0, 0);
    }
    property int points: 0
    readonly property bool full: points >= spec.maxPoints || strokes.length >= spec.maxStrokes
    readonly property bool drawing: pen.tracking || markerDown
    property bool markerReady: false
    property bool markerDown: false
    property bool eraserTip: false
    function endMarker() {
        markerDown = false;
        eraserTip = false;
    }
    function receiveMarker(events) {
        if (!visible || !enabled || !markerReady)
            return;
        for (const event of events) {
            const kind = event[0];
            if (kind === "up") {
                endMarker();
                continue;
            }
            if (kind === "pen" || kind === "eraser") {
                pen.stop();
                pen.started = false;
                markerDown = true;
                eraserTip = kind === "eraser";
            }
            if (markerDown)
                pen.sample(event[1] * scaleFactor, event[2] * scaleFactor);
        }
    }
    onMarkerReadyChanged: if (!markerReady) endMarker()
    property bool allowTouch: false
    // Completed ink is independent of the renderer. Repaint all tiles only
    // on a full replay (erase, undo, redo, resize or open).
    function repaint() {
        for (let i = 0; i < tiles.count; ++i)
            tiles.itemAt(i).redraw();
    }
    readonly property real scaleFactor: width / (spec.size || 1500)
    height: width
    clip: true

    function reset(page) {
        endMarker();
        clearSelection();
        erasing = false;
        historyClipped = false;
        undoStack = [];
        redoStack = [];
        restore(page);
    }
    function restore(page) {
        strokes = page;
        points = page.reduce((n, line) => n + line.length / 2, 0);
        repaint();
    }
    function undo() {
        redoStack = redoStack.concat([strokes]);
        restore(undoStack[undoStack.length - 1]);
        undoStack = undoStack.slice(0, -1);
    }
    function redo() {
        undoStack = undoStack.concat([strokes]);
        restore(redoStack[redoStack.length - 1]);
        redoStack = redoStack.slice(0, -1);
    }
    function remember() {
        if (undoStack.length === 40)
            historyClipped = true;
        undoStack = undoStack.slice(-39).concat([strokes]);
        redoStack = [];
    }

    // A tap or sweep erases whole strokes, including single-point dots.
    function touches(line, x, y) {
        for (let i = 0; i < line.length; i += 2) {
            const j = Math.max(0, i - 2);
            const dx = line[i] - line[j], dy = line[i + 1] - line[j + 1];
            const px = x - line[j], py = y - line[j + 1];
            const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
            if ((px - dx * t) ** 2 + (py - dy * t) ** 2 < 22 * 22)
                return true;
        }
        return false;
    }

    Repeater {
        model: 17
        Rectangle {
            required property int index
            width: pad.width
            height: Math.max(1, 2 * pad.scaleFactor)
            y: (index + 1) * pad.height / 17 - height
            color: "#cccccc"
        }
    }

    // A single full-page Canvas uploads a tablet-sized image on every move.
    // Only invalidate the small tiles under the tip, never the surrounding UI.
    readonly property real tileSize: Math.ceil(width / 5)
    function dirty(x, y, x2, y2) {
        const t = tileSize / scaleFactor;
        const r = spec.width;
        for (let row = Math.max(0, Math.floor((Math.min(y, y2) - r) / t)); row <= Math.min(4, Math.floor((Math.max(y, y2) + r) / t)); ++row)
            for (let col = Math.max(0, Math.floor((Math.min(x, x2) - r) / t)); col <= Math.min(4, Math.floor((Math.max(x, x2) + r) / t)); ++col)
                tiles.itemAt(row * 5 + col).queueStroke(strokes.length - 1);
    }
    Repeater {
        id: tiles
        model: 25
        Canvas {
            required property int index
            x: index % 5 * pad.tileSize
            y: Math.floor(index / 5) * pad.tileSize
            width: pad.tileSize
            height: width
            property int lastLine: -1
            property int offset: 0
            // A burst of samples only needs one paint per tile. When the pen
            // returns, skip all strokes written on other tiles in the meantime.
            property int firstDirty: -1
            function queueStroke(n) {
                if (firstDirty >= 0)
                    return;
                firstDirty = n;
                requestPaint();
            }
            function redraw() {
                firstDirty = 0;
                lastLine = -1;
                requestPaint();
            }
            onAvailableChanged: if (available) redraw()
            onVisibleChanged: if (visible) redraw()
            onWidthChanged: redraw()
            onPaint: {
                const fromLine = Math.max(0, lastLine, firstDirty);
                firstDirty = -1;
                const ctx = getContext("2d");
                if (!ctx)
                    return;
                if (lastLine < 0)
                    ctx.clearRect(0, 0, width, height);
                ctx.save();
                ctx.translate(-x, -y);
                ctx.scale(pad.scaleFactor, pad.scaleFactor);
                ctx.lineWidth = pad.spec.width;
                ctx.strokeStyle = "black";
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                for (let n = fromLine; n < pad.strokes.length; ++n) {
                    const line = pad.strokes[n];
                    const start = n === lastLine ? offset : 0;
                    if (start === line.length)
                        continue;
                    const from = Math.max(0, start - 2);
                    ctx.beginPath();
                    ctx.moveTo(line[from], line[from + 1]);
                    if (line.length === 2)
                        ctx.lineTo(line[0] + 0.1, line[1]);
                    for (let i = from + 2; i < line.length; i += 2)
                        ctx.lineTo(line[i], line[i + 1]);
                    ctx.stroke();
                    lastLine = n;
                    offset = line.length;
                }
                ctx.restore();
            }
        }
    }

    function firstStroke(line) {
        if (line.length >= 4) {
            remember();
            restore([line]);
        }
    }

    Rectangle {
        visible: pad.hasSelection
        x: pad.selection.x * pad.scaleFactor
        y: pad.selection.y * pad.scaleFactor
        width: pad.selection.width * pad.scaleFactor
        height: pad.selection.height * pad.scaleFactor
        color: "transparent"
        border.width: Math.max(2, 4 * pad.scaleFactor)
        border.color: "black"
    }

    PenInput {
        id: pen
        // When native Marker events arrive, Qt must not duplicate them.
        enabled: !pad.markerReady || pad.allowTouch || pad.selecting
        allowTouch: pad.allowTouch || pad.selecting
        property bool started: false
        onBegin: (px, py) => {
            if (pad.markerDown)
                return;
            started = false;
            sample(px, py);
        }
        onExtend: (px, py) => { if (!pad.markerDown) sample(px, py); }
        function sample(px, py) {
            const x = Math.round(px / pad.scaleFactor);
            const y = Math.round(py / pad.scaleFactor);
            if (pad.selecting) {
                const corner = Qt.point(Math.min(pad.spec.size, Math.max(0, x)), Math.min(pad.spec.size, Math.max(0, y)));
                if (!started)
                    pad.startCorner = corner;
                pad.endCorner = corner;
                started = true;
                return;
            }
            if (x < 0 || x > pad.spec.size || y < 0 || y > pad.spec.size) {
                started = false;
                return;
            }
            if (pad.erasing || pad.eraserTip) {
                const kept = pad.strokes.filter(line => !pad.touches(line, x, y));
                if (kept.length === pad.strokes.length)
                    return;
                if (!started)
                    pad.remember();
                started = true;
                pad.restore(kept);
                return;
            }
            if (!started) {
                if (pad.full)
                    return;
                pad.remember();
                pad.strokes = pad.strokes.concat([[x, y]]);
                pad.dirty(x, y, x, y);
                started = true;
            } else {
                const line = pad.strokes[pad.strokes.length - 1];
                if (pad.points >= pad.spec.maxPoints || (line[line.length - 2] === x && line[line.length - 1] === y))
                    return;
                pad.dirty(line[line.length - 2], line[line.length - 1], x, y);
                line.push(x, y);
            }
            ++pad.points;
        }
    }
}
