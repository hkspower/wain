/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Sporta live-site palette (sporta.com.kw): burnt orange on charcoal,
        // charcoal content sections (the shop is dark only; the beige canvas went with the light theme).
        brand: {
          DEFAULT: '#FF7B17', // the logo orange, for every fill (COLOURS-1118)
          bright: '#FF7B17', // official logo orange (accents/gradients)
          dark: '#B34D00', // the dark step: small text and borders on light grounds (5.28:1)
          light: '#F7E9DF',
        },
        ink: {
          DEFAULT: '#171A1E', // charcoal
          soft: '#20252C',
          card: '#1B2026',
        },
        sand: {
          DEFAULT: '#171A1E', // charcoal, the canvas (was warm beige #E2DBCE)
          light: '#1B2026', // the card tone (was #ECE6DB)
        },
      },
      fontFamily: {
        sans: ['IBM Plex Sans Arabic', 'Plex Arabic Fallback', 'system-ui', 'sans-serif'],
        display: ['Alexandria', 'Alexandria Fallback', 'IBM Plex Sans Arabic', 'Plex Arabic Fallback', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
