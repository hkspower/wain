-- 005_more_colours: the eight paints added to the wall (tools/paint-space.mjs).
-- Same columns as 004; the sort keeps them after the original 37.

INSERT INTO paint_colours (id, name, name_ar, hex, price, sort) VALUES
  ('paint-oud', 'Oud Dark', 'عود داكن', '#382e05', 200, 38),
  ('paint-sunsetcoral', 'Sunset Coral', 'مرجاني غروب', '#f75745', 300, 39),
  ('paint-orchid', 'Orchid', 'أوركيد', '#ab2b85', 300, 40),
  ('paint-antique', 'Antique Gold', 'ذهبي عتيق', '#ae7e0f', 250, 41),
  ('paint-lagoon', 'Lagoon Teal', 'تيل اللاغون', '#04616c', 250, 42),
  ('paint-datepalm', 'Date Palm', 'أخضر النخيل', '#243b02', 200, 43),
  ('paint-terracotta', 'Terracotta', 'طيني محروق', '#b16a59', 200, 44),
  ('paint-coffee', 'Coffee', 'قهوة', '#533f37', 200, 45);
