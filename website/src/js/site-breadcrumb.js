/* Site-wide logical navigation. The main menu supplies top-level ownership. */
const categoryLabels = Object.freeze({
  'start-here': 'Start Here',
  'file-formats': 'Application Export Formats (JSON)',
  'data-store': 'PluralBridge Data Store',
  'mobile-recovery': 'Mobile Data Recovery & Forensics',
  'system-modeling': 'System Modeling',
  'subject-matter-experts': 'Subject Matter Experts',
  'public-api': 'API Contracts & Reference',
  'project': 'Project Documentation',
  'archived-references': 'Archived References'
});

// Canonical parents for documents cross-linked from multiple sections.
// Paths are relative to /docs/ and titles are intentionally concise.
const documents = {
  'schema/README.html': ['', 'Technical Documentation Overview'],
  'schema/simply-plural-export-format.html': ['file-formats', 'Simply Plural Export Format'],
  'schema/simply-plural-export-format-updated-from-pluralkit.html': ['file-formats', 'Updated Simply Plural Export Format Notes'],
  'schema/samsung-smart-switch-simply-db-format.html': ['file-formats', 'Simply Plural Internal simply.db JSON Format'],
  'schema/json-viewer.html': ['file-formats', 'JSON Schema Viewer'],
  'schema/pluralbridge-db-schema-format.html': ['data-store', 'PluralBridge SQL Server Schema'],
  'schema/diagram-viewer.html': ['data-store', 'Data Store Relationship Diagram'],
  'schema/sql-viewer.html': ['data-store', 'SQL Schema Viewer'],
  'schema/account-deletion-dependency-map.html': ['data-store', 'Account Deletion Dependency Map'],
  'schema/samsung-smart-switch-backup-layout.html': ['mobile-recovery', 'Samsung Smart Switch Backup Layout'],
  'schema/samsung-smart-switch-photo-info-format.html': ['mobile-recovery', 'Samsung Smart Switch PHOTO_INFO Format'],
  'schema/samsung-smart-switch-sp-recovery.html': ['mobile-recovery', 'Samsung Smart Switch Simply Plural Recovery Notes'],
  'start-here/simply-plural-shutdown.html': ['start-here', 'Simply Plural Shutdown and Data Preservation'],
  'system-modeling/README.html': ['system-modeling', 'System Modeling Overview'],
  'system-modeling/pluralbridge_focused_system_context_spine_note.html': ['system-modeling', 'Focused System Context Spine Note (July 2026)'],
  'system-modeling/pluralbridge_relationship_engine_architecture.html': ['system-modeling', 'Relationship Engine Architecture (January 2027)'],
  'system-modeling/pluralbridge_structural_model_examples.html': ['system-modeling', 'Structural Model Examples (July 2026)'],
  'system-modeling/pluralbridge_plural_map_structural_models.html': ['system-modeling', 'Plural Map Structural Models (January 2027)'],
  'system-modeling/pluralbridge_reference_model_direction_note.html': ['system-modeling', 'Reference Model Direction Note (July 2026)'],
  'system-modeling/pluralbridge_reference_model_direction_2027-01.html': ['system-modeling', 'Updated Reference Model Direction (January 2027)'],
  'system-modeling/pluralbridge_privilege_contribution_grant_note.html': ['subject-matter-experts', 'Privilege Contribution Grant Note (July 2026)'],
  'system-modeling/pluralbridge_privilege_contribution_grant_note_2027-01.html': ['subject-matter-experts', 'Updated Privilege Contribution Grant Note (January 2027)'],
  'system-modeling/pluralbridge_therapist_concept_note.html': ['subject-matter-experts', 'Therapist Concept Note (July 2026)'],
  'system-modeling/pluralbridge_therapist_concept_note_2027-01.html': ['subject-matter-experts', 'Updated Therapist Concept Note (January 2027)'],
  'developer-guide/rest-api-with-token.html': ['public-api', 'REST API Endpoint Reference'],
  'developer-guide/service-design-working-model.html': ['archived-references', 'PluralBridge Service Design Working Model'],
  'developer-guide/sql-server-database-build-and-load.html': ['archived-references', 'SQL Server Database Build and Load Guide'],
  'project/roadmap.html': ['project', 'Roadmap and Post-Release Tasks (Earlier Version)'],
  'project/roadmap-2027-01.html': ['project', 'January development roadmap'],
  'project/roadmap-comparison.html': ['project', 'Roadmap Comparison'],
  'project/tag_tasks.html': ['project', 'Release and Tag Task History (Earlier Version)'],
  'project/tag-tasks-2027-01.html': ['project', 'January release and development history'],
  'project/contributing.html': ['project', 'Contributing Guide (Earlier Version)'],
  'project/contributing-2027-01.html': ['project', 'January contributing guide']
};

const recoveryPages = {
  '/help-me-export.html': 'Help With Your Simply Plural Export',
  '/install.html': 'Install Export Requirements',
  '/docs/recovery/SP data extraction instructions.html': 'Simply Plural Android Data Recovery — Samsung Smart Switch Path A'
};

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

const page = (label, href) => ({ label, href });
const group = label => ({ label, menu: label });
const category = id => page(categoryLabels[id], '/docs.html#' + id);
const knownCategory = id => Object.prototype.hasOwnProperty.call(categoryLabels, id);

function fallbackCategory(path) {
  if (path.startsWith('system-modeling/')) return 'system-modeling';
  if (path.startsWith('project/')) return 'project';
  if (path.startsWith('start-here/')) return 'start-here';
  if (path.startsWith('developer-guide/')) return 'public-api';
  return '';
}

export function resolveBreadcrumb(pathname, hash, active, title) {
  const path = decode(pathname);
  const fragment = decode((hash || '').replace(/^#/, ''));
  const top = active.top;
  const link = active.link;
  if (path === '/docs.html' || path === '/docs/index.html') {
    const crumbs = [group('Guides'), page('Documentation Home', '/docs.html')];
    if (knownCategory(fragment)) crumbs.push(category(fragment));
    return crumbs;
  }
  if (path.startsWith('/docs/') && !path.startsWith('/docs/recovery/')) {
    const relative = path.slice('/docs/'.length);
    const [id, label] = documents[relative] || [fallbackCategory(relative), title];
    const crumbs = [group('Guides'), page('Documentation Home', '/docs.html')];
    if (id) crumbs.push(category(id));
    crumbs.push({ label });
    return crumbs;
  }
  if (top && link) {
    const crumbs = top.children ? [group(top.label)] : [];
    crumbs.push(page(link.label, link.href));
    if (path !== decode(link.href)) crumbs.push({ label: recoveryPages[path] || title });
    return crumbs;
  }
  // Pages added later receive a readable location even before a route is assigned.
  return path === '/index.html' ? [{ label: 'Home' }] : [page('Home', '/index.html'), { label: title }];
}

function documentTitle() {
  const heading = document.querySelector('main h1, article h1, h1');
  return (heading?.textContent.trim() || document.title.replace(/\s*[—|]\s*PluralBridge.*$/i, '').trim() || 'Page');
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function openMenu(header, name) {
  const summary = [...header.querySelectorAll('.nav-menu > summary')]
    .find(node => node.textContent.trim() === name);
  if (summary) {
    summary.parentElement.open = true;
    summary.focus();
  }
}

function control(header, crumb, up = false) {
  const node = element(crumb.href ? 'a' : 'button', up ? 'site-breadcrumb-up' : 'site-breadcrumb-link', up ? '↑' : crumb.label);
  if (crumb.href) node.href = crumb.href;
  else {
    node.type = 'button';
    node.addEventListener('click', () => openMenu(header, crumb.menu));
  }
  if (up) {
    const label = crumb.menu ? 'Open ' + crumb.label + ' menu' : 'Up to ' + crumb.label;
    node.setAttribute('aria-label', label);
    node.title = label;
  }
  return node;
}

export function mountSiteBreadcrumb(header, pathname, active, refreshHeight) {
  if (header.querySelector('.site-breadcrumb')) return;
  const nav = element('nav', 'site-breadcrumb');
  nav.setAttribute('aria-label', 'Breadcrumb');
  header.append(nav);
  const isDocsHome = pathname === '/docs.html' || pathname === '/docs/index.html';

  function render({ align = false } = {}) {
    const crumbs = resolveBreadcrumb(pathname, window.location.hash, active, documentTitle());
    const list = element('ol', 'site-breadcrumb-list');
    const parent = crumbs.at(-2);
    if (parent) {
      const item = element('li', 'site-breadcrumb-parent');
      item.append(control(header, parent, true));
      list.append(item);
    }
    crumbs.forEach((crumb, index) => {
      const item = element('li', 'site-breadcrumb-item');
      if (index > 0) {
        const divider = element('span', 'site-breadcrumb-separator', '›');
        divider.setAttribute('aria-hidden', 'true');
        item.append(divider);
      }
      if (index === crumbs.length - 1) {
        const current = element('span', 'site-breadcrumb-current', crumb.label);
        current.setAttribute('aria-current', isDocsHome && knownCategory(decode(window.location.hash.slice(1))) ? 'location' : 'page');
        item.append(current);
      } else item.append(control(header, crumb));
      list.append(item);
    });
    nav.replaceChildren(list);
    refreshHeight();
    // A category is a real destination on Documentation Home, including when
    // reached from a deep document or the browser's back/forward controls.
    const id = decode(window.location.hash.slice(1));
    if (isDocsHome && knownCategory(id)) {
      const target = document.getElementById(id);
      if (target?.matches('details')) {
        target.open = true;
        if (align) requestAnimationFrame(() => {
          refreshHeight();
          target.scrollIntoView({ block: 'start' });
        });
      }
    } else if (align && window.location.hash) {
      // The dynamically loaded row changes the sticky-header offset.
      const target = document.getElementById(id);
      if (target?.getClientRects().length && window.matchMedia('(min-width: 761px)').matches) {
        requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
      }
    }
  }
  render({ align: true });
  window.addEventListener('hashchange', () => render({ align: true }));
  window.addEventListener('pageshow', event => { if (event.persisted) render(); });
}
