/**
 * Where the visitor is standing, asked for once on their own tap, or the
 * sentence that says why not. The registration form has two buttons that ask,
 * and both used to do nothing at all when the answer was no.
 */
export function myLocation(): Promise<{ lat: number; lng: number } | string> {
  return new Promise((done) => {
    if (!navigator.geolocation) return done("جهازك ما يعطينا موقعك. حدّد مكانك من الخريطة تحت.");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => done({ lat: +coords.latitude.toFixed(5), lng: +coords.longitude.toFixed(5) }),
      (e) => done(e.code === 1 ? "ما عندنا إذن الموقع. حدّد مكانك من الخريطة تحت." : "ما قدرنا نعرف موقعك الحين. حدّده من الخريطة تحت."),
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  });
}
