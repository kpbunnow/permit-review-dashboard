// Starts a test browser that cannot reach anything but this computer
// (TRIAL-70-G). Development-only; every tool that starts a browser uses it.
//
// Playwright's route handlers stop a page's requests, but Chromium connects to
// the address it is about to open before they see it (a preconnect): a test
// that clicked a real permit link twice tried to connect to the city's Accela.
// Only a connection, without the address asked for, but no test may do that.
// It is stopped here, below the page: everything except loopback goes to a
// proxy on this computer that refuses it and writes down the host. The host's
// name is never looked up.
"use strict";
const http = require("node:http");

// Names that can never be a real site (RFC 2606): the synthetic pages of tests.
const isReserved = host => /(^|\.)(invalid|test|example|localhost)$|(^|\.)example\.(com|net|org)$/.test(host);
// What Chromium and Edge ask for by themselves (updates, sign-in state). It is
// refused like the rest, and is no fault of the page under test.
const isBrowsersOwn = host => /(^|\.)(google|googleapis|gstatic|gvt1|gvt2|microsoft|msedge|bing|msn|live|windows|skype|azureedge|office)\.(com|net)$/.test(host);

async function startRefusingProxy(){
  const refused = [];
  const note = host => refused.push(String(host).toLowerCase().replace(/:\d+$/, ""));
  const server = http.createServer((req, res) => {          // http://
    let host = req.headers.host || "unknown";
    try { host = new URL(req.url).host; } catch (e) { /* not an absolute address */ }
    note(host); res.writeHead(403, {Connection: "close"}); res.end("Outside addresses are refused in tests.");
  });
  server.on("connect", (req, socket) => {                   // https:// and wss://
    note(req.url); socket.on("error", () => {});
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  return {refused, port: server.address().port,
    stop: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); })};
}

// chromium: Playwright's. options: chromium.launch's own (headless, channel,
// args...). The browser has refusedHosts(), which returns the hosts asked for
// since it was last called. A real site among those still unread when the
// browser closes is printed and makes the program end with an error.
async function launchOffline(chromium, options){
  const proxy = await startRefusingProxy(), opts = Object.assign({headless: true}, options);
  // A Chromium that is already installed (README), unless a tool asks for Edge.
  if (!opts.channel && process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) opts.executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  opts.args = (opts.args || []).concat([
    "--proxy-server=http://127.0.0.1:" + proxy.port,        // wins over the computer's own proxy settings
    "--proxy-bypass-list=127.0.0.1;localhost;[::1]",
    "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE [::1]",
    "--disable-quic", "--webrtc-ip-handling-policy=disable_non_proxied_udp"]);
  let browser;
  try { browser = await chromium.launch(opts); } catch (e) { await proxy.stop(); throw e; }
  browser.refusedHosts = () => proxy.refused.splice(0);
  const close = browser.close.bind(browser);
  browser.close = async (...args) => {
    try { await close(...args); } finally { await proxy.stop(); }
    const left = browser.refusedHosts().filter(host => !isReserved(host) && !isBrowsersOwn(host));
    if (left.length) {
      console.error("REFUSED: a page tried to reach " + Array.from(new Set(left)).join(", ") + ". Tests may only use this computer.");
      process.exitCode = 1;
    }
  };
  return browser;
}

module.exports = {launchOffline, startRefusingProxy, isReserved, isBrowsersOwn};
