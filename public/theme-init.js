(function () {
  try {
    var p = window.location.pathname || "/";
    if (p !== "/" && p.endsWith("/")) p = p.slice(0, -1);
    if (p === "/" || p === "/login") {
      document.documentElement.setAttribute("data-theme", "light");
      return;
    }
    var t = window.localStorage.getItem("wise_theme");
    document.documentElement.setAttribute("data-theme", t === "dark" ? "dark" : "light");
  } catch (e) {
    // ignore storage errors
  }
})();
