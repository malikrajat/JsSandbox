function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function scriptSafeJson(value: string): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

export function buildStandaloneHtml(options: {
  title: string
  source: string
  compiledCode: string
}): string {
  const title = options.title || 'JsSandbox export'
  const iframeDocument = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  html, body { min-height: 100%; margin: 0; padding: 0; }
  body { font-family: "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, sans-serif; color: #111827; background: #ffffff; }
  #root { display: contents; }
</style>
</head>
<body>
<div id="root"></div>
<script>
(function () {
  function format(value) {
    if (typeof value === 'string') return value;
    try { return JSON.stringify(value, null, 2); } catch (_error) { return String(value); }
  }
  function send(type, payload) {
    try { parent.postMessage(Object.assign({ source: 'jssandbox-export', type: type }, payload), '*'); } catch (_error) {}
  }
  function argsText(args) { return args.map(format).join(' '); }
  ['log', 'info', 'warn', 'error', 'debug'].forEach(function (level) {
    console[level] = function () { send('console', { level: level, text: argsText(Array.prototype.slice.call(arguments)) }); };
  });
  console.table = function (value) { send('console', { level: 'log', text: format(value) }); };
  console.clear = function () { send('clear', {}); };
  window.process = window.process || { env: {}, argv: [], browser: true, versions: {} };
  window.__JSSANDBOX_RESULT__ = function (line, value) {
    if (value !== undefined) send('result', { line: line, text: format(value) });
    return value;
  };
  window.__JSSANDBOX_MAGIC__ = function (line, value) { send('result', { line: line, text: format(value) }); return value; };
  window.__JSSANDBOX_TIMELINE__ = function () {};
  window.__JSSANDBOX_REPORT_ERROR__ = function (line, error) {
    send('error', { line: line, text: String(error && error.stack ? error.stack : error) });
  };
  window.addEventListener('error', function (event) {
    send('error', { line: event.lineno, text: String(event.error && event.error.stack ? event.error.stack : event.message) });
  });
  window.addEventListener('unhandledrejection', function (event) {
    send('error', { text: String(event.reason && event.reason.stack ? event.reason.stack : event.reason) });
  });
})();
</script>
<script type="module">
${options.compiledCode.replace(/<\/script/gi, '<\\/script')}
</script>
</body>
</html>`

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; height: 100vh; display: flex; flex-direction: column; background: #0b0f14; color: #dbe4ef; font-family: "Segoe UI Variable", "Segoe UI", system-ui, sans-serif; }
  header { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid #263241; background: #111821; }
  header strong { font-size: 13px; font-weight: 600; flex: 1; }
  header button { border: 1px solid #314155; background: #172231; color: #dbe4ef; padding: 5px 10px; border-radius: 6px; cursor: pointer; font-size: 12px; }
  header button.is-active { background: #1e90ff; border-color: #1e90ff; color: #fff; }
  main { flex: 1; min-height: 0; display: flex; }
  iframe { border: 0; flex: 1; background: #fff; }
  .output { width: 360px; border-left: 1px solid #263241; background: #0e141c; overflow: auto; padding: 10px; font: 12px/1.5 "Cascadia Code", Consolas, monospace; }
  .output-line { padding: 3px 6px; border-radius: 4px; white-space: pre-wrap; word-break: break-word; }
  .output-line.error { color: #ff9b9b; background: rgba(255, 70, 70, 0.12); }
  .output-line.warn { color: #ffd479; background: rgba(255, 180, 40, 0.1); }
  .output-line.result { color: #8ad0ff; }
  .code-view { flex: 1; overflow: auto; padding: 16px; margin: 0; background: #0e141c; font: 13px/1.6 "Cascadia Code", Consolas, monospace; white-space: pre-wrap; }
  .hidden { display: none !important; }
  .empty { color: #7b8b9f; padding: 10px; }
</style>
</head>
<body>
<header>
  <strong>${escapeHtml(title)}</strong>
  <button type="button" id="toggle-preview" class="is-active">Preview</button>
  <button type="button" id="toggle-code">Code</button>
  <button type="button" id="toggle-output">Output</button>
</header>
<main>
  <iframe id="preview" title="Standalone preview" sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"></iframe>
  <pre id="code-view" class="code-view hidden">${escapeHtml(options.source)}</pre>
  <aside id="output-panel" class="output hidden"><div class="empty">Console output appears here.</div></aside>
</main>
<script>
(function () {
  var iframe = document.getElementById('preview');
  var codeView = document.getElementById('code-view');
  var outputPanel = document.getElementById('output-panel');
  var togglePreview = document.getElementById('toggle-preview');
  var toggleCode = document.getElementById('toggle-code');
  var toggleOutput = document.getElementById('toggle-output');
  var outputCount = 0;

  function setView(view) {
    iframe.classList.toggle('hidden', view === 'code');
    codeView.classList.toggle('hidden', view !== 'code');
    var showOutput = view === 'output';
    outputPanel.classList.toggle('hidden', !showOutput);
    if (showOutput) iframe.classList.remove('hidden');
    togglePreview.classList.toggle('is-active', view !== 'code');
    toggleCode.classList.toggle('is-active', view === 'code');
    toggleOutput.classList.toggle('is-active', view === 'output');
  }

  togglePreview.onclick = function () { setView('preview'); };
  toggleCode.onclick = function () { setView('code'); };
  toggleOutput.onclick = function () { setView('output'); };

  function appendOutput(level, text) {
    if (outputCount === 0) outputPanel.innerHTML = '';
    outputCount += 1;
    var line = document.createElement('div');
    line.className = 'output-line ' + (level || 'log');
    line.textContent = text;
    outputPanel.appendChild(line);
    outputPanel.scrollTop = outputPanel.scrollHeight;
  }

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || data.source !== 'jssandbox-export') return;
    if (data.type === 'clear') {
      outputPanel.innerHTML = '<div class="empty">Console output appears here.</div>';
      outputCount = 0;
    } else if (data.type === 'console') {
      appendOutput(data.level, data.text);
    } else if (data.type === 'result') {
      appendOutput('result', (data.line ? 'L' + data.line + ' → ' : '→ ') + data.text);
    } else if (data.type === 'error') {
      appendOutput('error', (data.line ? 'L' + data.line + ' ✕ ' : '✕ ') + data.text);
    }
  });

  iframe.srcdoc = ${scriptSafeJson(iframeDocument)};
})();
</script>
</body>
</html>
`
}
