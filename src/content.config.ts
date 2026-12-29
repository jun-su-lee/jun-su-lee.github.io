import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
  loader: glob({ base: './src/posts', pattern: '*.md' }),
  schema: z
    .object({
      title: z.string(),
      topic: z.string(),
      version: z.number().int().nonnegative(),
      date: z.date().optional(),
      links: z.array(z.object({ label: z.string(), url: z.url() })).default([]),
      draft: z.boolean().default(false),
    })
    .refine((post) => post.draft || post.date, {
      path: ['date'],
      message: '초안이 아닌 글에는 date가 필요합니다.',
    }),
});

export const collections = { posts };
