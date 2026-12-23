'use strict';

// One NAME=value line. A quoted value may span lines; anything else ends at the line break.
const ENTRY = /^([ \t]*(?:export[ \t]+)?)([A-Za-z_][A-Za-z0-9_.-]*)([ \t]*=[ \t]*)('[^']*'|"(?:\\[^]|[^"\\])*"|`[^`]*`|[^\r\n]*)([ \t]*(?:#[^\r\n]*)?)$/gm;

const UNESCAPE = { '\\n': '\n', '\\"': '"', '\\\\': '\\' };

function readValue(raw) {
  const quoted = /^(["'`])([^]*)\1$/.exec(raw);
  if (!quoted) return { value: raw.replace(/\s+#.*$/, '').trim(), comment: /\s+#.*$/.exec(raw)?.[0] ?? '' };
  // One pass, so an escaped backslash followed by "n" is not mistaken for a line break.
  const value = quoted[1] === '"' ? quoted[2].replace(/\\[n"\\]/g, (match) => UNESCAPE[match]) : quoted[2];
  return { value, comment: '' };
}

/** Parses dotenv text into [{ name, value }]. Supports comments, `export`, quotes and \n in double quotes. */
function parseEnv(text) {
  const items = [...text.replace(/^\uFEFF/, '').matchAll(ENTRY)].map((match) => ({ name: match[2], value: readValue(match[4]).value }));
  // The last definition of a name wins, like dotenv.
  return [...new Map(items.map((item) => [item.name, item])).values()];
}

/**
 * Quotes a value so that dotenv reads back exactly the same text. dotenv does not undo \" or \\, so
 * values such as JSON go in single quotes and double quotes are only used for plain line breaks.
 */
function quote(value) {
  if (!/[\s#"'`\\=$]/.test(value)) return value;
  if (/[\r\n]/.test(value) && !/["\\\r]/.test(value)) return `"${value.replace(/\n/g, '\\n')}"`;
  if (!value.includes("'")) return `'${value}'`;
  if (!value.includes('`')) return `\`${value}\``;
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
}

function formatEnv(items) {
  return items.map((item) => `${item.name}=${quote(item.value)}\n`).join('');
}

/** Sets the given values inside existing dotenv text; every other line and comment stays as it was. */
function updateEnv(text, items) {
  const pending = new Map(items.map((item) => [item.name, item]));
  const written = new Set();
  const updated = text.replace(ENTRY, (line, prefix, name, equals, raw, tail) => {
    const item = pending.get(name);
    if (!item) return line;
    written.add(name);
    const current = readValue(raw);
    if (current.value === item.value) return line;
    return `${prefix}${name}${equals}${quote(item.value)}${current.comment}${tail}`;
  });
  const added = items.filter((item) => !written.has(item.name));
  if (!added.length) return updated;
  return `${updated}${updated === '' || updated.endsWith('\n') ? '' : '\n'}${formatEnv(added)}`;
}

module.exports = { parseEnv, formatEnv, updateEnv };
