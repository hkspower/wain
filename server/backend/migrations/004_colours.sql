-- 004_colours: the paint colours the game sells, with their hex and price.
-- Seeded from paints.ts (hex) and the paint parts in mods.ts (names and prices).

CREATE TABLE paint_colours (
  id       text PRIMARY KEY,
  name     text NOT NULL,
  name_ar  text NOT NULL,
  hex      text NOT NULL CHECK (hex ~ '^#[0-9a-f]{6}$'),
  price    int  NOT NULL CHECK (price >= 0),
  sort     int  NOT NULL
);

INSERT INTO paint_colours (id, name, name_ar, hex, price, sort) VALUES
  ('paint-black', 'Midnight Black', 'أسود', '#1a1b1f', 150, 1),
  ('paint-gunmetal', 'Gunmetal', 'رصاصي', '#4a5058', 200, 2),
  ('paint-slate', 'Slate Grey', 'رمادي', '#8593a2', 200, 3),
  ('paint-silver', 'Corniche Silver', 'فضي', '#b9bfc7', 150, 4),
  ('paint-white', 'Factory Finish', 'لون الوكالة', '#f2f4f7', 0, 5),
  ('paint-maroon', 'Maroon', 'عنابي', '#5e1420', 200, 6),
  ('paint-bronze', 'Bronze', 'برونزي', '#8a5a2a', 200, 7),
  ('paint-olive', 'Olive Drab', 'زيتي', '#6d6a2f', 200, 8),
  ('paint-red', 'Falcon Red', 'أحمر', '#c1121f', 150, 9),
  ('paint-gold', 'Desert Gold', 'ذهبي', '#b0ab28', 250, 10),
  ('paint-sand', 'Desert Sand', 'رملي', '#d0cb9d', 200, 11),
  ('paint-molasses', 'Date Molasses', 'دبسي', '#81565e', 200, 12),
  ('paint-mudbrick', 'Old Town Beige', 'طيني', '#a7917b', 200, 13),
  ('paint-navy', 'Deep Navy', 'كحلي', '#16305e', 200, 14),
  ('paint-palm', 'Palm Green', 'أخضر النخل', '#1d6b3f', 250, 15),
  ('paint-teal', 'Towers Teal', 'فيروزي', '#2e8f96', 200, 16),
  ('paint-gulf', 'Gulf Blue', 'أزرق الخليج', '#1e7fd4', 250, 17),
  ('paint-mint', 'Mint', 'نعناعي', '#7fd8b0', 250, 18),
  ('paint-ice', 'Ice Blue', 'ثلجي', '#86c6e6', 250, 19),
  ('paint-diver', 'Pearl Diver Green', 'أخضر الغوص', '#07362d', 250, 20),
  ('paint-sage', 'Sage', 'مريمي', '#7f9376', 200, 21),
  ('paint-indigo', 'Dawn Indigo', 'نيلي', '#695ce0', 250, 22),
  ('paint-purple', 'Salmiya Purple', 'بنفسجي', '#5b2a86', 250, 23),
  ('paint-rose', 'Rose', 'وردي', '#d9557f', 250, 24),
  ('paint-orange', 'Sunset Orange', 'برتقالي', '#ef7a0a', 250, 25),
  ('paint-coral', 'Coral', 'مرجاني', '#ffab95', 250, 26),
  ('paint-yellow', 'Sun Yellow', 'أصفر', '#f7e21c', 250, 27),
  ('paint-lime', 'Acid Lime', 'ليموني', '#9ad11f', 300, 28),
  ('paint-violet', 'Neon Violet', 'بنفسجي نيون', '#c814f5', 300, 29),
  ('paint-signal', 'Signal Green', 'أخضر إشارة', '#079d25', 300, 30),
  ('paint-mauve', 'Ash Mauve', 'بنفسجي رمادي', '#806986', 200, 31);
