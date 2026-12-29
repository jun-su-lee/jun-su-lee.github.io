import { getCollection } from 'astro:content';

// 초안은 개발 서버에서만 보인다. 번호가 큰 글이 위로 온다.
export async function getPosts() {
  const posts = await getCollection('posts', ({ data }) => import.meta.env.DEV || !data.draft);
  return posts.sort((a, b) => b.data.version - a.data.version);
}

// 델타 로그 파일 이름처럼 20자리로 채운다.
export const formatVersion = (version: number) => String(version).padStart(20, '0');
