import os

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")  # nessuna finestra a video

from PySide6.QtWidgets import QApplication

from pfm.ui.main_window import MainWindow


def test_main_window_shows_version_and_database(tmp_path):
    application = QApplication.instance() or QApplication([])
    window = MainWindow(tmp_path / "pfm.db", 1)
    assert "0.0.1" in window.windowTitle()
    assert "pfm.db" in window.statusBar().currentMessage()
    window.close()
    application.processEvents()
