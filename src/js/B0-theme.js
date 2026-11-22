// ============================================================================
// THEME TOGGLE
// ============================================================================

function setupTheme(){
  var btn = document.getElementById("themeToggle");
  var icon = btn.querySelector(".theme-icon");
  function setTheme(t){
    document.documentElement.setAttribute("data-theme", t);
    var isLight = (t === "light");
    icon.textContent = isLight ? "\u2600\ufe0f" : "\ud83c\udf19";
    btn.setAttribute("aria-label", isLight ? "Switch to dark theme" : "Switch to light theme");
    try { localStorage.setItem("permit-dash-theme", t); } catch (e) {}
  }
  var saved = null;
  try { saved = localStorage.getItem("permit-dash-theme"); } catch (e) {}
  if (saved) setTheme(saved);
  else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) setTheme("dark");
  else setTheme("light");
  btn.addEventListener("click", function(){
    var cur = document.documentElement.getAttribute("data-theme") || "light";
    setTheme(cur === "light" ? "dark" : "light");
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
  // Column widths depend on text size: measure again.
  _fitCache = {};
  if (document.querySelector(".rec")) fitTrackColumns();
}
function setupDensity(){
  var saved = null;
  try { saved = localStorage.getItem(DENSITY_KEY); } catch (e) {}
  setDensity(saved || "comfortable", false);
  document.querySelectorAll('input[name=density]').forEach(function(el){
    el.addEventListener("change", function(){ if (el.checked) setDensity(el.value, true); });
  });
}
