// Table and Macro documents do not act as an Item source in the update tool.
export function contentIdProblems(pack, doc) {
  if (pack === 'tables' || pack === 'macros') return [];

  const problems = [];
  if (!validSourceId(doc._id)) problems.push('missing or invalid source _id');
  if (pack !== 'enemies') return problems;

  const embeddedIds = new Set();
  for (const item of doc.items ?? []) {
    if (!validSourceId(item._id)) problems.push(`${item.name}: missing or invalid embedded source _id`);
    else if (embeddedIds.has(item._id)) problems.push(`${item.name}: duplicate embedded source _id ${item._id}`);
    embeddedIds.add(item._id);
  }
  return problems;
}

function validSourceId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id);
}
