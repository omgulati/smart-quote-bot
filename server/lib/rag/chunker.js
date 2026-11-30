export function chunk(text) {
  let heading = "General",
    out = [];
  for (const section of text.replace(/\r/g, "").split(/(?=^#{1,6} )/m)) {
    const lines = section.split("\n");
    if (/^#/.test(lines[0])) heading = lines.shift().replace(/^#+\s*/, "");
    const body = lines.join("\n").trim();
    if (!body) continue;
    let start = 0;
    while (start < body.length) {
      let end = Math.min(start + 800, body.length);
      if (end < body.length) {
        const pos = body.lastIndexOf(". ", end);
        if (pos > start + 400) end = pos + 1;
      }
      out.push({
        heading,
        text: body.slice(start, end).trim(),
        ordinal: out.length,
      });
      if (end === body.length) break;
      start = Math.max(start + 1, end - 150);
    }
  }
  return out;
}
