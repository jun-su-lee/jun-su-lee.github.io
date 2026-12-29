import { getCollection } from 'astro:content';

// 초안은 개발 서버에서만 보인다. 날짜 없는 초안이 맨 위, 나머지는 최신순.
export async function getPosts() {
  const posts = await getCollection('posts', ({ data }) => import.meta.env.DEV || !data.draft);
  const time = (date?: Date) => date?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return posts.sort((a, b) => time(b.data.date) - time(a.data.date));
}
