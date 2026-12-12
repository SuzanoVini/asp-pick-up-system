import { ArrowLeft } from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Sidebar } from '../Sidebar';

jest.mock('next/navigation', () => ({ usePathname: () => '/asp' }));

const render = (props: Parameters<typeof Sidebar>[0]) =>
  renderToStaticMarkup(createElement(Sidebar, props));

describe('sidebar inside a host app', () => {
  it('has its own menu button when it stands alone', () => {
    expect(render({})).toContain('Open navigation');
  });

  it('leaves the menu button to the host and shows the way back', () => {
    const html = render({
      backLink: { href: '/', label: 'Back to the gym', icon: ArrowLeft },
      mobileOpen: false,
      onMobileClose: () => undefined,
    });
    expect(html).not.toContain('Open navigation');
    expect(html).toContain('Back to the gym');
    expect(html).toContain('href="/"');
  });
});
