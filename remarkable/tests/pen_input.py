"""Exercise the real QML pen area offscreen with Qt's mouse, touch and tablet events."""
import os
import unittest
from pathlib import Path

os.environ["QT_QPA_PLATFORM"] = "offscreen"
os.environ["QT_QUICK_BACKEND"] = "software"

from PySide6.QtCore import QEvent, QPoint, Qt, QUrl
from PySide6.QtGui import QGuiApplication, QInputDevice, QPointingDevice, QTabletEvent
from PySide6.QtQuick import QQuickView
from PySide6.QtTest import QTest


class PenInputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QGuiApplication([])
        cls.marker = QPointingDevice("Marker", 180, QInputDevice.Stylus, QPointingDevice.Pen,
                                     QInputDevice.Position | QInputDevice.Pressure, 1, 1)
        cls.touch = QTest.createTouchDevice()

    def setUp(self):
        self.view = QQuickView()
        self.view.resize(750, 750)
        self.view.setResizeMode(QQuickView.SizeRootObjectToView)
        self.view.setInitialProperties({"spec": {"size": 1500, "width": 5, "maxPoints": 12000, "maxStrokes": 1200}})
        self.view.setSource(QUrl.fromLocalFile(str(Path(__file__).resolve().parents[1] / "ui/InkPad.qml")))
        self.assertEqual(self.view.status(), QQuickView.Ready)
        self.pad = self.view.rootObject()
        self.view.show()
        QTest.qWait(20)

    def tearDown(self):
        self.view.close()
        self.view.deleteLater()
        self.app.processEvents()

    def strokes(self):
        return self.pad.property("strokes").toVariant()

    def test_marker_lift_keeps_last_position_without_duplicate_mouse_strokes(self):
        for event, x in [(QEvent.TabletPress, 100), (QEvent.TabletMove, 155), (QEvent.TabletRelease, 162)]:
            point = QPoint(x, 150)
            button = Qt.NoButton if event == QEvent.TabletMove else Qt.LeftButton
            buttons = Qt.NoButton if event == QEvent.TabletRelease else Qt.LeftButton
            self.app.sendEvent(self.view, QTabletEvent(event, self.marker, point, self.view.mapToGlobal(point),
                                                       0.5, 0, 0, 0, 0, 0, Qt.NoModifier, button, buttons))
        self.assertFalse(self.pad.property("drawing"))
        self.assertEqual(self.strokes(), [[200, 300, 310, 300, 324, 300]])

    def test_mouse_release_without_move_and_undo_across_tiles(self):
        QTest.mousePress(self.view, Qt.LeftButton, Qt.NoModifier, QPoint(10, 10))
        QTest.mouseRelease(self.view, Qt.LeftButton, Qt.NoModifier, QPoint(400, 400))
        before = [[20, 20, 800, 800]]
        self.assertEqual(self.strokes(), before)
        self.pad.setProperty("erasing", True)
        QTest.mouseClick(self.view, Qt.LeftButton, Qt.NoModifier, QPoint(200, 200))
        self.assertEqual(self.strokes(), [])
        self.pad.undo()
        self.assertEqual(self.strokes(), before)
        self.pad.redo()
        self.assertEqual(self.strokes(), [])

    def test_direct_paper_pro_strokes_render_and_erase_with_touch_off(self):
        self.pad.setProperty("markerReady", True)
        self.pad.receiveMarker([["pen", 100, 106], ["move", 600, 106]])
        self.assertTrue(self.pad.property("drawing"))
        self.pad.receiveMarker([["move", 1100, 106], ["up"]])
        self.assertFalse(self.pad.property("drawing"))
        QTest.qWait(60)
        self.assertEqual(self.strokes(), [[100, 106, 600, 106, 1100, 106]])
        image = self.view.grabWindow()
        for x in (60, 149, 150, 291, 466, 549):
            self.assertLess(image.pixelColor(x, 53).red(), 40)
        self.pad.receiveMarker([["eraser", 500, 106], ["up"]])
        self.assertEqual(self.strokes(), [])
        self.pad.undo()
        self.assertEqual(self.strokes(), [[100, 106, 600, 106, 1100, 106]])

    def test_tile_revisit_preserves_old_ink_and_all_strokes_in_one_packet(self):
        self.pad.setProperty("markerReady", True)
        self.pad.receiveMarker([["pen", 42, 100], ["move", 192, 100], ["up"]])
        QTest.qWait(45)
        self.pad.receiveMarker([["pen", 1150, 1100], ["move", 1370, 1100], ["up"]] * 60)
        QTest.qWait(45)
        self.pad.receiveMarker([["pen", 40, 148], ["move", 180, 148], ["up"],
                                ["pen", 40, 200], ["move", 180, 200], ["up"]])
        QTest.qWait(45)
        image = self.view.grabWindow()
        for y in (50, 74, 100):
            self.assertLess(image.pixelColor(60, y).red(), 40)
        self.assertEqual(len(self.strokes()), 63)
        self.assertEqual(self.pad.property("points"), 126)

    def test_selecting_in_either_direction_does_not_change_the_ink(self):
        self.pad.setProperty("markerReady", True)
        self.pad.receiveMarker([["pen", 400, 100], ["up"]])
        self.pad.setProperty("selecting", True)
        self.pad.receiveMarker([["pen", 700, 400], ["move", 200, 60], ["up"]])
        self.assertTrue(self.pad.property("hasSelection"))
        self.assertEqual(self.pad.property("selection").getRect(), (200, 60, 500, 340))
        self.pad.selectAll()
        self.assertEqual(self.pad.property("selection").getRect(), (0, 0, 1500, 1500))
        self.pad.clearSelection()
        self.assertFalse(self.pad.property("hasSelection"))
        self.assertEqual(self.strokes(), [[400, 100]])

    def test_touch_is_opt_in(self):
        for enabled in (False, True):
            self.pad.setProperty("allowTouch", enabled)
            QTest.touchEvent(self.view, self.touch).press(0, QPoint(45, 45), self.view).commit()
            QTest.touchEvent(self.view, self.touch).move(0, QPoint(65, 65), self.view).commit()
            QTest.touchEvent(self.view, self.touch).release(0, QPoint(80, 80), self.view).commit()
            self.assertEqual(self.strokes(), [[90, 90, 130, 130, 160, 160]] if enabled else [])


if __name__ == "__main__":
    unittest.main()
