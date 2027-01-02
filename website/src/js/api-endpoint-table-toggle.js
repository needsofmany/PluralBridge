/* Shared endpoint browsing behavior; every contract detail comes from OpenAPI. */
(() => {
  const page = document.querySelector('.api-reference-page');
  if (!page) return;
  const controls = page.querySelector('.api-reference-controls');
  const search = page.querySelector('#api-reference-search');
  const status = page.querySelector('#api-reference-results');
  const groups = [...page.querySelectorAll('.api-group')];
  const endpoints = groups.flatMap(group => [...group.querySelectorAll('.api-endpoint')]);
  controls.hidden = false;

  function filter() {
    const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let visible = 0;
    for (const group of groups) {
      let matches = 0;
      const name = group.querySelector('summary').textContent.toLowerCase();
      for (const endpoint of group.querySelectorAll('.api-endpoint')) {
        const haystack = (name + ' ' + endpoint.querySelector('summary').textContent).toLowerCase();
        endpoint.hidden = !terms.every(term => haystack.includes(term));
        if (!endpoint.hidden) matches++;
      }
      group.hidden = matches === 0;
      if (terms.length && matches) group.open = true;
      visible += matches;
    }
    status.textContent = `${visible} of ${endpoints.length} endpoints`;
  }
  search.addEventListener('input', filter);
  controls.addEventListener('click', event => {
    const button = event.target.closest('[data-api-action]');
    if (!button) return;
    const open = button.dataset.apiAction === 'expand';
    for (const group of groups) {
      if (!group.hidden) group.open = open;
      for (const endpoint of group.querySelectorAll('.api-endpoint')) {
        if (!endpoint.hidden) endpoint.open = open;
      }
    }
  });
  filter();
})();
