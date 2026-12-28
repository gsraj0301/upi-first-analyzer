/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontSize: {
        xs: ['0.75rem', { lineHeight: '1rem' }],
        sm: ['0.875rem', { lineHeight: '1.25rem' }],
        base: ['1rem', { lineHeight: '1.5rem' }],
        lg: ['1.125rem', { lineHeight: '1.75rem' }],
        xl: ['1.25rem', { lineHeight: '1.75rem' }],
        '2xl': ['1.5rem', { lineHeight: '2rem' }],
        '3xl': ['1.875rem', { lineHeight: '2.25rem' }],
      },
      colors: {
        hisaab: {
          teal: '#0F766E',
          'teal-dark': '#115E59',
          'teal-tint': '#E6F4F1',
          paper: '#FAF8F4',
          border: '#E7E2D9',
          ink: '#0F172A',
          muted: '#526072',
          amber: '#B45309',
          'amber-bg': '#FEF3C7',
          fee: '#475569',
          'fee-bg': '#EEF1F5',
          problem: '#B91C1C',
          'problem-bg': '#FEE2E2',
          // Chart colours
          chart: {
            teal: '#0F766E',
            'slate-blue': '#3B5B8C',
            ochre: '#C58A1B',
            clay: '#B5533C',
            sage: '#7FA38A',
            grey: '#94A3B8',
          },
        },
        // Semantic aliases
        primary: '#0F766E',
        'primary-dark': '#115E59',
        'primary-tint': '#E6F4F1',
        success: '#0F766E',
        'success-tint': '#E6F4F1',
        warning: '#B45309',
        'warning-tint': '#FEF3C7',
        danger: '#B91C1C',
        'danger-tint': '#FEE2E2',
        surface: '#FAF8F4',
        'surface-light': '#FFFFFF',
        border: '#E7E2D9',
        ink: '#0F172A',
        muted: '#526072',
      },
      borderRadius: {
        card: '12px',
        control: '8px',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.06)',
        lift: '0 4px 16px rgba(15, 23, 42, 0.08)',
      },
    },
    plugins: [],
  },
}
