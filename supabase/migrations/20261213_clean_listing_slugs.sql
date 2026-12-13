-- Clean listing URLs.
--
-- Run this in the Supabase SQL editor when the database slug should match
-- the public URL. The site already 308s every older slug (the coded one,
-- a legacy demo path, and each earlier clean slug from this PR) straight to
-- the final slug, so nothing breaks if this waits.
-- Running it twice changes nothing: each UPDATE matches the coded slug,
-- which is no longer stored after the first run.
--
-- Each final slug is name, then the type keyword (when the name does not
-- already contain it), then unit details, then the district.

alter table public.properties
  add column if not exists previous_slugs text[] not null default '{}';

create index if not exists idx_properties_previous_slugs
  on public.properties using gin (previous_slugs);

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'metro-luxe-rama-4-condo-1-bed-fl-7-khlong-toei'
where slug = 'เช่าคอนโด-metro-luxe-rama-4-ชั้น-7-ห้องใหม่-mqzfhp7r';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'lpn-condo-suanplu-2-bed-fl-6-sathon'
where slug = 'ให้เช่า-คอนโด-ลุมพินี-เพลส-สวนพลู-สาทร-mr4cgxgy';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'laidback-place-apartment-watthana'
where slug = 'เลดแบ็ค-เพลส-ที่พักสุขุมวิท-71-mr4d43l2';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'p-park-residence-office-prawet'
where slug = 'fully-furnish-office-for-rent-p-park-residence-onnut-suvarnhabhumi-mr4lvzow';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'domethong-apartment-sai-mai'
where slug = 'domethong-apartment-for-rent-near-bts-kor-por-or-fecvp';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'p-apartment-charansanitwong-37-bangkok-noi'
where slug = 'p-apartment-for-rent-studio-unit-at-charansanitwong-37--g0odx';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'metro-luxe-rama-4-condo-1-bed-fl-6-khlong-toei'
where slug = 'for-rent-metro-luxe-rama-4-flr-6-near-bts-thong-lor/condo-bmc97';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'bannai-rachada-soi-5-apartment-din-daeng'
where slug = 'บ้านใน-รัชดา-ซอย5-efa24722';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'st-apartment-dusit'
where slug = 'เอสที-อพาร์ทเม้นท์-mrkpl8kz';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'aguston-sukhumvit-22-condo-2-bed-fl-30-khlong-toei'
where slug = 'aguston-sukhumvit-22/condo-0j4gd';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'the-sky-sukhumvit-condo-1-bed-bang-na'
where slug = 'the-sky-sukhumvit/condo-dbd7h';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'the-sky-sukhumvit-condo-1-bed-bang-na-2'
where slug = 'the-sky-sukhumvit/condo-wxbl0';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'pasuk-palace-apartment-bang-na'
where slug = 'pasuk-palace-nvo1o';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'lasalle-apartment-bang-na'
where slug = 'แอท-ลาซาล-อพาร์ทเม้นท์';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'eastville-residence-lat-phrao'
where slug = 'อีสท์-วิวล์-เรสซิเด้นท์-eastville-residence-ms1yiei3';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'narada-residence-pak-kret'
where slug = 'นาราดา-เรสซิเดนซ์/condo-sapfz';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'สโมสรพัทยา-ออฟฟิศ-บางละมุง'
where slug = 'ศ/condo-7itdg';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'ทาวน์เฮ้าส์-เสรีไทย-บ้าน-1-bed-63-7sqm-บึงกุ่ม'
where slug = 'ทาวน์เฮ้าส์-เสรีไทย/house-ucebn';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'casa-city-ramkhamhaeng-house-3-bed-185sqm-bang-kapi'
where slug = 'ใ/house-2z3d2';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'perfect-park-westgate-house-3-bed-120sqm-bang-yai'
where slug = 'ให้เช่าบ้าน-เพอร์เฟค-พาร์ค-เวสต์เกต-3-ห้องนอน-2-ห้องน้ำ/house-cg6c8';

update public.properties
set previous_slugs = case
      when slug = any(previous_slugs) then previous_slugs
      else array_append(previous_slugs, slug)
    end,
    slug = 'ฟีนิกซ์-สวีท-ศรีนครินทร์-อพาร์ทเม้นท์-สวนหลวง'
where slug = 'เช่าหอพัก-ห้องพัก-mxft1nld';
