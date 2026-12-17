/// Plain data read from the admin API. Every parser tolerates a missing or oddly typed field (the API sends numbers as
/// JSON numbers, but a database that returns a decimal as text must not crash a screen).
double _num(dynamic v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;
int _int(dynamic v) => v is int ? v : (v is num ? v.toInt() : int.tryParse('${v ?? ''}') ?? 0);
String _str(dynamic v) => v == null ? '' : '$v';
String? _strOrNull(dynamic v) => v == null || '$v'.isEmpty ? null : '$v';

/// KWD has three decimals (fils): 12.5 -> "12.500 KWD".
String kwd(num v) => '${v.toStringAsFixed(3)} KWD';

class Stats {
  Stats({
    this.paidCount = 0,
    this.paidRevenue = 0,
    this.pendingCount = 0,
    this.reviewCount = 0,
    this.failedCount = 0,
    this.unfulfilledCount = 0,
    this.paidToday = 0,
    this.revenueToday = 0,
    this.paid7d = 0,
    this.revenue7d = 0,
    this.codAwaitingCount = 0,
    this.codAwaitingAmount = 0,
  });

  final int paidCount, pendingCount, reviewCount, failedCount, unfulfilledCount, paidToday, paid7d, codAwaitingCount;
  final double paidRevenue, revenueToday, revenue7d, codAwaitingAmount;

  factory Stats.fromJson(Map<String, dynamic> j) => Stats(
        paidCount: _int(j['paid_count']),
        paidRevenue: _num(j['paid_revenue']),
        pendingCount: _int(j['pending_count']),
        reviewCount: _int(j['review_count']),
        failedCount: _int(j['failed_count']),
        unfulfilledCount: _int(j['unfulfilled_count']),
        paidToday: _int(j['paid_today']),
        revenueToday: _num(j['revenue_today']),
        paid7d: _int(j['paid_7d']),
        revenue7d: _num(j['revenue_7d']),
        codAwaitingCount: _int(j['cod_awaiting_count']),
        codAwaitingAmount: _num(j['cod_awaiting_amount']),
      );
}

class RevenueDay {
  RevenueDay(this.day, this.revenue);
  final String day;
  final double revenue;
  factory RevenueDay.fromJson(Map<String, dynamic> j) => RevenueDay(_str(j['day']), _num(j['revenue']));
}

/// The cuts a product can be made in (the server accepts exactly these; null is automatic).
const productCuts = ['normal', 'slim', 'loose', 'oversize', 'boxy', 'tank'];

const fulfilmentStatuses = ['unfulfilled', 'packed', 'shipped', 'delivered', 'cancelled'];

class Order {
  Order({
    required this.id,
    required this.trackId,
    required this.amount,
    required this.subtotal,
    required this.discountAmount,
    required this.deliveryFee,
    required this.paymentStatus,
    required this.paymentMethod,
    required this.fulfilmentStatus,
    required this.createdAt,
    required this.customerName,
    required this.customerPhone,
    this.discountCode,
    this.paidAt,
    this.area,
    this.governorate,
    this.block,
    this.street,
    this.building,
    this.floor,
    this.flat,
    this.note,
  });

  final int id;
  final String trackId;
  final double amount, subtotal, discountAmount, deliveryFee;
  final String paymentStatus, paymentMethod, fulfilmentStatus, createdAt, customerName, customerPhone;
  final String? discountCode, paidAt, area, governorate, block, street, building, floor, flat, note;

  bool get isCash => paymentMethod == 'cod';
  bool get cashWaiting => isCash && paymentStatus == 'pending' && fulfilmentStatus != 'cancelled';

  /// The address as one readable block, skipping the parts the customer left empty.
  String get address => [
        area,
        governorate,
        block == null ? null : 'Block $block',
        street == null ? null : 'St $street',
        building == null ? null : 'Bldg $building',
        floor == null ? null : 'Floor $floor',
        flat == null ? null : 'Flat $flat',
      ].whereType<String>().join(', ');

  factory Order.fromJson(Map<String, dynamic> j) => Order(
        id: _int(j['id']),
        trackId: _str(j['track_id']),
        amount: _num(j['amount']),
        subtotal: _num(j['subtotal']),
        discountAmount: _num(j['discount_amount']),
        deliveryFee: _num(j['delivery_fee']),
        paymentStatus: _str(j['payment_status']),
        paymentMethod: _str(j['payment_method']),
        fulfilmentStatus: _str(j['fulfilment_status']),
        createdAt: _str(j['created_at']),
        customerName: _str(j['customer_name']),
        customerPhone: _str(j['customer_phone']),
        discountCode: _strOrNull(j['discount_code']),
        paidAt: _strOrNull(j['paid_at']),
        area: _strOrNull(j['customer_area']),
        governorate: _strOrNull(j['customer_governorate']),
        block: _strOrNull(j['customer_block']),
        street: _strOrNull(j['customer_street']),
        building: _strOrNull(j['customer_building']),
        floor: _strOrNull(j['customer_floor']),
        flat: _strOrNull(j['customer_flat']),
        note: _strOrNull(j['customer_note']),
      );
}

class OrderItem {
  OrderItem({required this.qty, required this.unitPrice, required this.nameEn, required this.nameAr, this.size, this.fit});
  final int qty;
  final double unitPrice;
  final String nameEn, nameAr;
  final String? size, fit;

  factory OrderItem.fromJson(Map<String, dynamic> j) {
    final p = j['products'] is Map ? j['products'] as Map : const {};
    return OrderItem(
      qty: _int(j['qty']),
      unitPrice: _num(j['unit_price']),
      nameEn: _str(p['name_en']),
      nameAr: _str(p['name_ar']),
      size: _strOrNull(j['size']),
      fit: _strOrNull(j['fit']),
    );
  }
}

class Product {
  Product({
    required this.id,
    required this.slug,
    required this.nameEn,
    required this.nameAr,
    required this.price,
    required this.active,
    required this.listed,
    this.salePrice,
    this.category,
    this.descEn = '',
    this.descAr = '',
    this.hiddenReasons = const [],
    this.raw = const {},
  });

  final int id;
  final String slug, nameEn, nameAr, descEn, descAr;
  final double price;
  final double? salePrice;
  final bool active, listed;
  final String? category;
  final List<String> hiddenReasons;

  /// Whether this server knows the product shape (cut): the key is in the row (null = automatic) once the API release that carries
  /// products.fit_cut is live. Before that the key is absent and the app does not offer the choice, so it never pretends to save one.
  bool get hasFit => raw.containsKey('fit_cut');
  String? get fitCut => raw['fit_cut'] is String && productCuts.contains(raw['fit_cut']) ? raw['fit_cut'] as String : null;

  /// The row exactly as the server sent it. product_save writes the WHOLE row, so every field the app does not edit (photos, brand,
  /// sale dates, featured order) must go back as it came, or saving a name would wipe them.
  final Map<String, dynamic> raw;

  Product copyWith({bool? active}) => Product(
        id: id,
        slug: slug,
        nameEn: nameEn,
        nameAr: nameAr,
        descEn: descEn,
        descAr: descAr,
        price: price,
        salePrice: salePrice,
        active: active ?? this.active,
        listed: listed,
        category: category,
        hiddenReasons: hiddenReasons,
        raw: raw,
      );

  factory Product.fromJson(Map<String, dynamic> j) {
    final sale = j['sale_price'];
    return Product(
      id: _int(j['id']),
      slug: _str(j['slug']),
      nameEn: _str(j['name_en']),
      nameAr: _str(j['name_ar']),
      descEn: _str(j['desc_en']),
      descAr: _str(j['desc_ar']),
      price: _num(j['price']),
      salePrice: sale == null ? null : _num(sale),
      active: _int(j['active']) == 1 || j['active'] == true,
      listed: j['listed'] == true || _int(j['listed']) == 1,
      category: _strOrNull(j['category']),
      hiddenReasons: j['hidden_reasons'] is List ? [for (final r in j['hidden_reasons'] as List) '$r'] : const [],
      raw: Map<String, dynamic>.from(j),
    );
  }
}

class Variant {
  Variant({
    required this.sku,
    required this.slug,
    required this.nameEn,
    required this.nameAr,
    required this.size,
    required this.stock,
    required this.lowStockThreshold,
    required this.version,
    required this.soldQty,
  });

  final String sku, slug, nameEn, nameAr, size;
  final int stock, lowStockThreshold, version, soldQty;

  bool get isOut => stock <= 0;
  bool get isLow => stock > 0 && stock <= lowStockThreshold;

  factory Variant.fromJson(Map<String, dynamic> j) => Variant(
        sku: _str(j['sku']),
        slug: _str(j['slug']),
        nameEn: _str(j['name_en']),
        nameAr: _str(j['name_ar']),
        size: _str(j['size']),
        stock: _int(j['stock']),
        lowStockThreshold: _int(j['low_stock_threshold']),
        version: _int(j['inventory_version']),
        soldQty: _int(j['sold_qty']),
      );
}
