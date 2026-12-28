'use strict';

(function () {
  let league = '';
  let captured = null;
  let captureError = '';
  let capturing = false;
  let captureHotkey = 'F8';
  let leagueGeneration = 0;
  let captureGeneration = 0;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function formatAmount(value) {
    return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 }).format(value);
  }

  function formatPrice(value, rate) {
    if (!(value > 0)) return '';
    if (rate > 0 && value >= rate) return `${formatAmount(value / rate)} Divine`;
    return `${formatAmount(value)} Exalted`;
  }

  function renderCapturePanel(t) {
    const scan = element('section', 'rs-scan');
    const heading = element('div', 'rs-scan-heading');
    const title = element('div', 'rs-section-title', t('runeshape.results_heading'));
    const capture = element('button', 'rs-capture', capturing ? t('runeshape.capturing') : t('runeshape.capture'));
    capture.type = 'button';
    capture.disabled = capturing;
    capture.title = t('runeshape.capture_hotkey_hint', { hotkey: captureHotkey });
    capture.addEventListener('click', () => {
      captureError = '';
      try { window.api.runeshapeCaptureStart(); }
      catch (err) { captureError = String(err && err.message || err); render(); }
    });
    heading.append(title, capture);
    scan.appendChild(heading);
    scan.appendChild(element('div', 'rs-league', t('runeshape.capture_hint', { hotkey: captureHotkey })));

    if (capturing) scan.appendChild(element('div', 'rs-notice', t('runeshape.capturing_notice')));
    if (captureError) scan.appendChild(element('div', 'rs-notice rs-error', t('runeshape.capture_error', { error: captureError })));

    if (captured) {
      const rows = Array.isArray(captured.lines) ? captured.lines : [];
      scan.appendChild(element('div', 'rs-league', t('runeshape.verify_results')));
      if (captured.estimatedCrop) scan.appendChild(element('div', 'rs-notice', t('runeshape.estimated_crop')));
      if (captured.upperOnly) scan.appendChild(element('div', 'rs-notice rs-error', t('runeshape.upper_only')));
      if (captured.failedCategories && captured.failedCategories.length) {
        scan.appendChild(element('div', 'rs-notice rs-error', t('runeshape.partial_catalog', { categories: captured.failedCategories.join(', ') })));
      }
      if (!rows.length) {
        scan.appendChild(element('div', 'rs-empty rs-notice', t('runeshape.no_results')));
      } else {
        const list = element('div', 'rs-result-list');
        const listHeader = element('div', 'rs-result-row rs-result-header');
        listHeader.append(
          element('span', '', t('runeshape.column_quantity')),
          element('span', '', t('runeshape.column_item')),
          element('span', '', t('runeshape.column_unit_price')),
          element('span', '', t('runeshape.column_value'))
        );
        list.appendChild(listHeader);
        rows.forEach((result) => {
          const row = element('div', 'rs-result-row');
          const nameClass = !result.apiId ? 'rs-result-name rs-unmatched' : result.matchType === 'fuzzy' ? 'rs-result-name rs-fuzzy' : 'rs-result-name';
          const name = element('span', nameClass, result.name || result.recognizedName);
          if (result.recognizedName && result.recognizedName !== result.name) name.title = `${t('runeshape.ocr_read_as')}: ${result.recognizedName}`;
          else if (typeof result.ocrConfidence === 'number') name.title = `${t('runeshape.ocr_confidence')}: ${Math.round(result.ocrConfidence)}%`;
          row.append(
            element('span', 'rs-result-count', result.count == null ? '—' : `${result.count}x`),
            name,
            element('span', result.price > 0 ? 'rs-price' : 'rs-price rs-unpriced', formatPrice(result.price, captured.divineRate) || t('runeshape.unpriced')),
            element('span', result.valueEx > 0 ? 'rs-price' : 'rs-price rs-unpriced', formatPrice(result.valueEx, captured.divineRate) || '—')
          );
          list.appendChild(row);
        });
        scan.appendChild(list);
      }
      if (captured.rawText || captured.ocrImage) {
        const details = element('details', 'rs-ocr-details');
        details.appendChild(element('summary', '', t('runeshape.raw_ocr')));
        if (captured.ocrImage) {
          details.appendChild(element('div', '', t('runeshape.ocr_preview_hint')));
          const preview = element('img', 'rs-ocr-preview');
          preview.src = captured.ocrImage;
          preview.alt = t('runeshape.ocr_preview_alt');
          details.appendChild(preview);
        }
        if (captured.rawText) details.appendChild(element('pre', 'rs-ocr-text', captured.rawText));
        scan.appendChild(details);
      }
    }
    return scan;
  }

  function render() {
    const root = document.getElementById('runeshape-root');
    if (!root) return;

    const t = window.t || ((key) => key);
    root.innerHTML = '';

    const panel = element('section', 'rs-panel');
    panel.appendChild(element('div', 'rs-title', t('ui.tabs.runeshape_label')));
    if (league) {
      panel.appendChild(element('div', 'rs-league', t('runeshape.league', { league })));
    }
    panel.appendChild(renderCapturePanel(t));
    root.appendChild(panel);
  }

  function invalidate() {
    leagueGeneration++;
    league = '';
    captured = null;
    captureError = '';
    render();
  }

  if (window.api) {
    window.api.getConfig().then((config) => {
      captureHotkey = config && config.runeshapeHotkey || 'F8';
      render();
    }).catch((err) => {
      console.error('[runeshape] Could not load the capture hotkey:', err);
    });
    if (window.api.onRuneshapeCapturing) window.api.onRuneshapeCapturing(() => {
      capturing = true;
      captureGeneration = leagueGeneration;
      captured = null;
      league = '';
      captureError = '';
      if (window.showRuneshapeTab) window.showRuneshapeTab();
      render();
    });
    if (window.api.onRuneshapeCaptured) window.api.onRuneshapeCaptured((result) => {
      capturing = false;
      if (captureGeneration !== leagueGeneration) {
        captureError = window.t ? window.t('runeshape.league_changed') : 'League changed during capture. Scan again.';
      } else if (!result || !result.ok) {
        captureError = result && result.error || (window.t ? window.t('runeshape.capture_failed') : 'Runeshape capture failed.');
      } else {
        captured = result;
        captureError = '';
        if (result.league) league = result.league;
      }
      render();
    });
  }

  window.RuneshapeTab = { render, invalidate, setHotkey: (hotkey) => { captureHotkey = hotkey; render(); } };
})();
