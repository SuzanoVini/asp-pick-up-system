import type { NextConfig } from 'next';

const ASP_PAGES = [
  'audit',
  'calendar-rules',
  'enrollments',
  'former-students',
  'guardians',
  'import',
  'kids-and-schools',
  'route-history',
  'route-management',
  'schools',
  'settings',
  'staff',
  'staff-schedule',
  'students',
  'vehicles',
  'waitlist',
];

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  // A page seen in the last 30 seconds, or loaded ahead on hover, shows at once. Every save clears this.
  experimental: { staleTimes: { dynamic: 30, static: 60 }, dynamicOnHover: true },
  // Bundling pdfkit rewrites the folder it loads its fonts from, so every PDF fails. Load it as is.
  serverExternalPackages: ['pdfkit'],
  // pdfkit reads its font metrics from disk at runtime; the .afm files are not
  // reachable by static analysis, so tracing has to be told to ship them.
  outputFileTracingIncludes: {
    '/**': ['./node_modules/pdfkit/js/data/*.afm'],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  async redirects() {
    return [
      // The pick-up screens live under /asp, as they do inside the gym app; old links still work.
      { source: '/', destination: '/asp', permanent: false },
      ...ASP_PAGES.map((page) => ({
        source: `/${page}/:path*`,
        destination: `/asp/${page}/:path*`,
        permanent: true,
      })),
      { source: '/routes/:path*', destination: '/asp/route-management', permanent: false },
      // Attendance and Daily Check were folded into Kids & Schools.
      ...['/attendance', '/daily-check', '/asp/attendance', '/asp/daily-check'].map((source) => ({
        source,
        destination: '/asp/kids-and-schools',
        permanent: false,
      })),
    ];
  },
};

export default nextConfig;
