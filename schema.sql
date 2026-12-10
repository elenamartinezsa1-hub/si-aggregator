-- 态势感知聚合站 · 评论表
-- 在 Supabase SQL Editor 执行。访客只能新增/查看评论，无法删除或修改。

create table if not exists public.comments (
  id bigint generated always as identity primary key,
  item_id text not null,
  author text not null default '匿名',
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists comments_item_id_idx on public.comments(item_id);

alter table public.comments enable row level security;

-- 允许所有人读取
drop policy if exists "public read comments" on public.comments;
create policy "public read comments"
  on public.comments for select
  to anon, authenticated
  using (true);

-- 允许所有人写入（仅插入）
drop policy if exists "public insert comments" on public.comments;
create policy "public insert comments"
  on public.comments for insert
  to anon, authenticated
  with check (true);

-- 不创建 update / delete 策略 => 访客无法修改或删除评论
