/** @type {import('tailwindcss').Config} */
module.exports = {
    darkMode: ["class"],
    content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html"
  ],
  theme: {
    extend: {
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)'
      },
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))'
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))'
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))'
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))'
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))'
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))'
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))'
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))'
        },
        brand: {
          50: 'hsl(var(--brand-50) / <alpha-value>)',
          100: 'hsl(var(--brand-100) / <alpha-value>)',
          200: 'hsl(var(--brand-200) / <alpha-value>)',
          300: 'hsl(var(--brand-300) / <alpha-value>)',
          400: 'hsl(var(--brand-400) / <alpha-value>)',
          500: 'hsl(var(--brand-500) / <alpha-value>)',
          600: 'hsl(var(--brand-600) / <alpha-value>)',
          700: 'hsl(var(--brand-700) / <alpha-value>)',
          800: 'hsl(var(--brand-800) / <alpha-value>)',
          900: 'hsl(var(--brand-900) / <alpha-value>)',
          950: 'hsl(var(--brand-950) / <alpha-value>)',
        },
        // Refonte : couleurs neutres de l'interface (index.css, --ui-*)
        ui: {
          canvas: 'hsl(var(--ui-canvas) / <alpha-value>)',
          surface: 'hsl(var(--ui-surface) / <alpha-value>)',
          elevated: 'hsl(var(--ui-elevated) / <alpha-value>)',
          label: 'hsl(var(--ui-label) / <alpha-value>)',
          'label-2': 'hsl(var(--ui-label-2) / <alpha-value>)',
          'label-3': 'hsl(var(--ui-label-3) / <alpha-value>)',
          separator: 'hsl(var(--ui-separator) / <alpha-value>)',
          fill: 'hsl(var(--ui-fill) / <alpha-value>)',
          destructive: 'hsl(var(--ui-destructive) / <alpha-value>)',
        },
        chrome: {
          50: 'hsl(var(--chrome-50) / <alpha-value>)',
          100: 'hsl(var(--chrome-100) / <alpha-value>)',
          200: 'hsl(var(--chrome-200) / <alpha-value>)',
          300: 'hsl(var(--chrome-300) / <alpha-value>)',
          400: 'hsl(var(--chrome-400) / <alpha-value>)',
          500: 'hsl(var(--chrome-500) / <alpha-value>)',
          600: 'hsl(var(--chrome-600) / <alpha-value>)',
          700: 'hsl(var(--chrome-700) / <alpha-value>)',
          800: 'hsl(var(--chrome-800) / <alpha-value>)',
          900: 'hsl(var(--chrome-900) / <alpha-value>)',
          950: 'hsl(var(--chrome-950) / <alpha-value>)',
        }
      },
      keyframes: {
        'accordion-down': {
          from: {
            height: '0'
          },
          to: {
            height: 'var(--radix-accordion-content-height)'
          }
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)'
          },
          to: {
            height: '0'
          }
        }
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out'
      }
    }
  },
  plugins: [require("tailwindcss-animate")],
};