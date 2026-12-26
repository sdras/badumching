import QtQuick

// Use outlines so the same marks work in grayscale and on the color panel.
Canvas {
    id: icon
    property string kind
    onKindChanged: requestPaint()
    onPaint: {
        const c = getContext("2d");
        c.reset();
        c.scale(width / 48, height / 48);
        c.strokeStyle = "#222222";
        c.fillStyle = "#222222";
        c.lineWidth = 3;
        c.lineCap = "round";
        c.lineJoin = "round";
        function line(a, b, x, y) {
            c.beginPath(); c.moveTo(a, b); c.lineTo(x, y); c.stroke();
        }
        function circle(x, y, r) {
            c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
        }
        if (kind === "folder") {
            c.beginPath(); c.moveTo(3, 38); c.lineTo(3, 10); c.lineTo(19, 10);
            c.lineTo(24, 15); c.lineTo(44, 15); c.lineTo(44, 38); c.closePath(); c.stroke();
            line(4, 21, 43, 21);
        } else if (kind === "board") {
            c.strokeRect(3, 6, 10, 31); c.strokeRect(19, 6, 10, 20); c.strokeRect(35, 6, 10, 27);
        } else if (kind === "gantt") {
            line(5, 4, 5, 44);
            c.fillRect(11, 8, 18, 6); c.fillRect(20, 21, 22, 6); c.fillRect(29, 34, 15, 6);
        } else if (kind === "goal") {
            circle(24, 24, 19); circle(24, 24, 11); circle(24, 24, 3);
        } else if (kind === "calendar" || kind === "social" || kind === "day") {
            c.strokeRect(5, 9, 38, 32); line(6, 18, 42, 18); line(15, 5, 15, 12); line(33, 5, 33, 12);
            c.fillRect(12, 24, 6, 6); c.fillRect(22, 24, 6, 6);
        } else if (kind === "list" || kind === "todo") {
            for (let i = 9; i < 40; i += 14) { c.strokeRect(4, i - 3, 7, 7); line(19, i, 43, i); }
        } else if (kind === "journal") {
            c.strokeRect(8, 4, 32, 40); line(16, 4, 16, 44); line(22, 15, 34, 15); line(22, 23, 31, 23);
        } else if (kind === "table") {
            c.strokeRect(3, 7, 42, 34); line(3, 18, 45, 18); line(3, 30, 45, 30); line(22, 7, 22, 41);
        } else if (kind === "archive") {
            c.strokeRect(4, 7, 40, 9); c.strokeRect(7, 16, 34, 24); line(19, 24, 29, 24);
        } else if (kind === "move" || kind === "toggle") {
            line(9, 24, 38, 24); line(26, 12, 38, 24); line(26, 36, 38, 24);
        } else if (kind === "bullet") {
            c.beginPath(); c.arc(24, 24, 6, 0, Math.PI * 2); c.fill();
        } else {
            c.strokeRect(7, 4, 34, 40); line(14, 14, 34, 14); line(14, 23, 34, 23); line(14, 32, 26, 32);
        }
    }
}
