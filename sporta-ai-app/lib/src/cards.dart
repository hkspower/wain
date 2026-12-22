import 'package:flutter/material.dart';

import 'api.dart';
import 'chat_screen.dart' show orange, surface;
import 'strings.dart';

class ProductCard extends StatelessWidget {
  const ProductCard({super.key, required this.product, required this.strings, required this.imageUrl, required this.onOpen});

  final Product product;
  final S strings;
  final String? imageUrl;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final p = product;
    return Card(
      color: surface,
      margin: const EdgeInsets.only(bottom: 8),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onOpen,
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (imageUrl != null)
              ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: Image.network(imageUrl!, width: 88, height: 110, fit: BoxFit.contain,
                    errorBuilder: (_, __, ___) => const SizedBox(width: 88, height: 110)),
              ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(p.name, maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                Wrap(spacing: 8, children: [
                  Text(strings.money(p.price), style: const TextStyle(color: orange, fontWeight: FontWeight.w800)),
                  if (p.listPrice != null)
                    Text(strings.money(p.listPrice!), style: const TextStyle(color: Colors.white54, decoration: TextDecoration.lineThrough)),
                ]),
                if (p.brand != null) Text(p.brand!, style: const TextStyle(color: Colors.white70)),
                if (p.soldOut)
                  Text(strings.soldOut, style: const TextStyle(color: Colors.white70, fontWeight: FontWeight.w700))
                else if (p.sizes.isNotEmpty)
                  Text('${strings.sizes}: ${p.sizes.join(' · ')}', style: const TextStyle(color: Colors.white70)),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton(onPressed: onOpen, style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: const Size(0, 44)), child: Text(p.soldOut ? strings.viewSoldOut : strings.viewProduct)),
                ),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

class OrderCard extends StatelessWidget {
  const OrderCard({super.key, required this.order, required this.strings, required this.onOpen});

  final OrderStatus order;
  final S strings;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    Widget row(String label, String value) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(children: [
            Text(label, style: const TextStyle(color: Colors.white70)),
            const Spacer(),
            Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
          ]),
        );
    return Card(
      color: surface,
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(order.track, textDirection: TextDirection.ltr, style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          row(strings.total, strings.money(order.amount)),
          row(strings.payment, order.paid ? strings.paid : strings.unpaid),
          row(strings.stageLabel, strings.stage(order.stage)),
          Align(alignment: AlignmentDirectional.centerStart, child: TextButton(onPressed: onOpen, child: Text(strings.openOrder))),
        ]),
      ),
    );
  }
}
