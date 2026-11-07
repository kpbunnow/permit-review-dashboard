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

