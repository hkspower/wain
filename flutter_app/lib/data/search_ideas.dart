/// What to look for at this hour, for a box nobody has typed in: the port of
/// the web's src/lib/search-ideas.ts. In summer nothing under the sun is
/// offered by day, the rule find_moment.dart keeps for /find.
library;

import '../share/hangout.dart' show kuwaitHour, kuwaitMonth;
import 'find_moment.dart' show DayPart, dayPart;
import 'voice_lines.dart' show isSummerMonth;

/// (rest of the year, summer).
const _ideas = {
  DayPart.morning: (
    ['ريوق', 'قهوة هادية', 'تمشية', 'طلعة مع العيال', 'سوق', 'متحف'],
    // «قهوة هادية» is the cafés on the sea first, and it is hot by nine.
    ['ريوق', 'قهوة', 'مول', 'طلعة مع العيال', 'متحف', 'مكان مكيّف'],
  ),
  DayPart.noon: (
    ['غدا', 'أكل كويتي', 'قهوة هادية', 'طلعة مع العيال', 'مول', 'متحف'],
    ['غدا', 'أكل كويتي', 'مول', 'مكان مكيّف', 'طلعة مع العيال', 'متحف'],
  ),
  DayPart.evening: (
    ['عشا على البحر', 'غروب', 'قهوة هادية', 'طلعة مع العيال', 'سوق', 'سهرة'],
    ['عشا على البحر', 'قهوة هادية', 'مول', 'طلعة مع العيال', 'سوق', 'سهرة'],
  ),
  DayPart.night: (
    ['عشا', 'سهرة', 'قهوة', 'شيشة', 'على البحر', 'برجر'],
    ['عشا', 'سهرة', 'قهوة', 'شيشة', 'على البحر', 'مول'],
  ),
};

List<String> searchIdeas([int? hour, int? month]) {
  final (rest, summer) = _ideas[dayPart(hour ?? kuwaitHour())]!;
  return isSummerMonth(month ?? kuwaitMonth()) ? summer : rest;
}
