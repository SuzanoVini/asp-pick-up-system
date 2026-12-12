import nextConfig from '../../../../../next.config';
import { navItems } from '../navigation';

describe('route management navigation', () => {
  test('shows the current operational pages', () => {
    const hrefs = navItems.map(({ href }) => href);

    expect(hrefs).toContain('/asp/route-management');
    expect(hrefs).toContain('/asp/route-history');
    expect(hrefs).toContain('/asp/kids-and-schools');
    expect(hrefs).toContain('/asp/audit');
    expect(hrefs).not.toContain('/routes');
  });

  test('redirects removed screens and old plain addresses', async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    const target = (source: string) => redirects.find((r) => r.source === source)?.destination;

    expect(target('/')).toBe('/asp');
    expect(target('/students/:path*')).toBe('/asp/students/:path*');
    expect(target('/route-management/:path*')).toBe('/asp/route-management/:path*');
    expect(target('/routes/:path*')).toBe('/asp/route-management');
    expect(target('/attendance')).toBe('/asp/kids-and-schools');
    expect(target('/asp/daily-check')).toBe('/asp/kids-and-schools');
  });
});
