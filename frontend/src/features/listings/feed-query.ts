/** Одинаковые ограничения для первой страницы ленты и последующих запросов по курсору. */
export function feedQuery(params: URLSearchParams, kind: 'tasks' | 'cards') {
  const values = (name: string, limit: number) => {
    const items = params
      .getAll(name)
      .map((value) => value.trim())
      .filter(Boolean);
    return [...new Set(items)].slice(0, limit);
  };
  return {
    category: values('category', 5),
    city: (params.get('city') ?? '').trim().slice(0, 80),
    format: kind === 'tasks' ? values('format', 6) : [],
  };
}
