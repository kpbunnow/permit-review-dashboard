// IPERF (7.33): answers that hold the plain-answer reader (scanSourceRows in
// src/js/50-xml-ingest.js) to DOMParser. Each must either be read to exactly
// the rows DOMParser gives, or be refused (null) so DOMParser reads it.
// tests/js/xml-scan.test.js checks the hand-written results in Node; the
// browser scenario in tools/smoke/sources.cjs compares every case, and every
// XML fixture, with the browser's own DOMParser. Synthetic values only.
"use strict";
const NS = "DashboardExample";
const wrap = (rows, rootAttrs) => '<?xml version="1.0" encoding="utf-8"?>\n<Report xmlns="' + NS + '" Name="' + NS +
  '" DashboardSource="database"' + (rootAttrs || "") + '><Rows><Details_Collection>\n' + rows + '\n</Details_Collection></Rows></Report>\n';
const row = attrs => '<Details RecordID="BLD-2099-00001" ' + attrs + ' />';

// [name, text, expect]: expect "rows" (read by the scanner, the same as
// DOMParser), "fallback" (the scanner refuses it; DOMParser reads it) or
// "invalid" (DOMParser refuses it, so the scanner must too).
const CASES = [
  ["plain rows", wrap(row('A="1" B="two"') + "\n" + row('A="3"')), "rows"],
  ["the five named references", wrap(row('A="&amp; &lt; &gt; &quot; &apos;"')), "rows"],
  ["decimal and hex references", wrap(row('A="&#65;&#x42;&#x1F600;&#10;&#9;&#13;"')), "rows"],
  ["a literal line break, CRLF and tab become one space each", wrap(row('A="one\ntwo\r\nthree\tfour\rfive"')), "rows"],
  ["single-quoted value holding a double quote", wrap(row("A='say \"hi\"'")), "rows"],
  ["a greater-than sign in a value", wrap(row('A="a > b"')), "rows"],
  ["spaces around the equals sign", wrap(row('A = "1"  B\t=\n"2"')), "rows"],
  ["an empty value", wrap(row('A=""')), "rows"],
  ["non-ASCII text in a value", wrap(row('A="Caf\u00e9 \u00a0 \u4e2d"')), "rows"],
  ["comments before, inside and after", wrap('<!-- a - b -->' + row('A="1"')).replace('?>\n', '?>\n<!-- head -->\n') + '<!-- tail -->', "rows"],
  ["a comment before the declaration", '<!-- head -->\n' + wrap(row('A="1"')), "invalid"],
  ["no declaration", wrap(row('A="1"')).replace(/^<\?xml[^>]*\?>\n/, ""), "rows"],
  ["declaration with standalone", wrap(row('A="1"')).replace('encoding="utf-8"?>', "encoding='utf-8' standalone='yes'?>"), "rows"],
  ["an empty answer", wrap(""), "rows"],
  ["a self-closing root", '<Report xmlns="' + NS + '" Name="' + NS + '"/>', "rows"],
  ["a Details element with children", wrap('<Details A="1"><Details A="2" /></Details>' + row('A="3"')), "rows"],
  ["CRLF between rows", wrap(row('A="1"') + "\r\n" + row('A="2"')).replace(/\n/g, "\r\n"), "rows"],
  ["text between rows", wrap(row('A="1"') + " stray text " + row('A="2"')), "fallback"],
  ["another namespace on a row", wrap('<Details xmlns="Other" A="1" />' + row('A="2"')), "fallback"],
  ["a prefixed attribute", wrap(row('x:A="1"'), ' xmlns:x="urn:example"'), "fallback"],
  ["a CDATA section", wrap('<Note><![CDATA[x]]></Note>' + row('A="1"')), "fallback"],
  ["a DOCTYPE", '<!DOCTYPE Report>' + wrap(row('A="1"')).replace(/^<\?xml[^>]*\?>\n/, ""), "fallback"],
  ["a non-ASCII attribute name", wrap(row('\u00c9tat="1"')), "fallback"],
  ["the root in another namespace", wrap(row('A="1"')).replace('xmlns="' + NS + '"', 'xmlns="Other"'), "fallback"],
  ["the root named by Name only", wrap(row('A="1"')).replace('xmlns="' + NS + '" ', ""), "fallback"],
  ["another root element", wrap(row('A="1"')).replace(/<Report /, "<Answer ").replace("</Report>", "</Answer>"), "fallback"],
  ["a processing instruction", wrap('<?note x?>' + row('A="1"')), "fallback"],
  ["an unknown named reference", wrap(row('A="&nbsp;"')), "invalid"],
  ["a bare ampersand", wrap(row('A="a & b"')), "invalid"],
  ["a reference to a forbidden character", wrap(row('A="&#0;"')), "invalid"],
  ["a reference past Unicode", wrap(row('A="&#x110000;"')), "invalid"],
  ["a less-than sign in a value", wrap(row('A="a < b"')), "invalid"],
  ["a control character in a value", wrap(row('A="a\u0001b"')), "invalid"],
  ["U+FFFE in a value", wrap(row('A="a\ufffeb"')), "invalid"],
  ["a repeated special attribute", wrap(row('__proto__="a" __proto__="b"')), "invalid"],
  ["a parser error element", wrap('<parsererror/>' + row('A="1"')), "invalid"],
  ["a repeated attribute", wrap(row('A="1" A="2"')), "invalid"],
  ["a no-break space between attributes", wrap(row('A="1"\u00a0B="2"')), "invalid"],
  ["a no-break space before the root", "\u00a0" + wrap(row('A="1"')).replace(/^<\?xml[^>]*\?>\n/, ""), "invalid"],
  ["white space before the declaration", " " + wrap(row('A="1"')), "invalid"],
  ["tags that do not nest", wrap('<Open>' + row('A="1"') + '</Other>'), "invalid"],
  ["a closing tag with an attribute", wrap(row('A="1"')).replace("</Rows>", '</Rows x="1">'), "invalid"],
  ["two roots", wrap(row('A="1"')) + '<Report xmlns="' + NS + '"/>', "invalid"],
  ["an unclosed root", wrap(row('A="1"')).replace("</Report>", ""), "invalid"],
  ["a double hyphen in a comment", wrap('<!-- a -- b -->' + row('A="1"')), "invalid"],
  ["a comment ending in three hyphens", wrap('<!-- a --->' + row('A="1"')), "invalid"],
  ["text after the root", wrap(row('A="1"')) + "trailing", "invalid"],
  ["an unquoted value", wrap('<Details A=1 />'), "invalid"],
];

module.exports = {NS, CASES};
