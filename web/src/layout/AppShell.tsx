import { MenuOutlined } from '@ant-design/icons';
import type { AppConfig, CaseSummary } from '@onboarding/shared';
import { Button, ConfigProvider, Drawer } from 'antd';
import { type ReactNode, useEffect, useState } from 'react';
import { Rosette } from '../components';
import { paths } from '../lib/routes';
import { coverTheme } from '../theme';
import { CaseNav } from './CaseNav';

interface Props {
  config: AppConfig | null;
  cases: CaseSummary[] | null;
  selectedId: string | null;
  children: ReactNode;
}

const Brand = () => (
  <a href={paths.home} className="flex items-center gap-3 text-foil no-underline">
    <Rosette seed="emblem" className="size-11 shrink-0" />
    <span className="engraved text-[17px] leading-tight">
      Onboarding
      <br />
      Case Reviewer
    </span>
  </a>
);

export function AppShell({ config, cases, selectedId, children }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const close = () => setMenuOpen(false);
    window.addEventListener('hashchange', close);
    return () => window.removeEventListener('hashchange', close);
  }, []);

  const about = (
    <p className="mt-auto pt-4 text-[13px] text-foil-dim">
      Synthetic data only
      {config && (
        <>
          <br />
          AI: {config.provider === 'mock' ? 'offline mock' : config.model}
        </>
      )}
    </p>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[296px_minmax(0,1fr)]">
      <ConfigProvider theme={coverTheme}>
        <aside className="sticky top-0 hidden h-screen flex-col bg-cover p-5 text-[#f7eaef] lg:flex">
          <Brand />
          <CaseNav cases={cases} selectedId={selectedId} />
          {about}
        </aside>
        <header className="flex items-center justify-between bg-cover px-4 py-3 lg:hidden">
          <Brand />
          <Button aria-label="Open the case list" icon={<MenuOutlined />} onClick={() => setMenuOpen(true)}>
            Cases
          </Button>
        </header>
        <Drawer
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          placement="left"
          size={310}
          title="Cases"
          styles={{ body: { display: 'flex', flexDirection: 'column', paddingTop: 0 }, section: { background: '#4a1029' } }}
        >
          <CaseNav cases={cases} selectedId={selectedId} />
          {about}
        </Drawer>
      </ConfigProvider>
      <main className="mx-auto w-full max-w-[1240px] min-w-0 px-4 py-5 sm:px-7 sm:py-7">{children}</main>
    </div>
  );
}
