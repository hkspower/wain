import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';

import 'icon.dart';
import 'palette.dart';

/// The shop's photographs, kept on the phone after the first look: a shop is mostly pictures, and an app that fetches them again on
/// every start is slow and costs the shopper data.
class PhotoStore {
  PhotoStore({http.Client? client, Future<Directory?> Function()? folder})
      : _client = client ?? http.Client(),
        _folder = folder ?? _cacheFolder;

  final http.Client _client;
  final Future<Directory?> Function() _folder;
  final _coming = <String, Future<Uint8List>>{};
  Future<Directory?>? _dir;

  /// Pictures are kept as long as the website lets a browser keep them.
  static const keepFor = Duration(days: 30);
  static const keepBytes = 80 * 1024 * 1024;

  static Future<Directory?> _cacheFolder() async {
    if (kIsWeb) return null;
    try {
      final dir = Directory('${(await getApplicationCacheDirectory()).path}/photos');
      await dir.create(recursive: true);
      return dir;
    } catch (_) {
      return null; // no folder: the pictures are fetched each time, and the app works all the same
    }
  }

  /// A file name for an address: two 32-bit FNV-1a hashes and the length.
  static String nameOf(String url) {
    int hash(int seed) {
      var h = seed;
      for (final c in url.codeUnits) {
        h = ((h ^ c) * 0x01000193) & 0xFFFFFFFF;
      }
      return h;
    }

    return '${hash(0x811C9DC5).toRadixString(16)}-${hash(0x1234567).toRadixString(16)}-${url.length}';
  }

  /// Two places that show the same picture share one read of it. (The braces matter: a callback that returned what `remove` gives back
  /// would make the read wait for itself.)
  Future<Uint8List> bytes(String url) => _coming[url] ??= _read(url).whenComplete(() {
        _coming.remove(url);
      });

  Future<Uint8List> _read(String url) async {
    final dir = await (_dir ??= _folder());
    final file = dir == null ? null : File('${dir.path}/${nameOf(url)}');
    if (file != null) {
      try {
        if (await file.exists() && DateTime.now().difference(await file.lastModified()) < keepFor) return await file.readAsBytes();
      } catch (_) {}
    }
    final res = await _client.get(Uri.parse(url)).timeout(const Duration(seconds: 25));
    final type = res.headers['content-type'] ?? '';
    if (res.statusCode != 200 || res.bodyBytes.isEmpty || !type.startsWith('image/')) throw Exception('no picture (${res.statusCode} $type)');
    if (file != null) {
      // Written beside its place and then moved in: a picture that was cut off never counts as kept.
      try {
        final part = File('${file.path}.part');
        await part.writeAsBytes(res.bodyBytes, flush: true);
        await part.rename(file.path);
      } catch (_) {}
    }
    return res.bodyBytes;
  }

  /// Lets go of what is old, and of the oldest when the folder has grown too large. Once per start.
  Future<void> tidy() async {
    try {
      final dir = await (_dir ??= _folder());
      if (dir == null) return;
      final files = [for (final f in await dir.list().toList()) if (f is File) (f, await f.stat())]..sort((a, b) => b.$2.modified.compareTo(a.$2.modified));
      var total = 0;
      for (final (file, stat) in files) {
        total += stat.size;
        if (total > keepBytes || DateTime.now().difference(stat.modified) > keepFor) await file.delete();
      }
    } catch (_) {}
  }
}

/// A photograph of the shop as an image, through [PhotoStore].
@immutable
class ShopImage extends ImageProvider<ShopImage> {
  const ShopImage(this.url);
  final String url;

  static PhotoStore store = PhotoStore();

  @override
  Future<ShopImage> obtainKey(ImageConfiguration configuration) => SynchronousFuture(this);

  @override
  ImageStreamCompleter loadImage(ShopImage key, ImageDecoderCallback decode) =>
      MultiFrameImageStreamCompleter(codec: _load(key, decode), scale: 1, debugLabel: key.url);

  Future<ui.Codec> _load(ShopImage key, ImageDecoderCallback decode) async {
    try {
      return await decode(await ui.ImmutableBuffer.fromUint8List(await store.bytes(key.url)));
    } catch (_) {
      // A picture that failed is asked for again the next time it is on the screen.
      scheduleMicrotask(() => PaintingBinding.instance.imageCache.evict(key));
      rethrow;
    }
  }

  @override
  bool operator ==(Object other) => other is ShopImage && other.url == url;

  @override
  int get hashCode => url.hashCode;
}

/// A photograph in its place: a light plate until it is there, a shirt outline when the shop has none.
class Photo extends StatelessWidget {
  const Photo(this.url, {super.key, this.fit = BoxFit.cover, this.alignment = Alignment.center, this.label, this.decodeWidth, this.background = plate, this.fallback});

  final String? url;
  final BoxFit fit;
  final AlignmentGeometry alignment;
  final String? label;

  /// The width the picture is decoded at, in physical pixels: a card does not need the memory of a full-size photograph.
  final int? decodeWidth;
  final Color background;

  /// The address to try when the first one fails (the full photograph behind a small copy).
  final String? fallback;

  @override
  Widget build(BuildContext context) {
    Widget empty() => Center(child: SportaIcon(SIcon.shirt, size: 40, color: Colors.black.withValues(alpha: 0.22)));
    final address = url;
    return Container(
      color: background,
      child: address == null
          ? empty()
          : Image(
              image: ResizeImage.resizeIfNeeded(decodeWidth, null, ShopImage(address)),
              fit: fit,
              alignment: alignment,
              width: double.infinity,
              height: double.infinity,
              gaplessPlayback: true,
              semanticLabel: label,
              excludeFromSemantics: label == null,
              filterQuality: FilterQuality.medium,
              frameBuilder: (context, child, frame, now) {
                if (now || MediaQuery.disableAnimationsOf(context)) return child;
                return AnimatedOpacity(opacity: frame == null ? 0 : 1, duration: const Duration(milliseconds: 220), curve: Curves.easeOut, child: child);
              },
              errorBuilder: (_, __, ___) => fallback != null && fallback != address
                  ? Photo(fallback, fit: fit, alignment: alignment, label: label, decodeWidth: decodeWidth, background: background)
                  : empty(),
            ),
    );
  }
}
