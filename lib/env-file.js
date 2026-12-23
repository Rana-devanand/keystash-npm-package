'use strict';

/** Parses dotenv text into [{ name, value }]. Supports comments, `export`, quotes and \n in double quotes. */
function parseEnv(text) {
  const items = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1).replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    } else if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '');
    }
    items.push({ name: match[1], value });
  }
  // The last definition of a name wins, like dotenv.
  return [...new Map(items.map((item) => [item.name, item])).values()];
}

function quote(value) {
  if (!/[\s#"'\\=$`]/.test(value)) return value;
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
  return `"${escaped}"`;
}

function formatEnv(items) {
  return `${items.map((item) => `${item.name}=${quote(item.value)}`).join('\n')}\n`;
}

module.exports = { parseEnv, formatEnv };
