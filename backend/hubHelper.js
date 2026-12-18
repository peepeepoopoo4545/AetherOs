export function normalizeDockerHubResult(item) {
  const rawName = typeof item?.name === 'string' ? item.name.trim() : '';
  const rawNs = typeof item?.namespace === 'string' ? item.namespace.trim() : '';
  const repoName = typeof item?.repo_name === 'string' ? item.repo_name.trim() : '';

  let resolvedName = repoName;
  if (!resolvedName) {
    if (rawNs && rawNs !== 'library' && rawName) {
      resolvedName = `${rawNs}/${rawName}`;
    } else {
      resolvedName = rawName || rawNs || 'library/unknown';
    }
  }

  return {
    name: resolvedName,
    description:
      (typeof item?.short_description === 'string' && item.short_description.trim()) ||
      'Docker Hub container image',
    stars: Number(item?.star_count) || 0,
    pulls: Number(item?.pull_count) || 0,
    isOfficial: Boolean(item?.is_official),
  };
}
