/* Shared site header. The navigation and its behavior are defined here once. */
(function () {
  // Navigation ownership is resolved once from this ordered definition.
  // Direct destinations take precedence over duplicate dropdown shortcuts.
  var navigation = [
    { label: "Home", icon: "home", href: "/index.html" },
    { label: "Start Here", icon: "start", href: "/start-here.html" },
    { label: "Data Recovery", icon: "recovery", href: "/export-now.html",
      aliases: ["/help-me-export.html", "/install.html"], prefixes: ["/docs/recovery/"] },
    { label: "Guides", icon: "guides", panelClass: "nav-menu-panel-guides", children: [
      { label: "Documentation Home", icon: "documentation", href: "/docs.html", prefixes: ["/docs/"] },
      { label: "Safety", icon: "safety", href: "/safety.html" },
      { label: "Help Build", icon: "help-build", href: "/developer-workflow.html" },
      { label: "Shutdown Info", icon: "shutdown", href: "/simply-plural-shutdown.html" }
    ] },
    { label: "Projects", icon: "projects", children: [
      { label: "What PluralBridge Is Building", href: "/browser-app.html" },
      { label: "Data Recovery Project", href: "/export-now.html" },
      { label: "Synthetic Data Generator", href: "/synthetic-data-generator.html" }
    ] },
    { label: "Community", icon: "community", children: [
      { label: "Blog", href: "https://blog.thepluralbridge.org/" },
      { label: "Discussions", href: "https://github.com/needsofmany/PluralBridge/discussions" },
      { label: "Pluralpedia", href: "https://pluralpedia.org/w/PluralBridge" },
      { label: "Mastodon", href: "https://mastodon.social/@needsofthemany" },
      { label: "GitHub", href: "https://github.com/needsofmany/PluralBridge", className: "github-link" }
    ] },
    { label: "About", icon: "about", children: [
      { label: "About PluralBridge", href: "/about.html" },
      { label: "Contact Us", href: "/contact.html" }
    ] }
  ];

  function normalizePath(pathname) {
    var path = pathname || "/";
    if (path.endsWith("/")) {
      return path + "index.html";
    }
    // Cloudflare Pages also serves extensionless document URLs.
    if (!path.slice(path.lastIndexOf("/") + 1).includes(".")) {
      return path + ".html";
    }
    return path;
  }

  function matchesRoute(link, pathname) {
    if (!link.href || !link.href.startsWith("/")) return false;
    return link.href === pathname ||
      (link.aliases || []).includes(pathname) ||
      (link.prefixes || []).some(function (prefix) { return pathname.startsWith(prefix); });
  }

  function activeSelection(pathname) {
    for (var i = 0; i < navigation.length; i++) {
      var top = navigation[i];
      if (!top.children && matchesRoute(top, pathname)) {
        return { top: top, link: top, exact: top.href === pathname };
      }
    }
    for (var j = 0; j < navigation.length; j++) {
      var menu = navigation[j];
      var child = (menu.children || []).find(function (link) { return matchesRoute(link, pathname); });
      if (child) {
        return { top: menu, link: child, exact: child.href === pathname };
      }
    }
    return { top: null, link: null, exact: false };
  }

  function iconHtml(name) {
    return name ? '<span class="nav-icon nav-icon-' + name + '" aria-hidden="true"></span>' : "";
  }

  function linkHtml(link, active) {
    return '<a' + (link.className ? ' class="' + link.className + '"' : "") +
      ' href="' + link.href + '"' +
      (active.link === link ? ' aria-current="' + (active.exact ? "page" : "location") + '"' : "") +
      '>' + iconHtml(link.icon) + link.label + '</a>';
  }

  function menuHtml(menu, active) {
    return '<details class="nav-menu"><summary' +
      (active.top === menu ? ' data-current="section"' : "") +
      '>' + iconHtml(menu.icon) + menu.label + '</summary>' +
      '<div class="nav-menu-panel' + (menu.panelClass ? " " + menu.panelClass : "") + '">' +
      menu.children.map(function (link) { return linkHtml(link, active); }).join("") +
      '</div></details>';
  }

  function buildNavHtml(pathname) {
    var active = activeSelection(pathname);
    return (
      '<div class="header-inner">' +
      '<a class="brand" href="/index.html">' +
      '<img class="brand-logo" src="/assets/images/pluralbridge-nav-logo.png" alt="" aria-hidden="true">' +
      '<span class="brand-text">' +
      '<span class="brand-title">PluralBridge</span>' +
      '<span class="brand-subtitle">Needs of the Many</span>' +
      '</span></a>' +
      '<nav class="nav" aria-label="Main navigation">' +
      navigation.map(function (item) {
        return item.children ? menuHtml(item, active) : linkHtml(item, active);
      }).join("") +
      '</nav>' +
      '<a class="header-health-badge" href="/about.html#transgender-health" aria-label="We support transgender health">' +
      '<img src="/images/trans_health_advocate_badge.png" alt="Transgender Health Advocate badge">' +
      '</a></div>'
    );
  }

  function updateHeaderHeight(header) {
    document.documentElement.style.setProperty(
      "--site-header-height", Math.ceil(header.getBoundingClientRect().height) + "px"
    );
  }

  function initializeHeader() {
    var header = document.querySelector(".site-header");
    if (!header) {
      return;
    }

    var path = normalizePath(window.location.pathname || "");
    header.innerHTML = buildNavHtml(path);
    var menus = header.querySelectorAll(".nav-menu");
    menus.forEach(function (menu) {
      menu.addEventListener("toggle", function () {
        if (!menu.open) {
          return;
        }
        menus.forEach(function (otherMenu) {
          if (otherMenu !== menu) {
            otherMenu.open = false;
          }
        });
      });
    });

    function refreshHeight() {
      updateHeaderHeight(header);
    }
    refreshHeight();
    if (typeof ResizeObserver === "function") {
      var observer = new ResizeObserver(refreshHeight);
      observer.observe(header);
    } else {
      window.addEventListener("resize", refreshHeight);
    }

    // Direct links may have been positioned before the shared header rendered.
    // Re-align a visible target once, after the desktop header has its height.
    if (window.location.hash && window.matchMedia("(min-width: 761px)").matches) {
      window.requestAnimationFrame(function () {
        var targetId;
        try {
          targetId = decodeURIComponent(window.location.hash.slice(1));
        } catch (error) {
          return;
        }
        var target = document.getElementById(targetId);
        if (target && target.getClientRects().length) {
          refreshHeight();
          target.scrollIntoView({ block: "start" });
        }
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeHeader, { once: true });
  } else {
    initializeHeader();
  }
})();
