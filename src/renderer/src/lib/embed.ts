function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r/g, '&#13;')
    .replace(/\n/g, '&#10;')
}

export function buildEmbedDocument(options: { title: string; compiledCode: string }): string {
  const title = options.title || 'JsSandbox embed'
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title.replace(/[<>&]/g, '')}</title>
<style>
  * { box-sizing: border-box; }
  html, body { min-height: 100%; margin: 0; }
  body { display: flex; flex-direction: column; min-height: 100vh; background: #ffffff; color: #111827; font-family: "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, sans-serif; }
  #root { flex: 1; padding: 14px; }
  .embed-console { border-top: 1px solid #d8e0ea; background: #0e141c; color: #dbe4ef; font: 11.5px/1.5 "Cascadia Code", Consolas, monospace; }
  .embed-console summary { cursor: pointer; padding: 5px 10px; color: #9fb0c8; font-family: "Segoe UI", system-ui, sans-serif; font-size: 11px; }
  .embed-output { max-height: 180px; overflow: auto; padding: 0 10px 8px; }
  .embed-line { padding: 2px 0; white-space: pre-wrap; word-break: break-word; }
  .embed-line.error { color: #ff9b95; }
  .embed-line.warn { color: #e3b341; }
  .embed-line.result { color: #79c0ff; }
</style>
</head>
<body>
<div id="root"></div>
<details class="embed-console" id="embed-console" hidden>
  <summary>Console</summary>
  <div class="embed-output" id="embed-output"></div>
</details>
<script>
(function () {
  var details = document.getElementById('embed-console');
  var output = document.getElementById('embed-output');
  function format(value) {
    if (typeof value === 'string') return value;
    if (typeof value === 'undefined') return 'undefined';
    try { return JSON.stringify(value, null, 2); } catch (_error) { return String(value); }
  }
  function append(level, text) {
    if (!details || !output) return;
    details.hidden = false;
    details.open = true;
    var line = document.createElement('div');
    line.className = 'embed-line ' + (level || 'log');
    line.textContent = text;
    output.appendChild(line);
  }
  function argsText(args) { return Array.prototype.map.call(args, format).join(' '); }
  ['log', 'info', 'warn', 'error', 'debug', 'trace'].forEach(function (level) {
    console[level] = function () { append(level, argsText(arguments)); };
  });
  console.table = function (value) { append('log', format(value)); };
  console.clear = function () { if (output) output.textContent = ''; };
  window.process = window.process || { env: {}, argv: [], browser: true, versions: {} };
  window.__JSSANDBOX_RESULT__ = function (_line, value) {
    if (value !== undefined) append('result', format(value));
    return value;
  };
  window.__JSSANDBOX_MAGIC__ = function (_line, value) {
    append('result', format(value));
    return value;
  };
  window.__JSSANDBOX_TIMELINE__ = function () {};
  window.__JSSANDBOX_REPORT_ERROR__ = function (_line, error) {
    append('error', String(error && error.stack ? error.stack : error));
  };
  window.addEventListener('error', function (event) {
    append('error', String(event.error && event.error.stack ? event.error.stack : event.message));
  });
  window.addEventListener('unhandledrejection', function (event) {
    append('error', String(event.reason && event.reason.stack ? event.reason.stack : event.reason));
  });
})();
</script>
<script type="module">
${options.compiledCode.replace(/<\/script/gi, '<\\/script')}
</script>
</body>
</html>`
}

export function buildEmbedSnippet(options: {
  title: string
  compiledCode: string
  height?: number
}): { snippet: string; documentHtml: string } {
  const title = options.title || 'JsSandbox snippet'
  const height = Math.max(180, Math.min(900, Math.round(options.height ?? 360)))
  const documentHtml = buildEmbedDocument({ title, compiledCode: options.compiledCode })
  const srcdoc = escapeAttribute(documentHtml)
  const snippet = `<iframe title="${escapeAttribute(title)}" sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads" style="width:100%;height:${height}px;border:1px solid #263241;border-radius:10px;background:#ffffff" srcdoc="${srcdoc}"></iframe>`
  return { snippet, documentHtml }
}
