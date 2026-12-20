"""Shared test setup: robot status files go to a temporary folder, never to data/status (audit Dec 20, 2026: running
pytest rewrote data/status/distributions.json)."""
import pytest


@pytest.fixture(autouse=True)
def _status_to_tmp(tmp_path, monkeypatch):
    monkeypatch.setenv("DMWP_STATUS_DIR", str(tmp_path / "status"))
