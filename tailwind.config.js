/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)'],
      },
      colors: {
        night: {
          DEFAULT: '#1a1a1a',
          2: '#222222',
        },
        panel: {
          DEFAULT: '#2a2a2a',
          2: '#323232',
        },
        cream: {
          DEFAULT: '#ecebe4',
          muted: 'rgba(236, 235, 228, 0.72)',
        },
        stone: {
          DEFAULT: '#9b9b95',
          dark: '#6f6f69',
        },
        line: {
          DEFAULT: 'rgba(236, 235, 228, 0.12)',
          strong: 'rgba(236, 235, 228, 0.24)',
        },
      },
    },
  },
  plugins: [],
}
