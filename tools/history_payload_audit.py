"""Synthetic server maximum-payload audit. No subprocess or network access."""
import base64
import json
import pathlib
import resource
import subprocess
import sys
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import serve_dashboard as sd  # noqa: E402


def main():
    limit = sd.HISTORY_PAYLOAD_BUDGET['max_bytes']
    rows = sd.HISTORY_PAYLOAD_BUDGET['max_rows']
    start = b'<Report><Details_Collection>'
    end = b'</Details_Collection></Report>'
    empty = b'<Details v=""/>'
    extra = limit - len(start) - len(end) - rows * len(empty)
    each, remainder = divmod(extra, rows)
    data = bytearray(start)
    for i in range(rows):
        data.extend(b'<Details v="' + b'x' * (each + (i < remainder)) + b'"/>')
    data.extend(end)
    assert len(data) == limit
    data = bytes(data)
    assert sd._report_rows(data, budget=sd.HISTORY_PAYLOAD_BUDGET)[0] == rows
    encoded = b'OK:' + base64.b64encode(data)
    del data
    answer = subprocess.CompletedProcess([], 0, encoded, b'')
    with mock.patch.object(sd.subprocess, 'run', return_value=answer):
        decoded = sd._run_sql_report('history')
    assert len(decoded) == limit
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    peak_bytes = peak if sys.platform == 'darwin' else peak * 1024
    assert peak_bytes < 256 * 1024 * 1024, 'Python audit exceeds 256 MiB peak budget'
    print(json.dumps({'rows': rows, 'bytes': limit, 'pythonPeakMiB': round(peak_bytes / 1048576),
                      'budgetMiB': 256, 'synthetic': True}))


if __name__ == '__main__':
    main()
