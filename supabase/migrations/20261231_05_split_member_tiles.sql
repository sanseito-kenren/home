-- =====================================================================
-- 2026-12-31 「議員紹介」タイルを 所属議員 / 公認候補者 / 改革委員 に分ける
--
-- 目的:
--   3つを別々に追加・非表示・並べ替えできるようにする。
--   すでに「議員紹介」を置いている県連には、そのすぐ下に残り2つを
--   追加し(表示・非表示は引き継ぐ)、今の見え方を保つ。
--
-- 安全性:
--   新しい表は作らない。RLS・ポリシー・権限は変更しない。
--   何度実行しても同じ結果になる(既存県連への配置は初回だけ行う)。
--
-- 適用順:
--   先にこのSQL、その後にプログラムを公開(push)する。
--   逆にすると、SQLを実行するまで候補者と改革委員が公開ページから消える。
--
-- 適用方法:
--   Supabase ダッシュボード → SQL Editor に貼り付けて実行。
-- =====================================================================

begin;

do $$
declare
    first_time boolean;
    m record;
begin
    first_time := not exists (select 1 from public.tile_types where id in ('candidates', 'reformers'));

    insert into public.tile_types (id, label, description, icon, sort_order, is_active) values
        ('candidates', '公認候補者', '公認候補者の紹介（候補者がいない間は表示されません）', 'fa-user-plus', 5, true),
        ('reformers', '改革委員', '改革委員の紹介（改革委員がいない間は表示されません）', 'fa-user-group', 5, true)
    on conflict (id) do nothing;

    update public.tile_types
    set label = '所属議員', description = '所属議員の紹介'
    where id = 'members';

    if not first_time then
        return;
    end if;

    for m in
        select distinct on (kenren_id) id, kenren_id, is_visible
        from public.kenren_home_tiles
        where tile_type = 'members'
        order by kenren_id, sort_order, created_at
    loop
        -- 表示順を10刻みに並べ直して、「所属議員」の直後に空きを作る
        update public.kenren_home_tiles t
        set sort_order = r.rn * 10
        from (
            select id, row_number() over (order by sort_order, created_at, id) as rn
            from public.kenren_home_tiles
            where kenren_id = m.kenren_id
        ) r
        where t.id = r.id;

        insert into public.kenren_home_tiles (kenren_id, tile_type, sort_order, is_visible)
        select m.kenren_id, v.tile_type, t.sort_order + v.step, m.is_visible
        from public.kenren_home_tiles t
        cross join (values ('candidates', 1), ('reformers', 2)) as v(tile_type, step)
        where t.id = m.id;

        -- 表示順を 1, 2, 3 … に戻す
        update public.kenren_home_tiles t
        set sort_order = r.rn
        from (
            select id, row_number() over (order by sort_order, created_at, id) as rn
            from public.kenren_home_tiles
            where kenren_id = m.kenren_id
        ) r
        where t.id = r.id;
    end loop;
end;
$$;

-- 今後追加する県連にも、最初から3つを配置する
create or replace function public.create_kenren_with_defaults(
    p_slug text,
    p_prefecture_name text,
    p_display_name text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    new_kenren_id uuid;
begin
    if not public.is_super_admin() then
        raise exception '権限がありません（super_adminのみ実行できます）';
    end if;

    insert into public.kenren (slug, prefecture_name, display_name)
    values (p_slug, p_prefecture_name, p_display_name)
    returning id into new_kenren_id;

    insert into public.org_officer_groups (kenren_id, group_type, label, fixed_slots, sort_order) values
        (new_kenren_id, 'fixed', '県連4役', array['県連会長', '県連副会長', '事務局長', '財政局長'], 1);
    insert into public.org_officer_groups (kenren_id, group_type, label, sort_order) values
        (new_kenren_id, 'multi', '県連役員', 2);

    insert into public.kenren_home_tiles (kenren_id, tile_type, sort_order, is_visible)
    select new_kenren_id, v.tile_type, v.sort_order, true
    from (values
        ('events', 1),
        ('announcements', 2),
        ('officers_kenren', 3),
        ('officers_branch', 4),
        ('members', 5),
        ('candidates', 6),
        ('reformers', 7),
        ('activities', 8)
    ) as v(tile_type, sort_order);

    return new_kenren_id;
end;
$$;

commit;

-- 確認: 県連ごとのタイルの並び
select k.slug, t.sort_order, t.tile_type, t.is_visible
from public.kenren_home_tiles t
join public.kenren k on k.id = t.kenren_id
order by k.slug, t.sort_order;
