import QtQuick

// Fixed page coordinates keep the same handwriting on different screen sizes.
// Strokes are immutable after pen-up, so undo only needs shallow page copies.
Item {
    id: pad
    property var spec
    property var strokes: []
    property var undoStack: []
    property var redoStack: []
    property bool erasing: false
    property int points: 0
    readonly property bool full: points >= spec.maxPoints || strokes.length >= spec.maxStrokes
    readonly property bool drawing: pen.active
    readonly property real scaleFactor: width / spec.size
    height: width
    clip: true

    function reset(page) {
        erasing = false;
        undoStack = [];
        redoStack = [];
        restore(page);
    }
    function restore(page) {
        strokes = page;
        points = page.reduce((n, line) => n + line.length / 2, 0);
        canvas.redraw();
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

    Canvas {
        id: canvas
        anchors.fill: parent
        // Continue from the last painted point between frames. Replay the page
        // only when existing lines change or the drawing surface is recreated.
        property int lastLine: -1
        property int offset: 0
        function redraw() {
            lastLine = -1;
            requestPaint();
        }
        onAvailableChanged: if (available) redraw()
        onVisibleChanged: if (visible) redraw()
        onWidthChanged: redraw()
        onPaint: {
            const ctx = getContext("2d");
            if (lastLine < 0) {
                ctx.clearRect(0, 0, width, height);
                offset = 0;
            }
            ctx.save();
            ctx.scale(pad.scaleFactor, pad.scaleFactor);
            ctx.lineWidth = pad.spec.width;
            ctx.strokeStyle = "black";
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            for (let n = Math.max(0, lastLine); n < pad.strokes.length; ++n) {
                const line = pad.strokes[n];
                const start = n === lastLine ? offset : 0;
                if (start === line.length)
                    continue;
                ctx.beginPath();
                const from = Math.max(0, start - 2);
                ctx.moveTo(line[from], line[from + 1]);
                if (line.length === 2)
                    ctx.lineTo(line[0] + 0.01, line[1]);
                for (let i = from + 2; i < line.length; i += 2)
                    ctx.lineTo(line[i], line[i + 1]);
                ctx.stroke();
                lastLine = n;
                offset = line.length;
            }
            ctx.restore();
        }
    }

    PointHandler {
        id: pen
        target: null
        // AppLoad also delivers mouse-compatible pen events. Leave touch for controls.
        acceptedDevices: PointerDevice.Stylus | PointerDevice.Mouse
        property bool started: false
        onActiveChanged: {
            started = false;
            if (active)
                sample();
        }
        onPointChanged: if (active) sample()

        function sample() {
            const x = Math.round(point.position.x / pad.scaleFactor);
            const y = Math.round(point.position.y / pad.scaleFactor);
            if (x < 0 || x > pad.spec.size || y < 0 || y > pad.spec.size) {
                started = false;
                return;
            }
            if (pad.erasing) {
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
                started = true;
            } else {
                const line = pad.strokes[pad.strokes.length - 1];
                if (pad.points >= pad.spec.maxPoints || (line[line.length - 2] === x && line[line.length - 1] === y))
                    return;
                line.push(x, y);
            }
            ++pad.points;
            canvas.requestPaint();
        }
    }
}
