// Light/dark theme toggle, shared by every page.
// Light is the default. The visitor's choice is remembered in the browser (localStorage).
(function () {
  var KEY = "theme";
  var root = document.documentElement;

  function readSaved() {
    try {
      return localStorage.getItem(KEY);
    } catch (e) {
      return null; // storage blocked: just use the default
    }
  }

  function save(theme) {
    try {
      localStorage.setItem(KEY, theme);
    } catch (e) {
      // storage blocked: the choice simply won't be remembered
    }
  }

  function apply(theme) {
    if (theme === "dark") {
      root.setAttribute("data-theme", "dark");
    } else {
      root.removeAttribute("data-theme");
    }
  }

  // Apply right away (this script is loaded in <head>) so the page doesn't flash the wrong theme.
  apply(readSaved() === "dark" ? "dark" : "light");

  document.addEventListener("DOMContentLoaded", function () {
    var button = document.getElementById("theme-toggle");
    if (!button) return;

    function refreshLabel() {
      var isDark = root.getAttribute("data-theme") === "dark";
      button.textContent = isDark ? "Switch to light theme" : "Switch to dark theme";
    }

    button.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      apply(next);
      save(next);
      refreshLabel();
    });

    refreshLabel();
  });
})();
