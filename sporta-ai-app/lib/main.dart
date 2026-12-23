import 'package:sporta/sporta.dart';

/// The chat alone, as an app of its own. Everything it does is the Sporta app's code; its pictures, fonts and sounds are in that package.
Future<void> main() => startSporta(chatOnly: true, package: 'sporta');
