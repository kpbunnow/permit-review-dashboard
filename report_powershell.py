"""PowerShell the Permit Review Dashboard server runs: fixed text, kept out of the code.

Split out of report_scripts.py in 6.54 and shipped beside it in every release
(tools/make_release.py VERSION_FILES); report_scripts.py re-exports all four.

  PS_FETCH_SCRIPT    fetches a report as the signed-in user
  PS_SQL_SCRIPT      runs a report's query and writes report XML
  PS_DB_PROBE_SCRIPT runs the DB_PROBES queries, prints name=number lines
  PS_SQL_WORKER_SCRIPT  runs PS_SQL_SCRIPT once per request it reads, in one
                     long-running PowerShell (6.56)

Nothing here is read from a file at run time, and nothing is imported. The
PowerShell must stay ASCII-only Windows PowerShell 5.1 syntax
(tests/test_report_scripts.py, tests/test_land_use_database.py and
tests/test_server.py check).
"""


# PowerShell does the actual HTTP request. It authenticates as the account this
# process runs under, then writes either "OK:<base64-bytes>" or
# "ERR:<code>:<message>" to stdout. Base64 avoids binary-vs-text corruption.
# On an HTTP error it ALSO sends the error page the report server returned,
# after a line "BODY64:<base64>": SSRS puts the real reason there
# ("An error has occurred during report processing. (rsProcessingAborted)"),
# while the .NET message only says "(500) Internal Server Error". In November
# 2026 that difference cost a round of manual testing in a browser. Reading
# the page is wrapped in its own try, so a problem there can never hide the
# error itself; the success path is untouched.
PS_FETCH_SCRIPT = r"""
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
# Windows PowerShell 5.1 still defaults to TLS 1.0/1.1, which modern
# HTTPS servers refuse. Force TLS 1.2 (and 1.3 where available) or the
# request fails with a vague "underlying connection was closed" error.
try {
    [Net.ServicePointManager]::SecurityProtocol =
        [Net.SecurityProtocolType]::Tls12 -bor [Net.ServicePointManager]::SecurityProtocol
} catch {}
try {
    $timeout = [int]$env:SSRS_TIMEOUT_SEC
    $resp = Invoke-WebRequest -Uri $env:SSRS_URL `
        -UseDefaultCredentials `
        -UseBasicParsing `
        -TimeoutSec $timeout `
        -ErrorAction Stop
    $bytes = $resp.Content
    if ($bytes -is [string]) {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($bytes)
    }
    [Console]::Out.Write("OK:")
    [Console]::Out.Write([Convert]::ToBase64String($bytes))
} catch [System.Net.WebException] {
    $code = 0
    $msg = $_.Exception.Message
    $errResp = $_.Exception.Response
    # Windows PowerShell 5.1 reads the error page itself before throwing: the
    # text is in the error record's ErrorDetails.Message and the response
    # stream is already at its end (found by the Windows CI test, which saw
    # an empty page). So take ErrorDetails first, and only then the stream,
    # rewound when it can be.
    $errText = $null
    try { if ($_.ErrorDetails -ne $null) { $errText = $_.ErrorDetails.Message } } catch {}
    $detail = ""
    if ($errResp -ne $null) {
        try { $code = [int]$errResp.StatusCode } catch {}
    }
    if ($errText) {
        try {
            if ($errText.Length -gt 65536) { $errText = $errText.Substring(0, 65536) }
            $detail = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($errText))
        } catch {}
    } elseif ($errResp -ne $null) {
        try {
            $stream = $errResp.GetResponseStream()
            if ($stream.CanSeek) { $stream.Position = 0 }
            $buf = New-Object byte[] 65536
            $total = 0
            while ($total -lt $buf.Length) {
                $n = $stream.Read($buf, $total, $buf.Length - $total)
                if ($n -le 0) { break }
                $total += $n
            }
            if ($total -gt 0) { $detail = [Convert]::ToBase64String($buf, 0, $total) }
        } catch {}
    }
    [Console]::Out.Write("ERR:" + $code + ":" + $msg)
    if ($detail) { [Console]::Out.Write("`nBODY64:" + $detail) }
} catch {
    [Console]::Out.Write("ERR:0:" + $_.Exception.Message)
}
"""


# Runs one _SQL_REPORTS query (serve_dashboard.py: LAND_USE_SQL, ISSUED_SQL
# and the rest) with the user's Windows sign-in through .NET's SqlClient, which every Windows PowerShell 5.1
# has (nothing to install), and writes the rows as that report's own XML
# export would look - same namespace (REPORT_XML_NS), report name, table
# element (REPORT_XML_TABLIX) and attribute names (REPORT_XML_PREFIX + column:
# "Det_RecordId" for Land Use, plain "RECORD_ID" for the active workflow) - so
# the page reads it exactly like the published report. The root also carries
# DashboardSource="database" so the page can say where the data came from,
# and DashboardColumns: every column the query returned, space-separated
# (7.30). With NULLs left out, a column that is NULL on every row would
# otherwise look missing, and the server's answer check refused the whole
# list for it (CO2 review); the check now reads this list when it is there.
# SSRS leaves a NULL value's attribute out entirely; REPORT_XML_OMIT_NULL=1
# does the same (the active workflow report), otherwise NULL is written as "".
# Values go through XmlWriter (escaped); control characters XML cannot hold
# become spaces. ASCII only, PowerShell 5.1 syntax. REPORT_SQL_SELFTEST reads
# a small built-in table instead of the database, so the Windows CI runner
# can check the XML writing without a SQL Server.
PS_SQL_SCRIPT = r"""
$ErrorActionPreference = "Stop"
$conn = $null
$cmd = $null
$reader = $null
$w = $null
$ms = $null
$limited = $false
# 6.89: REPORT_SQL_PROFILE=1 (the developer kit only; the server never sets
# it for staff) adds what tools/sql_dev.py audit reports: each column's SQL
# type and the sign-in, query and row-reading times, as separate numbers.
$profiling = ($env:REPORT_SQL_PROFILE -eq "1")
$clock = [System.Diagnostics.Stopwatch]::StartNew()
$openMs = 0
$execMs = 0
# Roadmap Q2 (6.00): request values arrive as typed parameters, never as SQL
# text. serve_dashboard.py has already checked and normalized each one; this
# binds it with an explicit type and length and refuses anything else.
function Add-DashboardParams($command, $b64) {
    $json = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($b64))
    $inv = [System.Globalization.CultureInfo]::InvariantCulture
    # Assigned first: Windows PowerShell 5.1 writes a JSON array as ONE object,
    # so wrapping the call in an array subexpression gives one item: the array.
    $list = ConvertFrom-Json $json
    foreach ($p in $list) {
        $name = [string]$p.n
        if (-not ($name -cmatch '^@p_[a-z][a-z0-9_]{0,30}$')) { throw "DASHBOARD_PARAMETER" }
        $t = [string]$p.t
        if ($t -ceq "NVarChar") {
            $size = [int]$p.s
            if ($size -lt 1 -or $size -gt 4000) { throw "DASHBOARD_PARAMETER" }
            $q = New-Object System.Data.SqlClient.SqlParameter($name, [System.Data.SqlDbType]::NVarChar, $size)
            if ($null -ne $p.v) {
                if (([string]$p.v).Length -gt $size) { throw "DASHBOARD_PARAMETER" }
                $q.Value = [string]$p.v
            }
        } elseif ($t -ceq "Date") {
            $q = New-Object System.Data.SqlClient.SqlParameter($name, [System.Data.SqlDbType]::Date)
            if ($null -ne $p.v) { $q.Value = [datetime]::ParseExact([string]$p.v, "yyyy-MM-dd", $inv) }
        } elseif ($t -ceq "Int") {
            $q = New-Object System.Data.SqlClient.SqlParameter($name, [System.Data.SqlDbType]::Int)
            if ($null -ne $p.v) { $q.Value = [int]::Parse([string]$p.v, [System.Globalization.NumberStyles]::AllowLeadingSign, $inv) }
        } else { throw "DASHBOARD_PARAMETER" }
        if ($null -eq $p.v) { $q.Value = [System.DBNull]::Value }
        [void]$command.Parameters.Add($q)
    }
}
# The row writer (6.44): the loop below, compiled. Same output, same budget
# refusals (DASHBOARD_PAYLOAD_LIMIT). C# 5 syntax for .NET Framework's csc.
$DashboardXmlSource = @'
using System;
using System.Data;
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Xml;
public static class DashboardXmlRows {
    static readonly Regex Bad = new Regex("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]");
    public static int Write(IDataReader reader, XmlWriter w, Stream ms, string ns, string prefix,
                            bool omitNull, int maxRows, long maxBytes, int maxChars) {
        int count = reader.FieldCount;
        string[] names = new string[count];
        bool[] isText = new bool[count];
        for (int i = 0; i < count; i++) {
            names[i] = prefix + reader.GetName(i);
            isText[i] = reader.GetFieldType(i) == typeof(string);
        }
        bool sqlReader = reader is System.Data.SqlClient.SqlDataReader;
        CultureInfo inv = CultureInfo.InvariantCulture;
        int rows = 0;
        while (reader.Read()) {
            rows++;
            if (maxRows > 0 && rows > maxRows) throw new InvalidOperationException("DASHBOARD_PAYLOAD_LIMIT");
            w.WriteStartElement("Details", ns);
            for (int i = 0; i < count; i++) {
                string v = "";
                if (reader.IsDBNull(i)) {
                    if (omitNull) continue;
                } else {
                    if (maxChars > 0 && isText[i]) {
                        long chars = sqlReader ? reader.GetChars(i, 0, null, 0, 0) : reader.GetString(i).Length;
                        if (chars > maxChars) throw new InvalidOperationException("DASHBOARD_PAYLOAD_LIMIT");
                    }
                    object o = reader.GetValue(i);
                    // Inspection history must retain SQL order within a second.
                    if (o is DateTime && names[i] == "InspectionDate")
                        v = ((DateTime)o).ToString("yyyy-MM-ddTHH:mm:ss.FFFFFFF", inv);
                    else if (o is DateTime) v = ((DateTime)o).ToString("yyyy-MM-ddTHH:mm:ss", inv);
                    else v = Bad.Replace(Convert.ToString(o, inv), " ");
                }
                w.WriteAttributeString(names[i], v);
            }
            w.WriteEndElement();
            if (maxBytes > 0 && (rows % 256) == 0) {
                w.Flush();
                if (ms.Length > maxBytes) throw new InvalidOperationException("DASHBOARD_PAYLOAD_LIMIT");
            }
        }
        return rows;
    }
}
'@
try {
    $sql = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:REPORT_SQL_B64))
    if ($env:REPORT_SQL_SELFTEST -eq "1" -and $env:REPORT_SQL_PARAMS_B64) {
        # Self-test of the binding (Windows CI): bind onto a command that is
        # never connected, and answer with what was bound.
        $cmd = New-Object System.Data.SqlClient.SqlCommand
        $cmd.CommandText = $sql
        Add-DashboardParams $cmd $env:REPORT_SQL_PARAMS_B64
        $table = New-Object System.Data.DataTable
        foreach ($c in @("Name", "SqlDbType", "Size", "IsNull", "Value", "Text")) { [void]$table.Columns.Add($c, [string]) }
        foreach ($q in $cmd.Parameters) {
            $isNull = ($q.Value -is [System.DBNull])
            $val = ""
            if (-not $isNull) {
                if ($q.Value -is [datetime]) { $val = $q.Value.ToString("yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture) }
                else { $val = [string]$q.Value }
            }
            [void]$table.Rows.Add($q.ParameterName, [string]$q.SqlDbType, [string]$q.Size, [string]$isNull, $val, [string]($cmd.CommandText -ceq $sql))
        }
        $reader = $table.CreateDataReader()
    } elseif ($env:REPORT_SQL_SELFTEST -eq "1") {
        $table = New-Object System.Data.DataTable
        [void]$table.Columns.Add("RecordId", [string])
        [void]$table.Columns.Add("RecordOpenDate", [datetime])
        [void]$table.Columns.Add("Comments", [string])
        [void]$table.Rows.Add("LNDUSE-2026-1", (Get-Date -Year 2026 -Month 11 -Day 2 -Hour 0 -Minute 0 -Second 0), ("A & B <c> " + [char]7 + "d"))
        [void]$table.Rows.Add("LNDUSE-2026-2", [System.DBNull]::Value, [System.DBNull]::Value)
        $reader = $table.CreateDataReader()
    } else {
        $conn = New-Object System.Data.SqlClient.SqlConnection $env:REPORT_SQL_CONNECTION
        $conn.Open()
        $openMs = $clock.ElapsedMilliseconds
        $cmd = $conn.CreateCommand()
        $cmd.CommandText = $sql
        $cmd.CommandTimeout = [int]$env:REPORT_SQL_TIMEOUT_SEC
        if ($env:REPORT_SQL_PARAMS_B64) { Add-DashboardParams $cmd $env:REPORT_SQL_PARAMS_B64 }
        $reader = $cmd.ExecuteReader()
        $execMs = $clock.ElapsedMilliseconds - $openMs
    }
    $ns = $env:REPORT_XML_NS
    $prefix = [string]$env:REPORT_XML_PREFIX
    $omitNull = ($env:REPORT_XML_OMIT_NULL -eq "1")
    $settings = New-Object System.Xml.XmlWriterSettings
    $settings.Encoding = New-Object System.Text.UTF8Encoding($false)
    $ms = New-Object System.IO.MemoryStream
    $w = [System.Xml.XmlWriter]::Create($ms, $settings)
    $w.WriteStartElement("Report", $ns)
    $w.WriteAttributeString("Name", $env:REPORT_XML_NAME)
    $w.WriteAttributeString("DashboardSource", "database")
    $w.WriteAttributeString("DashboardColumns", ((@(for ($i = 0; $i -lt $reader.FieldCount; $i++) { $prefix + $reader.GetName($i) })) -join " "))
    if ($profiling) {
        $types = @(for ($i = 0; $i -lt $reader.FieldCount; $i++) { $reader.GetName($i) + ":" + $reader.GetDataTypeName($i) })
        $w.WriteAttributeString("DashboardProfileColumns", ($types -join "|"))
        $w.WriteAttributeString("DashboardProfileOpenMs", [string]$openMs)
        $w.WriteAttributeString("DashboardProfileExecMs", [string]$execMs)
    }
    $w.WriteStartElement($env:REPORT_XML_TABLIX, $ns)
    $w.WriteStartElement("Details_Collection", $ns)
    $bad = New-Object System.Text.RegularExpressions.Regex "[\x00-\x08\x0B\x0C\x0E-\x1F]"
    $inv = [System.Globalization.CultureInfo]::InvariantCulture
    $maxRows = [int]$env:REPORT_MAX_ROWS
    $maxBytes = [long]$env:REPORT_MAX_BYTES
    $maxChars = [int]$env:REPORT_MAX_VALUE_CHARS
    $rows = 0
    $readStart = $clock.ElapsedMilliseconds
    # 6.44: the rows are written by DashboardXmlRows (C#, compiled below) when
    # this computer allows it. The interpreted loop cost about 0.1 ms per
    # value: 36,821 issued permits of 15 columns took most of 82 seconds just
    # to write (city PC, December 10, 2026), and the list timed out in the
    # app. Where compiling is not allowed (or REPORT_XML_WRITER=script, so the
    # Windows tests run both), the same rules run in the loop below.
    $fast = $false
    if ($env:REPORT_XML_WRITER -ne "script") {
        try {
            if (-not ("DashboardXmlRows" -as [type])) {
                Add-Type -TypeDefinition $DashboardXmlSource -ReferencedAssemblies System.Data, System.Xml
            }
            $fast = $true
        } catch { $fast = $false }
    }
    if ($fast) {
        $rows = [DashboardXmlRows]::Write($reader, $w, $ms, $ns, $prefix, $omitNull, $maxRows, $maxBytes, $maxChars)
    } else {
        $count = $reader.FieldCount
        $names = @(for ($i = 0; $i -lt $count; $i++) { $prefix + $reader.GetName($i) })
        $isText = @(for ($i = 0; $i -lt $count; $i++) { $reader.GetFieldType($i) -eq [string] })
        while ($reader.Read()) {
            $rows++
            if ($maxRows -gt 0 -and $rows -gt $maxRows) { throw "DASHBOARD_PAYLOAD_LIMIT" }
            $w.WriteStartElement("Details", $ns)
            for ($i = 0; $i -lt $count; $i++) {
                $v = ""
                if ($reader.IsDBNull($i)) {
                    if ($omitNull) { continue }
                } else {
                    # GetChars(null) reads length without materializing a huge
                    # SQL string. The normal history columns are much smaller.
                    if ($maxChars -gt 0 -and $isText[$i]) {
                        if ($env:REPORT_SQL_SELFTEST -eq "1") {
                            # DataTableReader.GetChars expects char[], unlike
                            # SqlDataReader's SQL string support. Self-test data
                            # is already a small fixed in-memory table.
                            $chars = $reader.GetString($i).Length
                        } else {
                            $chars = $reader.GetChars($i, 0, $null, 0, 0)
                        }
                        if ($chars -gt $maxChars) { throw "DASHBOARD_PAYLOAD_LIMIT" }
                    }
                    $o = $reader.GetValue($i)
                    if ($o -is [datetime] -and $names[$i] -ceq "InspectionDate") {
                        $v = $o.ToString("yyyy-MM-ddTHH:mm:ss.FFFFFFF", $inv)
                    }
                    elseif ($o -is [datetime]) { $v = $o.ToString("yyyy-MM-ddTHH:mm:ss", $inv) }
                    else { $v = $bad.Replace([System.Convert]::ToString($o, $inv), " ") }
                }
                $w.WriteAttributeString($names[$i], $v)
            }
            $w.WriteEndElement()
            # The byte budget is checked every 256 rows and again at the end
            # (flushing after every row was itself slow); over it, nothing is sent.
            if ($maxBytes -gt 0 -and ($rows % 256) -eq 0) {
                $w.Flush()
                if ($ms.Length -gt $maxBytes) { throw "DASHBOARD_PAYLOAD_LIMIT" }
            }
        }
    }
    $reader.Close()
    $readMs = $clock.ElapsedMilliseconds - $readStart
    $w.WriteEndElement()
    $w.WriteEndElement()
    $w.WriteEndElement()
    # After the root, where no reader of the answer looks: a comment.
    if ($profiling) { $w.WriteComment("DashboardProfile read_ms=" + [string]$readMs + " rows=" + [string]$rows) }
    $w.Flush()
    if ($maxBytes -gt 0 -and $ms.Length -gt $maxBytes) { throw "DASHBOARD_PAYLOAD_LIMIT" }
    # Separate writes avoid another full UTF-16 base64 concatenation copy.
    [Console]::Out.Write("OK:")
    [Console]::Out.Write([System.Convert]::ToBase64String($ms.ToArray()))
} catch {
    $e = $_.Exception
    while ($e -and -not ($e -is [System.Data.SqlClient.SqlException]) -and $e.InnerException) { $e = $e.InnerException }
    $code = 0
    $diag = ""
    if ($e -is [System.Data.SqlClient.SqlException]) {
        $n = $e.Number
        # Roadmap DEV2 (6.28): the error number and batch line are numbers,
        # never names or data, so a failed run says where it failed.
        $diag = "SQL#" + [string]$n + "@" + [string]$e.LineNumber + ":"
        if ($n -eq 18456 -or $n -eq 18452 -or $n -eq 229 -or $n -eq 230 -or $n -eq 4060 -or $n -eq 916 -or $n -eq 7416 -or $n -eq 15274) { $code = 403 }
        elseif ($n -eq -2) { $code = 504 }
        elseif ($n -eq 53 -or $n -eq -1 -or $n -eq 2 -or $n -eq 10054 -or $n -eq 10060 -or $n -eq 10061 -or $n -eq 11001) { $code = 0 }
        else { $code = 500 }
    }
    $msg = ($e.Message -replace "[\r\n]+", " ")
    if ($msg -like "*DASHBOARD_PARAMETER*" -or ($_.Exception.Message -like "*DASHBOARD_PARAMETER*")) {
        $code = 500
        $diag = ""
        $msg = "A request parameter could not be bound with its declared type; the query was not run."
    }
    if ($msg -like "*DASHBOARD_PAYLOAD_LIMIT*") {
        $limited = $true
        $code = 413
        $diag = ""
        $msg = "Report exceeded the configured safe row, byte or value limit; no partial answer was returned."
    }
    [Console]::Out.Write("ERR:" + $code + ":" + $diag + $msg)
} finally {
    if ($limited -and $cmd) { try { $cmd.Cancel() } catch {} }
    if ($reader) { try { $reader.Close() } catch {} }
    if ($w) { try { $w.Dispose() } catch {} }
    if ($ms) { try { $ms.Dispose() } catch {} }
    if ($conn) { $conn.Close() }
}
"""


# Runs each DB_PROBES query (DB_PROBE_<n>_NAME / DB_PROBE_<n>_SQL_B64) on one
# Windows-sign-in connection and prints one line per probe: "name=<number>",
# or "name=!<code>" when it failed (403 access refused, 404 linked server or
# object missing, 504 timeout, 0 server not reached, 500 anything else). The
# error text itself is never printed: support output must not carry server
# names or messages. A failed connection marks every probe with its code.
# DB_PROBE_SELFTEST answers fixed numbers without connecting, for Windows CI.
PS_DB_PROBE_SCRIPT = r"""
$ErrorActionPreference = "Stop"
function Get-ProbeCode($err) {
    $e = $err
    while ($e -and -not ($e -is [System.Data.SqlClient.SqlException]) -and $e.InnerException) { $e = $e.InnerException }
    if (-not ($e -is [System.Data.SqlClient.SqlException])) { return 500 }
    $n = $e.Number
    if ($n -eq 18456 -or $n -eq 18452 -or $n -eq 229 -or $n -eq 230 -or $n -eq 4060 -or $n -eq 916 -or $n -eq 7416 -or $n -eq 15274) { return 403 }
    if ($n -eq 7202 -or $n -eq 208 -or $n -eq 7314) { return 404 }
    if ($n -eq -2) { return 504 }
    if ($n -eq 53 -or $n -eq -1 -or $n -eq 2 -or $n -eq 10054 -or $n -eq 10060 -or $n -eq 10061 -or $n -eq 11001) { return 0 }
    return 500
}
$count = [int]$env:DB_PROBE_COUNT
$conn = $null
try {
    if ($env:DB_PROBE_SELFTEST -ne "1") {
        $conn = New-Object System.Data.SqlClient.SqlConnection $env:DB_PROBE_CONNECTION
        $conn.Open()
    }
    for ($i = 1; $i -le $count; $i++) {
        $name = [Environment]::GetEnvironmentVariable("DB_PROBE_" + $i + "_NAME")
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        try {
            if ($env:DB_PROBE_SELFTEST -eq "1") {
                $value = $i * 10
            } else {
                $sql = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String([Environment]::GetEnvironmentVariable("DB_PROBE_" + $i + "_SQL_B64")))
                # A timeout can close the connection. Without this every later
                # probe failed in 0 ms and was never asked (7.81, a city PC).
                if ($conn.State -ne [System.Data.ConnectionState]::Open) { $conn.Close(); $conn.Open() }
                $cmd = $conn.CreateCommand()
                $cmd.CommandText = $sql
                $cmd.CommandTimeout = [int]$env:DB_PROBE_TIMEOUT_SEC
                $value = $cmd.ExecuteScalar()
            }
            if ($value -eq $null -or $value -is [System.DBNull]) { [Console]::Out.Write($name + "=!500@" + $sw.ElapsedMilliseconds + "`n") }
            else { [Console]::Out.Write($name + "=" + [System.Convert]::ToInt64($value) + "@" + $sw.ElapsedMilliseconds + "`n") }
        } catch {
            [Console]::Out.Write($name + "=!" + (Get-ProbeCode $_.Exception) + "@" + $sw.ElapsedMilliseconds + "`n")
        }
    }
} catch {
    $code = Get-ProbeCode $_.Exception
    for ($i = 1; $i -le $count; $i++) {
        [Console]::Out.Write([Environment]::GetEnvironmentVariable("DB_PROBE_" + $i + "_NAME") + "=!" + $code + "`n")
    }
} finally {
    if ($conn) { $conn.Close() }
}
"""


# One PowerShell that stays running and answers query after query (6.56).
# Starting powershell.exe and compiling the C# row writer (Add-Type) cost
# every database request seconds of CPU; here they happen once, and the row
# writer stays loaded for every later query. Each request is one line on
# standard input: "<marker> <base64 of a JSON object of REPORT_* settings>".
# The REPORT_* environment is cleared and set from it, PS_SQL_SCRIPT runs
# unchanged (its OK:/ERR: answer goes to standard output as before), and a
# line holding the marker alone ends the answer. "QUIT" or the end of input
# (the server stopped) ends the process. serve_dashboard.py picks a new
# random marker for every request.
PS_SQL_WORKER_SCRIPT = r"""
$ErrorActionPreference = "Stop"
$dashboardIn = [Console]::In
while ($true) {
    $dashboardLine = $dashboardIn.ReadLine()
    if ($dashboardLine -eq $null -or $dashboardLine -eq "QUIT") { break }
    $dashboardParts = $dashboardLine.Split(" ")
    $dashboardMarker = $dashboardParts[0]
    try {
        $dashboardJson = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($dashboardParts[1]))
        $dashboardVars = ConvertFrom-Json $dashboardJson
        foreach ($dashboardName in @(Get-ChildItem env: | Where-Object { $_.Name -like "REPORT_*" } | ForEach-Object { $_.Name })) {
            Remove-Item -Path ("env:" + $dashboardName)
        }
        foreach ($dashboardVar in $dashboardVars.PSObject.Properties) {
            Set-Item -Path ("env:" + $dashboardVar.Name) -Value ([string]$dashboardVar.Value)
        }
        & {
""" + PS_SQL_SCRIPT + r"""
        }
    } catch {
        [Console]::Out.Write("ERR:0:" + ($_.Exception.Message -replace "[\r\n]+", " "))
    }
    [Console]::Out.Write("`n" + $dashboardMarker + "`n")
    [Console]::Out.Flush()
}
"""
