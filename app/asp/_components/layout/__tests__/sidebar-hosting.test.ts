import { ArrowLeft } from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Sidebar } from '../Sidebar';

jest.mock('next/navigation', () => ({
  usePathname: () => '/asp',
  useSearchParams: () => new URLSearchParams(),
}));

const render = (props: Parameters<typeof Sidebar>[0]) =>
  renderToStaticMarkup(createElement(Sidebar, props));

describe('sidebar inside a host app', () => {
  it('has its own menu button when it stands alone', () => {
    expect(render({})).toContain('Toggle navigation');
  });

  it('leaves the menu button to the host and shows the way back', () => {
    const html = render({
      backLink: { href: '/', label: 'Back to the gym', icon: ArrowLeft },
      mobileOpen: false,
      onMobileClose: () => undefined,
    });
    expect(html).not.toContain('Toggle navigation');
    expect(html).toContain('Back to the gym');
    expect(html).toContain('href="/"');
  });

  it("follows the host's menu button on wide screens: closed is an icon strip", () => {
    const hosted = (open: boolean) => render({ mobileOpen: open, onMobileClose: () => undefined });
    expect(hosted(false)).toContain('lg:w-16');
    expect(hosted(false)).toContain('lg:sr-only');
    expect(hosted(true)).not.toContain('lg:w-16');
  });
});
