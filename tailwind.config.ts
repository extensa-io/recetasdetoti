import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#fef2f2',
          100: '#fee2e2',
          200: '#fecaca',
          300: '#fca5a5',
          400: '#f87171',
          500: '#E34234', // Paprika Red
          600: '#dc2626',
          700: '#b91c1c',
          800: '#991b1b',
          900: '#7f1d1d',
          950: '#450a0a',
        },
        secondary: {
          50: '#fefce8',
          100: '#fef9c3',
          200: '#fef08a',
          300: '#fde047',
          400: '#F4C430', // Saffron Yellow
          500: '#eab308',
          600: '#ca8a04',
          700: '#a16207',
          800: '#854d0e',
          900: '#713f12',
          950: '#422006',
        },
        accent: {
          50: '#f7fee7',
          100: '#ecfccb',
          200: '#d9f99d',
          300: '#bef264',
          400: '#a3e635',
          500: '#568203', // Avocado Green
          600: '#4d7c0f',
          700: '#3f6212',
          800: '#365314',
          900: '#2e4814',
          950: '#1a2e05',
        },
        chocolate: {
          50: '#faf5f5',
          100: '#f5ebeb',
          200: '#e6d2d2',
          300: '#d4b1b1',
          400: '#b98888',
          500: '#9e6666',
          600: '#875050',
          700: '#704242',
          800: '#3B2F2F', // Dark Chocolate
          900: '#342a2a',
          950: '#1a1515',
        },
      },
      fontFamily: {
        sans:    ['var(--font-crimson)', 'Georgia', 'serif'],
        serif:   ['var(--font-crimson)', 'Georgia', 'serif'],
        display: ['var(--font-playfair)', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};
export default config;