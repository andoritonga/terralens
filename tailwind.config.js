/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans Variable"', '"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        gcp: {
          blue: '#1A73E8',
          blueDark: '#8AB4F8',
          red: '#EA4335',
          yellow: '#FBBC04',
          green: '#34A853',
        },
        alicloud: {
          orange: '#C2410C',
          orangeDark: '#FB923C',
        },
      },
    },
  },
  plugins: [],
};
