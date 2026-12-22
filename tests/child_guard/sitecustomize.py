"""Loaded by every Python program a test starts (tests/no_city.py)."""
import importlib.util
import os

if os.environ.get("NO_CITY_LEAKS"):
    _path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "no_city.py")
    _spec = importlib.util.spec_from_file_location("no_city", _path)
    _module = importlib.util.module_from_spec(_spec)
    _spec.loader.exec_module(_module)
    _module.on()
