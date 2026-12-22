"""Lets one file run as `python -m unittest tests.test_x`: the tests import
their helpers by plain name (no_city, synthetic_sql_views)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
