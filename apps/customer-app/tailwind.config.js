/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./App.js', './src/**/*.{js,jsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#F2F7F2',
          100: '#E2F0E5',
          500: '#16A34A',
          600: '#15803D',
          700: '#166534',
          800: '#14532D',
          900: '#0F3D21',
        },
        cream: '#FAF8F3',
        saffron: '#D97706',
        leaf: '#22C55E',
      },
      fontFamily: {
        sans: ['System'],
      },
    },
  },
  plugins: [],
};
