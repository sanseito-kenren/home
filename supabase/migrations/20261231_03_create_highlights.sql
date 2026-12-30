-- =====================================================================
-- 2026-12-31 重点情報 (1/2): kenren_highlights テーブルと RLS
--
-- 目的:
--   ホーム画面の「重点情報」タイルに表示するカードを保存する。
--
-- 権限:
--   公開ページ(anon)   … 公開中かつ掲載期間内(日本時間)の行だけ読める
--   管理画面           … その県連を閲覧できる管理者が読める
--   追加・変更・削除   … その県連に書き込める管理者のみ(閲覧専用は不可)
--
-- 安全性: 何度実行しても同じ結果になる。既存のテーブルは変更しない。
--   この時点ではタイル種類を is_active=false で登録するので、画面には出ない。
--
-- 適用方法: Supabase ダッシュボード → SQL Editor に貼り付けて実行。
-- =====================================================================

create table if not exists public.kenren_highlights (
    id uuid primary key default gen_random_uuid(),
    kenren_id uuid not null references public.kenren(id),
    title text not null default '' check (char_length(title) <= 120),
    body_html text not null default '' check (char_length(body_html) <= 20000),
    image_url text not null default '' check (image_url = '' or image_url like 'https://%'),
    image_alt text not null default '' check (char_length(image_alt) <= 200),
    image_position text not null default 'auto' check (image_position in ('left', 'right', 'auto')),
    focal_x int not null default 50 check (focal_x between 0 and 100),
    focal_y int not null default 50 check (focal_y between 0 and 100),
    badge text not null default '' check (badge in ('', 'new', 'important', 'recruiting')),
    buttons jsonb not null default '[]'::jsonb
        check (case when jsonb_typeof(buttons) = 'array' then jsonb_array_length(buttons) <= 2 else false end),
    is_featured boolean not null default false,
    is_published boolean not null default false,
    start_date date,
    end_date date,
    sort_order int not null default 0,
    created_at timestamptz not null default now(),
    constraint kenren_highlights_period check (start_date is null or end_date is null or start_date <= end_date)
);

create index if not exists idx_kenren_highlights_kenren_sort
    on public.kenren_highlights (kenren_id, sort_order);

alter table public.kenren_highlights enable row level security;

drop policy if exists "anon_select_published_highlights" on public.kenren_highlights;
create policy "anon_select_published_highlights"
    on public.kenren_highlights for select
    to anon
    using (
        is_published
        and (start_date is null or start_date <= (now() at time zone 'Asia/Tokyo')::date)
        and (end_date is null or end_date >= (now() at time zone 'Asia/Tokyo')::date)
    );

drop policy if exists "auth_select_highlights" on public.kenren_highlights;
create policy "auth_select_highlights"
    on public.kenren_highlights for select
    to authenticated
    using (public.can_view_kenren(kenren_id));

drop policy if exists "auth_insert_highlights" on public.kenren_highlights;
create policy "auth_insert_highlights"
    on public.kenren_highlights for insert
    to authenticated
    with check (public.can_write_kenren(kenren_id));

drop policy if exists "auth_update_highlights" on public.kenren_highlights;
create policy "auth_update_highlights"
    on public.kenren_highlights for update
    to authenticated
    using (public.can_write_kenren(kenren_id))
    with check (public.can_write_kenren(kenren_id));

drop policy if exists "auth_delete_highlights" on public.kenren_highlights;
create policy "auth_delete_highlights"
    on public.kenren_highlights for delete
    to authenticated
    using (public.can_write_kenren(kenren_id));

revoke all on public.kenren_highlights from anon, authenticated;
grant select on public.kenren_highlights to anon;
grant select, insert, update, delete on public.kenren_highlights to authenticated;

insert into public.tile_types (id, label, description, icon, sort_order, is_active) values
    ('highlights', '重点情報', '画像と文章のカードで、特に伝えたい情報を掲載', 'fa-bolt', 0, false)
on conflict (id) do nothing;

-- 適用後の確認(SELECTのみ):
--   select policyname, roles, cmd from pg_policies where tablename = 'kenren_highlights';
