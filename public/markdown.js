// Render the small Markdown subset used in learning summaries. All content enters
// the DOM through textContent, so raw HTML is always displayed as text.
globalThis.renderSafeMarkdown = function renderSafeMarkdown(container, markdown) {
  container.replaceChildren();
  let list = null;
  for (const line of String(markdown || '').split(/\r?\n/)) {
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    const bullet = /^\s*[-*+]\s+(.+)$/.exec(line);
    if (heading) {
      list = null;
      const node = document.createElement(`h${Math.min(heading[1].length, 4)}`);
      node.textContent = heading[2];
      container.append(node);
    } else if (bullet) {
      if (!list) {
        list = document.createElement('ul');
        container.append(list);
      }
      const item = document.createElement('li');
      item.textContent = bullet[1];
      list.append(item);
    } else if (line.trim()) {
      list = null;
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      container.append(paragraph);
    } else {
      list = null;
    }
  }
};
