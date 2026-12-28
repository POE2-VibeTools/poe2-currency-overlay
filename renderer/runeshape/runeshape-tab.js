'use strict';

(function () {
  let runes = null;
  let divineRate = null;
  let league = '';
  let loading = false;
  let error = '';
  let updatedAt = 0;
  let requestId = 0;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function formatAmount(value) {
    return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 }).format(value);
  }

  function render() {
    const root = document.getElementById('runeshape-root');
    if (!root) return;

    const t = window.t || ((key) => key);
    root.innerHTML = '';

    const panel = element('section', 'rs-panel');
    const header = element('header', 'rs-header');
    const title = element('div', 'rs-title', t('ui.tabs.runeshape_label'));
    const actions = element('div', 'rs-actions');
    const badge = element('span', 'rs-badge', t('runeshape.live_badge'));
    const refresh = element('button', 'rs-refresh', t('runeshape.refresh'));
    refresh.type = 'button';
    refresh.disabled = loading;
    refresh.addEventListener('click', () => loadPrices());
    actions.append(badge, refresh);
    header.append(title, actions);
    panel.appendChild(header);

    if (league) {
      panel.appendChild(element('div', 'rs-league', t('runeshape.league', { league })));
    }

    if (error) {
      panel.appendChild(element('div', 'rs-notice rs-error', t('runeshape.load_error', { error })));
    } else if (loading && runes === null) {
      panel.appendChild(element('div', 'rs-notice', t('runeshape.loading')));
    }

    if (runes !== null) {
      const list = element('div', 'rs-list');
      const listHeader = element('div', 'rs-row rs-list-header');
      listHeader.append(
        element('span', '', t('runeshape.column_rune')),
        element('span', '', t('runeshape.column_price'))
      );
      list.appendChild(listHeader);

      if (!runes.length) {
        list.appendChild(element('div', 'rs-empty', t('runeshape.no_runes')));
      } else {
        runes.forEach((rune, index) => {
          const row = element('div', 'rs-row');
          const name = element('span', 'rs-rune-name', `${index + 1}. ${rune.text}`);
          const price = element('span', rune.price > 0 ? 'rs-price' : 'rs-price rs-unpriced');
          if (rune.price > 0 && divineRate && rune.price >= divineRate) {
            price.textContent = `${formatAmount(rune.price / divineRate)} Divine`;
            price.title = `${formatAmount(rune.price)} Exalted`;
          } else if (rune.price > 0) {
            price.textContent = `${formatAmount(rune.price)} Exalted`;
          } else {
            price.textContent = t('runeshape.unpriced');
          }
          row.append(name, price);
          list.appendChild(row);
        });
      }
      panel.appendChild(list);
    }

    if (updatedAt) {
      panel.appendChild(element('div', 'rs-updated', t('runeshape.updated', {
        time: new Date(updatedAt).toLocaleTimeString()
      })));
    }
    root.appendChild(panel);

    if (runes === null && !loading && !error) loadPrices();
  }

  async function loadPrices() {
    if (loading) return;
    loading = true;
    error = '';
    const currentRequest = ++requestId;
    render();
    try {
      const result = await window.api.fetchRunePrices();
      if (currentRequest !== requestId) return;
      if (!result || result.error) throw new Error(result && result.error ? result.error : 'Rune price feed returned no data.');
      if (!Array.isArray(result.runes)) throw new Error('Rune price response is invalid.');

      runes = result.runes;
      divineRate = result.divineRate > 0 ? result.divineRate : null;
      league = result.league || '';
      updatedAt = Date.now();
    } catch (err) {
      if (currentRequest === requestId) error = String(err && err.message ? err.message : err);
    } finally {
      if (currentRequest === requestId) {
        loading = false;
        render();
      }
    }
  }

  function invalidate() {
    requestId++;
    runes = null;
    divineRate = null;
    league = '';
    updatedAt = 0;
    error = '';
    loading = false;
  }

  window.RuneshapeTab = { render, invalidate };
})();
