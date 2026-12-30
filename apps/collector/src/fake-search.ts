export type FakeSearch = readonly { id: number; stars: number; createdAt: string; pushedAt?: string }[];

/** Answers a GraphQL search on creation, stars and push as GitHub does, with at most 1,000 results. Test only. */
export function answerSearch(
  repositories: FakeSearch,
  { query, after }: { query: string; after: string | null }
): Response {
  const [, from, to] = /created:(\S+?)\.\.(\S+)/.exec(query)!;
  const minStars = Number(/stars:>=(\d+)/.exec(query)![1]);
  const [, pushOperator, pushLimit] = /pushed:(>=|<)(\S+)/.exec(query) ?? [];
  const seconds = (date: string) => Math.floor(Date.parse(date) / 1000);
  const matches = repositories.filter(({ stars, createdAt, pushedAt = createdAt }) => {
    if (stars < minStars || seconds(createdAt) < seconds(from!) || seconds(createdAt) > seconds(to!)) return false;
    if (!pushLimit) return true;
    return pushOperator === '<' ? seconds(pushedAt) < seconds(pushLimit) : seconds(pushedAt) >= seconds(pushLimit);
  });
  const start = Number(after ?? 0);
  const end = Math.min(start + 100, matches.length, 1_000);
  return Response.json({
    data: {
      search: {
        repositoryCount: matches.length,
        pageInfo: { hasNextPage: end < Math.min(matches.length, 1_000), endCursor: String(end) },
        nodes: matches.slice(start, end).map(({ id, stars, createdAt }) => ({
          id: `R_${id}`,
          fullDatabaseId: String(id),
          stargazerCount: stars,
          createdAt,
        })),
      },
    },
  });
}
