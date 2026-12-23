import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sporta/src/home.dart';
import 'package:sporta/src/icon.dart';
import 'package:sporta/src/icon_shapes.dart';
import 'package:sporta/src/kuwait.dart';
import 'package:sporta/src/order.dart';
import 'package:sporta/src/orders.dart';
import 'package:sporta/src/photo.dart';
import 'package:sporta/src/shop.dart';
import 'package:sporta/src/shop_words.dart';
import 'package:sporta/src/strings.dart';

import 'fake_shop.dart';

void main() {
  final shop = FakeShop();
  final data = ShopData.read(shop.routes, facts)!;
  List<String> slugs(Iterable<ShopProduct> l) => [for (final p in l) p.slug];

  group('the shop as the server tells it', () {
    test('a product has its sizes in order, its small picture and both names', () {
      final p = data['sculpt-jacket-black']!;
      expect([for (final s in p.sizes) s.size], ['S', 'M', 'L']);
      expect([for (final s in p.open) s.size], ['M', 'L']);
      expect(p.card, '/images/products/responsive/sculpt-jacket-black-640.webp');
      expect(p.image, '/images/products/sculpt-jacket-black.jpg');
      expect(p.name(true), 'جاكيت سكالبت — أسود');
      expect(p.noExchange, isTrue);
      expect(data['nba-cap']!.card, '/images/products/nba-cap.jpg');
    });
    test('a sale is a sale only when the old price is higher', () {
      expect(data['sculpt-leggings-navy']!.percentOff, 25);
      expect(data['sculpt-top-grey']!.percentOff, isNull);
      final odd = ShopProduct.read(row('x', 'X', 'س', 9, list: 9, sale: true), sizes: const [], ladder: facts.sizes)!;
      expect(odd.onSale, isFalse);
    });
    test('sold out means every size is gone; a product with no sizes is not sold out', () {
      expect(data['sculpt-top-grey']!.soldOut, isTrue);
      expect(data['sculpt-jacket-black']!.soldOut, isFalse);
      expect(ShopProduct.read(row('x', 'X', 'س', 9), sizes: const [], ladder: facts.sizes)!.soldOut, isFalse);
    });
    test('rows that cannot be sold are left out: no name, no price, not a row', () {
      final d = ShopData.read({'products': [row('a', '', '', 5), row('b', 'B', 'ب', 0), 'nonsense', null, row('c', '', 'اسم', 5)]}, facts)!;
      expect(slugs(d.products), ['c']);
      expect(d['c']!.name(false), 'اسم');
    });
    test('categories: the owner’s order, without the hidden and the empty ones; brands without the empty ones', () {
      expect([for (final c in data.categories) c.slug], ['women', 'men']);
      expect([for (final b in data.brands) b.slug], ['ahed', 'nba']);
      expect(data.brand('ahed')!.logo, contains('r=brand_logo&slug=ahed&v=abc'));
      expect(data.brand('nba')!.logo, isNull);
    });
    test('without the products there is no shop; without the rest there still is one', () {
      expect(ShopData.read({'stock': []}, facts), isNull);
      final bare = ShopData.read({'products': shop.routes['products']}, facts)!;
      expect(bare.products.length, 6);
      expect(bare.products.first.stockKnown, isFalse);
      expect(bare.delivery.feeFils, 1000);
      expect(bare.delivery.freeOverFils, 0);
      expect(bare.slides, isEmpty);
    });
    test('strange answers do not break it', () {
      final d = ShopData.read({'products': shop.routes['products'], 'stock': 'x', 'catalogue': [], 'brands': {}, 'slides': [1], 'content': [], 'shipping': []}, facts)!;
      expect(d.products.length, 6);
    });
  });

  group('finding', () {
    List<String> find(String q) => slugs(Filter(query: q).of(data, facts));
    test('in either language, whatever the app is in, and with the spellings people use', () {
      expect(find('leggings navy'), ['sculpt-leggings-navy']);
      expect(find('ليقنز كحلي'), ['sculpt-leggings-navy']);
      expect(find('ليغنز'), ['sculpt-leggings-black', 'sculpt-leggings-navy']);
      expect(find('الجاكيت'), ['sculpt-jacket-black']);
      expect(find('AHED'), hasLength(4));
      expect(find('nba'), ['nba-cap']);
      expect(find('رَمَاديّ'), ['sculpt-top-grey']);
      expect(find('zzz'), isEmpty);
      expect(find('  '), hasLength(6));
    });
    test('narrowed by category, brand, a size that is there, a sale and what is in stock', () {
      expect(slugs(const Filter(category: 'men').of(data, facts)), ['tekno-shorts']);
      expect(slugs(const Filter(brand: 'nba').of(data, facts)), ['nba-cap']);
      expect(slugs(const Filter(sizes: {'S'}).of(data, facts)), ['tekno-shorts']); // the jacket has an S, but none left
      expect(slugs(const Filter(sale: true).of(data, facts)), ['sculpt-leggings-navy']);
      expect(slugs(const Filter(inStock: true).of(data, facts)), isNot(contains('sculpt-top-grey')));
      expect(const Filter(sizes: {'S', 'M'}, sale: true, brand: 'x').chosen, 4);
    });
    test('by price both ways; in the shop’s order what is sold out comes last and what the owner featured first', () {
      expect(slugs(const Filter(sort: Sort.priceUp).of(data, facts)).first, 'tekno-shorts');
      expect(slugs(const Filter(sort: Sort.priceDown).of(data, facts)).first, 'nba-cap');
      expect(slugs(const Filter().of(data, facts)).last, 'sculpt-top-grey');
      final f = ShopData.read({'products': [row('a', 'A', 'أ', 1), row('b', 'B', 'ب', 1, featured: true, sort: 2), row('c', 'C', 'ج', 1, featured: true, sort: 1)]}, facts)!;
      expect(slugs(const Filter().of(f, facts)), ['c', 'b', 'a']);
    });
    test('the other colours of a piece, and what goes with it', () {
      expect(slugs(data.colours(data['sculpt-leggings-black']!)), ['sculpt-leggings-black', 'sculpt-leggings-navy']);
      expect(data.colours(data['nba-cap']!), isEmpty);
      final goes = slugs(data.goesWith(data['sculpt-leggings-black']!, facts));
      expect(goes.first, 'sculpt-jacket-black'); // the same set, the same colour
      expect(goes, isNot(contains('sculpt-leggings-navy'))); // another colour of the same piece is not a companion
      expect(goes.last, 'sculpt-top-grey'); // sold out
    });
    test('the first row of the home screen has one colour of every piece, and nothing that is sold out', () {
      final p = picksOf(data, today: DateTime(2026, 12, 23));
      expect(p.map((e) => e.piece).toSet().length, p.length);
      expect(slugs(p), isNot(contains('sculpt-top-grey')));
      expect(slugs(picksOf(data, today: DateTime(2026, 12, 23))), isNot(slugs(picksOf(data, today: DateTime(2026, 12, 24)))));
    });
  });

  group('the cuts of a garment follow the website', () {
    ({List<String> ids, String standard})? of(String slug, String en, {String category = 'women', String? cut}) => facts.fitsFor(slug: slug, category: category, nameEn: en, ownerCut: cut);
    test('by garment, by name, by the owner’s choice; an accessory has none', () {
      expect(of('sculpt-leggings-black', '')!.standard, 'slim');
      expect(of('x', 'Vanquish Tank')!.standard, 'normal');
      expect(of('x', 'Cagliari Hoodie')!.ids, isNot(contains('slim')));
      expect(of('x', 'Cagliari Hoodie', cut: 'slim')!.standard, 'slim');
      expect(of('x', 'Cagliari Hoodie', cut: 'slim')!.ids, contains('slim'));
      expect(of('x', 'Cagliari Hoodie', cut: 'nonsense')!.standard, 'normal');
      expect(of('x', 'Cap', category: 'accessories'), isNull);
    });
  });

  group('the bag', () {
    CartLine line({String size = 'M', int qty = 1, double price = 8}) => CartLine(slug: 'a', name: 'A', nameAr: 'أ', price: price, size: size, qty: qty);
    test('the same size is one line, another size another; never more than ten of one', () {
      final bag = Bag();
      bag.add(line());
      bag.add(line());
      bag.add(line(size: 'L'));
      expect(bag.lines.length, 2);
      expect(bag.count, 3);
      bag.setQty(0, 10);
      expect(bag.add(line()), isFalse);
      expect(bag.count, 11);
      bag.setQty(0, 99);
      expect(bag.lines[0].qty, maxQty);
    });
    test('is kept, comes back whole, and a damaged copy is an empty bag', () {
      var kept = '';
      Bag(save: (v) => kept = v).add(CartLine(slug: 'a', name: 'A', nameAr: 'أ', price: 8.25, size: 'M', fit: 'slim', image: '/i.jpg', qty: 3));
      final back = Bag(saved: kept).lines.single;
      expect(jsonEncode(back.toJson()), jsonEncode({'slug': 'a', 'name': 'A', 'nameAr': 'أ', 'price': 8.25, 'size': 'M', 'fit': 'slim', 'image': '/i.jpg', 'qty': 3}));
      for (final bad in ['', 'x', '{}', '[1,{"slug":2}]', '[{"slug":"a","name":"A","qty":999}]']) {
        expect(Bag(saved: bad).count, lessThanOrEqualTo(maxQty), reason: bad);
      }
    });
    test('takes newer prices from the shop and says so once', () {
      final bag = Bag()..add(line());
      var told = 0;
      bag.addListener(() => told++);
      bag.refresh((l) => l.copyWith(price: 6));
      bag.refresh((l) => l.copyWith(price: 6));
      bag.refresh((l) => null); // no longer in the shop: the line stays, and the screen says why it cannot be ordered
      expect(bag.subtotal, 6);
      expect(told, 1);
    });
    test('sends what the server reads and nothing that names a price', () {
      expect(CartLine(slug: 'a', name: 'A', price: 8, size: 'M', fit: 'slim', qty: 2).toItem(), {'slug': 'a', 'qty': 2, 'size': 'M', 'fit': 'slim'});
      expect(CartLine(slug: 'a', name: 'A', price: 8).toItem(), {'slug': 'a', 'qty': 1});
    });
    test('an order number is one the server takes, and never the same twice', () {
      final made = {for (var i = 0; i < 400; i++) newTrackId()};
      expect(made.length, 400);
      for (final id in made) {
        expect(id, matches(RegExp(r'^SP[0-9A-Z]{10,28}$')));
      }
    });
  });

  group('the orders of this phone', () {
    test('newest first, one per number, thirty at most, and kept', () {
      var kept = '';
      final o = MyOrders(shop.api, save: (v) => kept = v);
      for (var i = 0; i < 35; i++) {
        o.add(SavedOrder(track: 'SP$i', at: DateTime.utc(2026, 1, 1, i), amount: i / 1, method: 'cod', key: 'k$i'));
      }
      o.add(SavedOrder(track: 'SP20', at: DateTime.utc(2026), amount: 1, method: 'cod'));
      expect(o.list.length, 30);
      expect(o.list.first.track, 'SP20');
      expect(o.list.where((e) => e.track == 'SP20').length, 1);
      final back = MyOrders(shop.api, saved: kept);
      expect(back.list.first.track, 'SP20');
      expect(back.list[1].key, 'k34');
      expect(MyOrders(shop.api, saved: '{"no":1}').list, isEmpty);
    });
    test('an order’s steps have the times they were first reached, read as UTC', () {
      final s = OrderState('SP1', {'payment_status': 'pending', 'payment_method': 'cod', 'fulfilment_status': 'shipped', 'amount': 9, 'events': [
        {'status': 'unfulfilled', 'occurred_at': '2026-12-23 08:00:00'}, {'status': 'packed', 'occurred_at': '2026-12-23 09:00:00'}, {'status': 'packed', 'occurred_at': '2026-12-23 10:00:00'}, {'status': 'shipped', 'occurred_at': null}]});
      expect(s.step, 2);
      expect(s.when['packed'], DateTime.utc(2026, 12, 23, 9));
      expect(s.when['shipped'], isNull);
      expect(s.done, isFalse);
    });
  });

  group('the photographs', () {
    final dir = Directory.systemTemp.createTempSync('sporta-photos-test');
    tearDownAll(() => dir.deleteSync(recursive: true));
    test('are fetched once, kept, shared while they come, and never kept when they were not a picture', () async {
      final asked = <String>[];
      PhotoStore store() => PhotoStore(
          folder: () async => dir,
          client: MockClient((r) async {
            asked.add(r.url.path);
            await Future<void>.delayed(const Duration(milliseconds: 5));
            return r.url.path == '/a.jpg' ? http.Response.bytes([1, 2, 3], 200, headers: {'content-type': 'image/jpeg'}) : http.Response('<html>', 200, headers: {'content-type': 'text/html'});
          }));
      final one = store();
      final both = await Future.wait([one.bytes('https://s/a.jpg'), one.bytes('https://s/a.jpg')]).timeout(const Duration(seconds: 2));
      expect(both.first, Uint8List.fromList([1, 2, 3]));
      expect(asked, ['/a.jpg']);
      await store().bytes('https://s/a.jpg').timeout(const Duration(seconds: 2)); // the next start of the app
      expect(asked, ['/a.jpg']);
      await expectLater(store().bytes('https://s/b.jpg').timeout(const Duration(seconds: 2)), throwsException);
      expect(dir.listSync().length, 1);
      final old = File(dir.listSync().single.path)..setLastModifiedSync(DateTime.now().subtract(const Duration(days: 31)));
      await store().tidy();
      expect(old.existsSync(), isFalse);
    });
  });

  test('every icon of the set can be drawn', () {
    for (final e in iconShapes.entries) {
      for (final s in e.value) {
        final Rect b = svgPath(s.d).getBounds();
        expect(b.left >= -1 && b.top >= -1 && b.right <= 25 && b.bottom <= 25, isTrue, reason: '${e.key} $b');
      }
    }
    // a circle made of two arcs is as wide as it is tall
    final c = svgPath('M4 12A8 8 0 1 0 20 12A8 8 0 1 0 4 12Z').getBounds();
    expect(c.width, closeTo(16, 0.1));
    expect(c.height, closeTo(16, 0.1));
    expect(svgPath('M5 5h.01').getBounds().left, 5);
    expect(() => svgPath('M5 5x3'), throwsFormatException);
  });

  test('phones and words are read as people type them', () {
    expect(normalisePhone('٥٥٥١٢٣٤٥'), '96555512345');
    expect(normalisePhone('+965 5551 2345'), '96555512345');
    expect(normalisePhone('00965 55512345'), '96555512345');
    expect(normalisePhone('22091914'), isNull);
    expect(foldText('إلَى الـمتجَر'), 'الي المتجر');
  });

  test('Arabic counts in its own forms: one, two, three to ten, eleven and more, and the same again after a hundred', () {
    const s = S.arabic;
    expect([for (final n in [1, 2, 3, 10, 11, 20, 103, 111]) s.items(n)], ['قطعة واحدة', 'قطعتان', '٣ قطع', '١٠ قطع', '١١ قطعة', '٢٠ قطعة', '١٠٣ قطع', '١١١ قطعة']);
    expect([for (final n in [0, 1, 2, 5, 32]) s.pieces(n)], ['لا توجد منتجات', 'منتج واحد', 'منتجان', '٥ منتجات', '٣٢ منتجًا']);
    expect(s.returnsLine(1), contains('يوم واحد'));
    expect(s.returnsLine(2), contains('يومين'));
    expect(s.returnsLine(7), contains('٧ أيام'));
    expect(s.returnsLine(14), contains('١٤ يومًا'));
    // English has two forms, and says "one day" in words
    expect([S.en.items(1), S.en.items(2), S.en.pieces(1), S.en.pieces(32), S.en.returnsLine(1), S.en.returnsLine(2)],
        ['1 item', '2 items', '1 product', '32 products', 'Returns within one day of delivery', 'Returns within 2 days of delivery']);
  });
}
