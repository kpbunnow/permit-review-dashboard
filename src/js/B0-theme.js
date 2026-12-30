// ============================================================================
// THEME TOGGLE
// ============================================================================

function setupTheme(){
  var btn = document.getElementById("themeToggle");
  var icon = btn.querySelector(".theme-icon");
  function setTheme(t){
    document.documentElement.setAttribute("data-theme", t);
    var isLight = (t === "light");
    icon.innerHTML = isLight
      ? '<svg class="hdr-icon" viewBox="0 0 20 20" focusable="false"><circle cx="10" cy="10" r="3.5"/><path d="M10 1v2m0 14v2M1 10h2m14 0h2M3.6 3.6 5 5m10 10 1.4 1.4M3.6 16.4 5 15M15 5l1.4-1.4"/></svg>'
      : '<svg class="hdr-icon" viewBox="0 0 20 20" focusable="false"><path d="M16.6 12.4A7 7 0 0 1 7.6 3.4a7 7 0 1 0 9 9z"/></svg>';
    btn.setAttribute("aria-label", isLight ? "Switch to dark theme" : "Switch to light theme");
    try { localStorage.setItem("permit-dash-theme", t); } catch (e) {}
  }
  var saved = null;
  try { saved = localStorage.getItem("permit-dash-theme"); } catch (e) {}
  if (saved === "light" || saved === "dark") setTheme(saved);   // ignore anything else stored
  else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) setTheme("dark");
  else setTheme("light");
  btn.addEventListener("click", function(){
    var cur = document.documentElement.getAttribute("data-theme") || "light";
    setTheme(cur === "light" ? "dark" : "light");
  });
}

// Display settings (6.21): density and theme sit behind one header button.
// Escape or a click elsewhere closes the menu; Escape returns focus to it.
function setupDisplayMenu(){
  var btn = document.getElementById("moreMenuBtn"), menu = document.getElementById("moreMenu");
  if (!btn || !menu) return;
  function show(open){
    menu.classList.toggle("hidden", !open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  btn.addEventListener("click", function(){ show(menu.classList.contains("hidden")); });
  document.addEventListener("click", function(ev){
    // Theme changes replace the clicked SVG before this listener runs.
    // The event path retains its original ancestors; contains(target) alone
    // would mistake that detached icon for an outside click and lose focus.
    var path = ev.composedPath ? ev.composedPath() : [];
    var inside = path.indexOf(menu) >= 0 || path.indexOf(btn) >= 0 || menu.contains(ev.target) || btn.contains(ev.target);
    if (!menu.classList.contains("hidden") && !inside) show(false);
  });
  menu.addEventListener("click", function(ev){
    if (ev.target.closest("#problemBtn, #manualBtn")) { show(false); btn.focus(); }
  });
  // Tabbing on closes it too: open, it covers Refresh Data.
  btn.parentNode.addEventListener("focusout", function(ev){
    if (ev.relatedTarget && !this.contains(ev.relatedTarget)) show(false);
  });
  btn.parentNode.addEventListener("keydown", function(ev){
    if (ev.key === "Escape" && !menu.classList.contains("hidden")) {
      ev.preventDefault(); ev.stopPropagation(); show(false); btn.focus();
    }
  });
}

// Display density: Compact shows more permits; Comfortable has larger text
// and more room. CSS reads data-density on the root element. Saved in this
// browser only; a stored value that is not one of the two is ignored.
var DENSITIES = ["compact", "comfortable"];
var DENSITY_KEY = "permit-dash-density";
function setDensity(d, remember){
  if (DENSITIES.indexOf(d) < 0) d = "comfortable";
  document.documentElement.setAttribute("data-density", d);
  document.querySelectorAll('input[name=density]').forEach(function(el){ el.checked = el.value === d; });
  if (remember) { try { localStorage.setItem(DENSITY_KEY, d); } catch (e) {} }
}
function setupDensity(){
  var saved = null;
  try { saved = localStorage.getItem(DENSITY_KEY); } catch (e) {}
  setDensity(saved || "comfortable", false);
  document.querySelectorAll('input[name=density]').forEach(function(el){
    el.addEventListener("change", function(){ if (el.checked) setDensity(el.value, true); });
  });
}
